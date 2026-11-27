import { batch } from './rpcbatch'
import { swr } from './swr'

/**
 * Chart markers for one token, all from public data:
 * - dev trades: the dev is the wallet that sent the token's first-mint transaction (the creator calling the launchpad).
 *   Its Transfer logs are read in both directions; per transaction, tokens in from a contract (pool, PoolManager,
 *   bonding curve) minus tokens out to a contract give a buy or a sell. Wallet-to-wallet moves are not trades.
 * - DEX Paid: DexScreener's paymentTimestamp for an approved token profile.
 * - X mentions: tweets containing the contract address, only when X_BEARER_TOKEN (official X API) is configured.
 */
const RPC = process.env.ELYSIUM_RPC_URL || 'https://rpc.elysium.kinetiq.xyz'
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'
const ZERO32 = '0x' + '0'.repeat(64)
const STEP = 2_000_000
const LOOKBACK = 6_000_000 // about 9 days of Elysium blocks: more than the chart ever shows

export type DevTrade = { t: number; side: 'buy' | 'sell'; tokens: number; tx: string; block: number }
export type Tweet = { id: string; t: number; text: string; author: { name: string; username: string; avatar: string | null; followers: number | null } }
export type Marks = {
  dev: { address: string; holdsPct: number | null; tokensBought: number; tokensSold: number } | null
  trades: DevTrade[]
  paid: { since: number } | null
  tweets: Tweet[]
  x: boolean
}

const g = globalThis as unknown as { __marksDev?: Map<string, { dev: string; block: number } | null>; __marks?: Map<string, { at: number; v: Marks }>; __marksX?: Map<string, { at: number; v: Tweet[] }>; __marksPaid?: Map<string, { at: number; v: { since: number } | null }> }
const devCache = (g.__marksDev ??= new Map())
const cache = (g.__marks ??= new Map())
const xCache = (g.__marksX ??= new Map())
const paidCache = (g.__marksPaid ??= new Map())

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

async function devTrades(token: string, dev: string, launch: number) {
  const head = parseInt(await rpc<string>('eth_blockNumber', []), 16)
  const start = Math.max(launch, head - LOOKBACK)
  const t = topicOf(dev)
  const logs: Log[] = []
  for (let a = start; a <= head; a += STEP) {
    const b = Math.min(a + STEP - 1, head)
    const [out, inn] = await Promise.all([
      rpc<Log[]>('eth_getLogs', [{ address: token, topics: [TRANSFER, t], fromBlock: hex(a), toBlock: hex(b) }]),
      rpc<Log[]>('eth_getLogs', [{ address: token, topics: [TRANSFER, null, t], fromBlock: hex(a), toBlock: hex(b) }]),
    ])
    logs.push(...out, ...inn)
  }
  const addr = (topic: string) => '0x' + topic.slice(26).toLowerCase()
  const peers = [...new Set(logs.map((l) => { const f = addr(l.topics[1]!), to = addr(l.topics[2]!); return f === dev ? to : f }))]
  const [codes, meta] = await Promise.all([
    batch(peers.map((p) => ({ method: 'eth_getCode', params: [p, 'latest'] }))),
    batch([
      { method: 'eth_call', params: [{ to: token, data: '0x313ce567' }, 'latest'] },
      { method: 'eth_call', params: [{ to: token, data: '0x18160ddd' }, 'latest'] },
      { method: 'eth_call', params: [{ to: token, data: '0x70a08231' + t.slice(2) }, 'latest'] },
    ]),
  ])
  const isContract = new Map(peers.map((p, i) => [p, typeof codes[i] === 'string' && (codes[i] as string).length > 2]))
  const dec = meta[0] ? Number(BigInt(meta[0] as string)) : 18
  const scale = (v: bigint) => Number(v) / 10 ** Math.min(36, dec)
  // per transaction: in from contracts minus out to contracts (a sell's tax transfer lands in the same tx)
  const byTx = new Map<string, { net: bigint; block: number }>()
  for (const l of logs) {
    const f = addr(l.topics[1]!), to = addr(l.topics[2]!)
    const peer = f === dev ? to : f
    if (!isContract.get(peer) || f === to) continue
    const v = BigInt(l.data)
    const e = byTx.get(l.transactionHash) ?? { net: 0n, block: parseInt(l.blockNumber, 16) }
    e.net += f === dev ? -v : v
    byTx.set(l.transactionHash, e)
  }
  const rows = [...byTx.entries()].filter(([, e]) => e.net !== 0n).sort((a, b) => a[1].block - b[1].block).slice(-200)
  const blocks = [...new Set(rows.map(([, e]) => e.block))]
  const heads = await batch(blocks.map((b) => ({ method: 'eth_getBlockByNumber', params: [hex(b), false] })))
  const ts = new Map(blocks.map((b, i) => [b, heads[i] ? parseInt((heads[i] as { timestamp: string }).timestamp, 16) * 1000 : 0]))
  const trades: DevTrade[] = rows.map(([tx, e]) => ({ t: ts.get(e.block) ?? 0, side: (e.net > 0n ? 'buy' : 'sell') as DevTrade['side'], tokens: scale(e.net > 0n ? e.net : -e.net), tx, block: e.block })).filter((x) => x.t > 0)
  const supply = meta[1] ? BigInt(meta[1] as string) : 0n, bal = meta[2] ? BigInt(meta[2] as string) : 0n
  return {
    trades,
    holdsPct: supply > 0n ? Number((bal * 1_000_000n) / supply) / 10_000 : null,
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
      dev = { address: d.dev, holdsPct: r.holdsPct, tokensBought: r.tokensBought, tokensSold: r.tokensSold }
    } catch { dev = { address: d.dev, holdsPct: null, tokensBought: 0, tokensSold: 0 } }
  }
  const v: Marks = { dev, trades, paid, tweets, x: Boolean(process.env.X_BEARER_TOKEN) }
  cache.set(t, { at: Date.now(), v })
  if (cache.size > 2000) cache.delete(cache.keys().next().value!)
  return v
}
