import { batch } from './rpcbatch'
import { swr } from './swr'

/**
 * Chart markers for one token, all from public data:
 * - dev trades: the dev is the wallet that sent the token's first-mint transaction (the creator calling the launchpad),
 *   followed together with its launch bundle and the wallets it hands tokens on to (see devTrades).
 * - DEX Paid: DexScreener's paymentTimestamp for an approved token profile.
 * - X mentions: tweets containing the contract address, only when X_BEARER_TOKEN (official X API) is configured.
 */
const RPC = process.env.ELYSIUM_RPC_URL || 'https://rpc.elysium.kinetiq.xyz'
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'
const ZERO32 = '0x' + '0'.repeat(64)
const ZERO_A = '0x' + '0'.repeat(40)
const STEP = 2_000_000
const LOOKBACK = 6_000_000 // about 9 days of Elysium blocks: more than the chart ever shows

export type DevTrade = { t: number; side: 'buy' | 'sell'; tokens: number; tx: string; block: number; wallet: string; own: boolean }
export type Tweet = { id: string; t: number; text: string; author: { name: string; username: string; avatar: string | null; followers: number | null } }
export type Marks = {
  dev: { address: string; holdsPct: number | null; clusterPct: number | null; wallets: number; bundle: { wallets: number; pct: number | null }; tokensBought: number; tokensSold: number } | null
  trades: DevTrade[]
  paid: { since: number } | null
  tweets: Tweet[]
  x: boolean
}

const g = globalThis as unknown as { __marksDev?: Map<string, { dev: string; block: number } | null>; __marks?: Map<string, { at: number; v: Marks }>; __marksX?: Map<string, { at: number; v: Tweet[] }>; __marksPaid?: Map<string, { at: number; v: { since: number } | null }>; __marksSender?: Map<string, string>; __marksCode?: Map<string, boolean> }
const devCache = (g.__marksDev ??= new Map())
const cache = (g.__marks ??= new Map())
const xCache = (g.__marksX ??= new Map())
const paidCache = (g.__marksPaid ??= new Map())
const senderCache = (g.__marksSender ??= new Map<string, string>())
const codeCache = (g.__marksCode ??= new Map<string, boolean>())
const capMap = (m: Map<string, unknown>, max: number) => { for (const k of m.keys()) { if (m.size <= max) break; m.delete(k) } }

// the public Elysium RPC rate-limits bursts: back off and retry instead of giving up on the whole chart
async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  let last = 'rpc error'
  for (let i = 0; i < 5; i++) {
    try {
      const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(12_000) })
      const j = (await r.json().catch(() => ({}))) as { result?: T; error?: { message?: string } }
      if (j.result !== undefined) return j.result
      last = j.error?.message ?? `http ${r.status}`
      if (r.status !== 429 && !/rate|limit|too many|capacity/i.test(last)) break
    } catch (e) { last = (e as Error).message }
    await new Promise((s) => setTimeout(s, 700 * (i + 1) + Math.random() * 300))
  }
  throw new Error(last)
}
const hex = (n: number) => '0x' + n.toString(16)
const topicOf = (a: string) => '0x' + a.slice(2).toLowerCase().padStart(64, '0')
type Log = { topics: string[]; data: string; transactionHash: string; blockNumber: string }

/** First-mint transaction of the token and who sent it. Cached for the life of the process. */
async function devOf(token: string): Promise<{ dev: string; block: number } | null> {
  if (devCache.has(token)) return devCache.get(token)!
  const head = parseInt(await rpc<string>('eth_blockNumber', []), 16)
  let first: Log | null = null
  for (let to = head; to > 0; to -= STEP) {
    const from = Math.max(0, to - STEP + 1)
    const logs = await rpc<Log[]>('eth_getLogs', [{ address: token, topics: [TRANSFER, ZERO32], fromBlock: hex(from), toBlock: hex(to) }])
    if (logs.length) first = logs[0]!
    else if (first) break
  }
  let v: { dev: string; block: number } | null = null
  if (first) {
    const tx = await rpc<{ from: string } | null>('eth_getTransactionByHash', [first.transactionHash])
    if (tx?.from) v = { dev: tx.from.toLowerCase(), block: parseInt(first.blockNumber, 16) }
  }
  devCache.set(token, v)
  return v
}

async function logsRange(token: string, from: number, to: number, depth = 0): Promise<Log[]> {
  try {
    return await rpc<Log[]>('eth_getLogs', [{ address: token, topics: [TRANSFER], fromBlock: hex(from), toBlock: hex(to) }])
  } catch (e) {
    if (depth > 8 || to <= from || !/limit|too many|exceed|range/i.test((e as Error).message)) throw e
    const mid = Math.floor((from + to) / 2)
    return [...(await logsRange(token, from, mid, depth + 1)), ...(await logsRange(token, mid + 1, to, depth + 1))]
  }
}

// the public RPC drops most of a burst of parallel batches: a few at a time, each retried until it answers
async function batchPaced(calls: { method: string; params: unknown[] }[]): Promise<unknown[]> {
  const out: unknown[] = new Array(calls.length).fill(null)
  const size = 50, lanes = 3
  let next = 0
  await Promise.all(Array.from({ length: lanes }, async () => {
    while (next < calls.length) {
      const i = next; next += size
      const part = calls.slice(i, i + size)
      for (let a = 0; a < 5; a++) {
        const miss = part.map((_, k) => k).filter((k) => out[i + k] === null)
        if (!miss.length) break
        if (a) await new Promise((r) => setTimeout(r, 800 * a))
        const got = await batch(miss.map((k) => part[k]!))
        got.forEach((v, j) => { if (v !== null) out[i + miss[j]!] = v })
      }
    }
  }))
  return out
}

const MAX_TXS = 8000 // past this many transfer transactions, only the creator wallet itself is followed
const MAX_LOGS = 60_000 // transfer logs read per token at most (memory bound; see devTrades)

/**
 * Dev trades for the dev's whole cluster: the creator wallet, plus every plain wallet that received the token inside a
 * transaction sent by a cluster wallet (the launch bundle bought for other wallets in the create transaction, and the
 * wallets the cluster hands tokens on to). A trade is a transaction whose cluster net flow against contracts
 * (pool, PoolManager, curve, router) is non-zero.
 */
async function devTrades(token: string, dev: string, launch: number) {
  const head = parseInt(await rpc<string>('eth_blockNumber', []), 16)
  const start = Math.max(launch, head - LOOKBACK)
  const ranges: [number, number][] = []
  for (let a = start; a <= head; a += 400_000) ranges.push([a, Math.min(a + 399_999, head)])
  const logs: Log[] = []
  // oldest first (the launch, where the dev and the bundle buy), and stop once MAX_LOGS are in: a very busy token can
  // have millions of transfers in the lookback, and holding them all once took the whole site process past its
  // memory limit. For such a token the markers cover its first MAX_LOGS transfers only.
  for (let i = 0; i < ranges.length && logs.length < MAX_LOGS; i += 4) {
    for (const part of await Promise.all(ranges.slice(i, i + 4).map(([a, b]) => logsRange(token, a, b)))) {
      if (logs.length >= MAX_LOGS) break
      logs.push(...part.slice(0, MAX_LOGS - logs.length))
    }
  }
  const addr = (topic: string) => '0x' + topic.slice(26).toLowerCase()

  const txs = [...new Set(logs.map((l) => l.transactionHash))]
  const follow = txs.length <= MAX_TXS
  const sender = new Map<string, string>()
  if (follow) {
    // a transaction's sender never changes: only ones this process has not seen yet are fetched
    // a missing sender silently cuts the cluster short, so the gaps are asked again (each round only the misses)
    for (let round = 0; round < 4; round++) {
      const todo = txs.filter((h) => !senderCache.has(h))
      if (!todo.length) break
      if (round) await new Promise((r) => setTimeout(r, 1500 * round))
      const got = await batchPaced(todo.map((h) => ({ method: 'eth_getTransactionByHash', params: [h] })))
      todo.forEach((h, i) => { const f = (got[i] as { from?: string } | null)?.from; if (f) senderCache.set(h, f.toLowerCase()) })
    }
    if (txs.some((h) => !senderCache.has(h))) throw new Error('senders incomplete') // keep the last full answer instead
    capMap(senderCache, 400_000)
    for (const h of txs) { const f = senderCache.get(h); if (f) sender.set(h, f) }
  }
  const peers = [...new Set(logs.flatMap((l) => [addr(l.topics[1]!), addr(l.topics[2]!)]))].filter((a) => a !== ZERO_A && a !== dev)
  // only a definite answer is cached; one still unknown counts as a contract for this read, since a pool wrongly taken
  // for a wallet would pull the whole market into the cluster
  for (let round = 0; round < 3; round++) {
    const unknown = peers.filter((p) => !codeCache.has(p))
    if (!unknown.length) break
    if (round) await new Promise((r) => setTimeout(r, 1500 * round))
    const codes = await batchPaced(unknown.map((p) => ({ method: 'eth_getCode', params: [p, 'latest'] })))
    unknown.forEach((p, i) => { if (typeof codes[i] === 'string') codeCache.set(p, (codes[i] as string).length > 2) })
  }
  capMap(codeCache, 200_000)
  const isContract = new Map(peers.map((p) => [p, codeCache.get(p) ?? true]))
  isContract.set(ZERO_A, true); isContract.set(token, true); isContract.set(dev, false)

  const byTx = new Map<string, Log[]>()
  for (const l of logs) { const a = byTx.get(l.transactionHash); if (a) a.push(l); else byTx.set(l.transactionHash, [l]) }
  // grow the cluster in chain order
  const cluster = new Set([dev])
  if (follow) for (const [h, ls] of byTx) {
    const s = sender.get(h)
    if (!s || !cluster.has(s)) continue
    for (const l of ls) { const to = addr(l.topics[2]!); if (!isContract.get(to)) cluster.add(to) }
  }

  const bal = new Map<string, bigint>()
  const rows: { tx: string; net: bigint; block: number; wallet: string }[] = []
  for (const [h, ls] of byTx) {
    let net = 0n
    for (const l of ls) {
      const f = addr(l.topics[1]!), to = addr(l.topics[2]!), v = BigInt(l.data === '0x' ? '0x0' : l.data)
      if (cluster.has(f)) bal.set(f, (bal.get(f) ?? 0n) - v)
      if (cluster.has(to)) bal.set(to, (bal.get(to) ?? 0n) + v)
      if (f === to) continue
      if (cluster.has(to) && isContract.get(f)) net += v
      if (cluster.has(f) && isContract.get(to)) net -= v
    }
    const s = sender.get(h)
    const wallet = s && cluster.has(s) ? s : ls.flatMap((l) => [addr(l.topics[1]!), addr(l.topics[2]!)]).find((a) => cluster.has(a))
    if (net !== 0n && wallet) rows.push({ tx: h, net, block: parseInt(ls[0]!.blockNumber, 16), wallet })
  }
  rows.sort((a, b) => a.block - b.block)
  const kept = rows.slice(-300)

  const blocks = [...new Set(kept.map((r) => r.block))]
  const [meta, hs] = await Promise.all([
    batchPaced([
      { method: 'eth_call', params: [{ to: token, data: '0x313ce567' }, 'latest'] },
      { method: 'eth_call', params: [{ to: token, data: '0x18160ddd' }, 'latest'] },
    ]),
    batchPaced(blocks.map((b) => ({ method: 'eth_getBlockByNumber', params: [hex(b), false] }))),
  ])
  const ts = new Map(blocks.map((b, i) => [b, hs[i] ? parseInt((hs[i] as { timestamp: string }).timestamp, 16) * 1000 : 0]))
  const dec = meta[0] ? Number(BigInt(meta[0] as string)) : 18
  const scale = (v: bigint) => Number(v) / 10 ** Math.min(36, dec)
  const trades: DevTrade[] = kept.map((r) => ({ t: ts.get(r.block) ?? 0, side: (r.net > 0n ? 'buy' : 'sell') as DevTrade['side'], tokens: scale(r.net > 0n ? r.net : -r.net), tx: r.tx, block: r.block, wallet: r.wallet, own: r.wallet === dev })).filter((x) => x.t > 0)
  const supply = meta[1] ? BigInt(meta[1] as string) : 0n
  const pct = (v: bigint) => (supply > 0n ? Number((v * 1_000_000n) / supply) / 10_000 : null)
  const pos = (a: string) => { const v = bal.get(a) ?? 0n; return v > 0n ? v : 0n }
  // bundle: other wallets that got tokens inside the dev's own transactions in the first blocks
  const launchBlock = logs.length ? parseInt(logs[0]!.blockNumber, 16) : launch
  const bundle = new Set<string>()
  for (const [h, ls] of byTx) {
    if (parseInt(ls[0]!.blockNumber, 16) > launchBlock + 2 || sender.get(h) !== dev) continue
    for (const l of ls) { const to = addr(l.topics[2]!); if (to !== dev && cluster.has(to)) bundle.add(to) }
  }
  return {
    trades,
    holdsPct: pct(pos(dev)),
    clusterPct: pct([...cluster].reduce((s, a) => s + pos(a), 0n)),
    wallets: cluster.size,
    bundle: { wallets: bundle.size, pct: pct([...bundle].reduce((s, a) => s + pos(a), 0n)) },
    tokensBought: trades.filter((x) => x.side === 'buy').reduce((s, x) => s + x.tokens, 0),
    tokensSold: trades.filter((x) => x.side === 'sell').reduce((s, x) => s + x.tokens, 0),
  }
}

async function paidOf(token: string): Promise<{ since: number } | null> {
  const hit = paidCache.get(token)
  if (hit && Date.now() - hit.at < 60_000) return hit.v
  try {
    const r = await fetch(`https://api.dexscreener.com/orders/v1/elysium/${token}`, { headers: { 'user-agent': 'quarn-dashboard' }, signal: AbortSignal.timeout(6000), cache: 'no-store' })
    const j = (await r.json()) as { orders?: { type: string; status: string; paymentTimestamp?: number }[] }
    const o = (j.orders ?? []).find((x) => x.type === 'tokenProfile' && x.status === 'approved')
    const v = o?.paymentTimestamp ? { since: o.paymentTimestamp } : null
    paidCache.set(token, { at: Date.now(), v })
    return v
  } catch { return hit?.v ?? null }
}

/** Tweets that contain the CA, via the official X API (recent search). Off unless X_BEARER_TOKEN is set. */
async function tweetsOf(token: string): Promise<Tweet[]> {
  const key = process.env.X_BEARER_TOKEN
  if (!key) return []
  const hit = xCache.get(token)
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.v // recent search is rate-limited per app: one call per token per 10 min
  try {
    const q = new URLSearchParams({ query: `${token} -is:retweet`, max_results: '50', 'tweet.fields': 'created_at,author_id', expansions: 'author_id', 'user.fields': 'name,username,profile_image_url,public_metrics' })
    const r = await fetch(`https://api.x.com/2/tweets/search/recent?${q}`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(8000) })
    if (!r.ok) throw new Error(`x ${r.status}`)
    const j = (await r.json()) as { data?: { id: string; text: string; created_at: string; author_id: string }[]; includes?: { users?: { id: string; name: string; username: string; profile_image_url?: string; public_metrics?: { followers_count?: number } }[] } }
    const users = new Map((j.includes?.users ?? []).map((u) => [u.id, u]))
    const v: Tweet[] = (j.data ?? []).map((t) => {
      const u = users.get(t.author_id)
      return { id: t.id, t: Date.parse(t.created_at), text: t.text.slice(0, 280), author: { name: u?.name ?? 'unknown', username: u?.username ?? '', avatar: u?.profile_image_url ?? null, followers: u?.public_metrics?.followers_count ?? null } }
    }).sort((a, b) => a.t - b.t)
    xCache.set(token, { at: Date.now(), v })
    return v
  } catch { return hit?.v ?? [] }
}

/** Fresh for 60 s; an older copy (up to 30 min) is served at once while one background read replaces it. */
export const marksFor = (token: string): Promise<Marks> => {
  const t = token.toLowerCase()
  return swr(`marks:${t}`, { fresh: 60_000, maxStale: 30 * 60_000 }, () => readMarks(t))
}

async function readMarks(t: string): Promise<Marks> {
  const [d, paid, tweets] = await Promise.all([devOf(t).catch(() => null), paidOf(t), tweetsOf(t)])
  let dev: Marks['dev'] = null, trades: DevTrade[] = []
  if (d) {
    try {
      const r = await devTrades(t, d.dev, d.block)
      trades = r.trades
      dev = { address: d.dev, holdsPct: r.holdsPct, clusterPct: r.clusterPct, wallets: r.wallets, bundle: r.bundle, tokensBought: r.tokensBought, tokensSold: r.tokensSold }
    } catch (e) {
      if (cache.get(t)?.v.dev?.clusterPct != null) throw e // swr keeps serving the last full answer
      dev = { address: d.dev, holdsPct: null, clusterPct: null, wallets: 1, bundle: { wallets: 0, pct: null }, tokensBought: 0, tokensSold: 0 }
    }
  }
  const v: Marks = { dev, trades, paid, tweets, x: Boolean(process.env.X_BEARER_TOKEN) }
  cache.set(t, { at: Date.now(), v })
  if (cache.size > 2000) cache.delete(cache.keys().next().value!)
  return v
}
