/**
 * BasedBot-style quick facts for a fresh token, read from the chain since launch:
 * top 10 holders' share (contracts and pools excluded), the creator's share, what the first-block buyers
 * ("snipers") still hold, and whether the token has a paid DexScreener profile. Cached 60 s per token.
 */
import { batch } from './rpcbatch'
import { swr } from './swr'

const RPC = process.env.ELYSIUM_RPC_URL ?? 'https://rpc.elysium.kinetiq.xyz'
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'
const ZERO = '0x0000000000000000000000000000000000000000'
const DEAD = '0x000000000000000000000000000000000000dead'
const BLOCK_MS = 100 // Elysium block time

export type TokenInfo = { holders: number; top10: number | null; dev: number | null; snipers: number | null; snipersCount: number; paid: boolean; burned: number | null }

type Log = { topics: string[]; data: string; blockNumber: string; transactionHash: string }
const g = globalThis as unknown as { __tinfo?: Map<string, { at: number; v: TokenInfo }>; __code?: Map<string, boolean> }
const cache = (g.__tinfo ??= new Map())
const codes = (g.__code ??= new Map())

const rpc = async (method: string, params: unknown[]): Promise<unknown> => {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(12_000) })
      if (r.status === 429) throw new Error('rate limited')
      const j = (await r.json()) as { result?: unknown; error?: { message: string } }
      if (j.error) throw new Error(j.error.message)
      return j.result
    } catch (e) {
      // block-range errors are handled by the caller; anything else (rate limits, timeouts) is retried
      if (i >= 3 || /range|limit exceeded|too many results/i.test((e as Error).message)) throw e
      await new Promise((r) => setTimeout(r, 600 * (i + 1)))
    }
  }
}

async function logsBetween(token: string, from: number, to: number, depth = 0): Promise<Log[]> {
  try {
    return (await rpc('eth_getLogs', [{ address: token, topics: [TRANSFER], fromBlock: '0x' + from.toString(16), toBlock: '0x' + to.toString(16) }])) as Log[]
  } catch (e) {
    if (depth > 8 || to <= from || !/limit|too many|exceed|range/i.test((e as Error).message)) throw e
    const mid = Math.floor((from + to) / 2)
    return [...(await logsBetween(token, from, mid, depth + 1)), ...(await logsBetween(token, mid + 1, to, depth + 1))]
  }
}

async function isContract(a: string) {
  // a failed lookup must not be remembered as "plain wallet": that would count pools as holders
  if (!codes.has(a)) codes.set(a, String(await rpc('eth_getCode', [a, 'latest'])).length > 2)
  return codes.get(a)!
}

async function preloadCodes(list: string[]) {
  const todo = [...new Set(list)].filter((a) => !codes.has(a))
  if (!todo.length) return
  const res = await batch(todo.map((a) => ({ method: 'eth_getCode', params: [a, 'latest'] })))
  todo.forEach((a, i) => { if (typeof res[i] === 'string') codes.set(a, (res[i] as string).length > 2) })
}

const addr = (topic: string) => '0x' + topic.slice(26).toLowerCase()

async function paidOnDexScreener(token: string) {
  try {
    const r = await fetch(`https://api.dexscreener.com/orders/v1/elysium/${token}`, { headers: { 'user-agent': 'quarn-dashboard' }, signal: AbortSignal.timeout(6000) })
    const j = (await r.json()) as { orders?: { type: string; status: string }[] }
    return (j.orders ?? []).some((o) => o.type === 'tokenProfile' && o.status === 'approved')
  } catch { return false }
}

// one token at a time (~2 s each): rows asking together trip the public RPC's rate limit
const q = globalThis as unknown as { __tslots?: { n: number; wait: (() => void)[] } }
const slots = (q.__tslots ??= { n: 0, wait: [] })
async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (slots.n >= 3) await new Promise<void>((r) => slots.wait.push(r))
  slots.n++
  try { return await fn() } finally { slots.n--; slots.wait.shift()?.() }
}

/**
 * Facts are fresh for 60 s; after that the last copy is served at once (up to 30 min old) while one background read
 * replaces it, so a row never waits on the chain twice. The background warmer keeps the feed's first rows loaded.
 */
export async function tokenInfo(token: string, o: { bornAt?: number | null; creator?: string | null } = {}): Promise<TokenInfo> {
  const t = token.toLowerCase()
  return swr(`tinfo:${t}`, { fresh: 60_000, maxStale: 30 * 60_000 }, () => withSlot(() => read(t, o)))
}
async function read(t: string, o: { bornAt?: number | null; creator?: string | null }): Promise<TokenInfo> {
  const paid = paidOnDexScreener(t) // runs while the chain is read
  const head = parseInt(String(await rpc('eth_blockNumber', [])), 16)
  // only tokens up to ~3 days old are read in full; older ones would take too many log calls
  const ageBlocks = o.bornAt ? Math.ceil((Date.now() - o.bornAt) / BLOCK_MS) + 600 : 2_600_000
  const from = Math.max(0, head - Math.min(ageBlocks, 2_600_000))
  const span = 400_000
  const ranges: [number, number][] = []
  for (let b = from; b <= head; b += span) ranges.push([b, Math.min(head, b + span - 1)])
  const logs: Log[] = (await Promise.all(ranges.map(([a, b]) => logsBetween(t, a, b)))).flat()

  const bal = new Map<string, bigint>()
  let minted = 0n, burned = 0n
  for (const l of logs) {
    const f = addr(l.topics[1]!), to = addr(l.topics[2]!), v = BigInt(l.data === '0x' ? '0x0' : l.data)
    if (f === ZERO) minted += v; else bal.set(f, (bal.get(f) ?? 0n) - v)
    if (to === ZERO || to === DEAD) burned += v; else bal.set(to, (bal.get(to) ?? 0n) + v)
  }
  const supply = BigInt(String(await rpc('eth_call', [{ to: t, data: '0x18160ddd' }, 'latest']))) || minted
  const pct = (v: bigint) => (supply > 0n ? Number((v * 1_000_000n) / supply) / 10_000 : null)

  const holders = [...bal.entries()].filter(([, v]) => v > 0n).sort((a, b) => (b[1] > a[1] ? 1 : -1))
  const firstBlock0 = logs.length ? parseInt(logs[0]!.blockNumber, 16) : 0
  const early = logs.filter((l) => parseInt(l.blockNumber, 16) <= firstBlock0 + 20).flatMap((l) => [addr(l.topics[1]!), addr(l.topics[2]!)])
  await preloadCodes([...holders.slice(0, 40).map(([a]) => a), ...early])
  const wallets: [string, bigint][] = []
  for (const [a, v] of holders.slice(0, 40)) { if (a === t || (await isContract(a))) continue; wallets.push([a, v]); if (wallets.length >= 10) break }
  const top10 = pct(wallets.reduce((s, [, v]) => s + v, 0n))

  // the creator: given by the launchpad, else the sender of the first mint transaction
  let creator = o.creator?.toLowerCase() ?? null
  if (!creator && logs[0]) {
    const tx = (await rpc('eth_getTransactionByHash', [logs[0].transactionHash]).catch(() => null)) as { from?: string } | null
    creator = tx?.from?.toLowerCase() ?? null
  }
  const dev = creator ? pct(bal.get(creator) ?? 0n) : null

  // snipers: plain wallets that received tokens from a contract within the first 20 blocks of trading
  const firstBlock = logs.length ? parseInt(logs[0]!.blockNumber, 16) : 0
  const sn = new Set<string>()
  for (const l of logs) {
    if (parseInt(l.blockNumber, 16) > firstBlock + 20) break
    const f = addr(l.topics[1]!), to = addr(l.topics[2]!)
    if (f === ZERO || to === creator || to === t) continue
    if ((await isContract(f)) && !(await isContract(to))) sn.add(to)
  }
  const snipers = pct([...sn].reduce((s, a) => s + ((bal.get(a) ?? 0n) > 0n ? bal.get(a)! : 0n), 0n))

  const v: TokenInfo = { holders: holders.length, top10, dev, snipers, snipersCount: sn.size, paid: await paid, burned: pct(burned) }
  cache.set(t, { at: Date.now(), v })
  return v
}
