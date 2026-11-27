import { rawCall as queued } from './rpc/proxy'

// The open chart is 1-2 calls per view: go straight to the primary RPC (large log ranges in <1 s)
// instead of waiting behind the indexer in the shared 70/min queue. The queue stays the fallback.
const PRIMARY = process.env.ELYSIUM_RPC_URL || 'https://rpc.elysium.kinetiq.xyz'
// a node refusing the size of the request (too many logs, or a range cap such as publicnode's 50 000 blocks):
// only these shrink the range; anything else (429, timeouts) is transient and is retried as is
const RANGE_ERR = /limit exceeded|too many (results|logs)|exceed(ed|s)? maximum block range|block range|range is too large|max range|response size|query returned more than/i
class SizeError extends Error {}
async function rawCall(method: string, params: unknown[], lane: 'user' | 'bg'): Promise<any> {
  try {
    const r = await fetch(PRIMARY, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(8000) })
    if (r.ok) {
      const j = (await r.json()) as { result?: unknown; error?: { message?: string } }
      if (j.result !== undefined) return j.result
      const msg = j.error?.message ?? ''
      // too big a request: tell the caller at once so it splits the range (the queue would only fail the same way)
      if (RANGE_ERR.test(msg)) throw new SizeError(msg)
      if (j.error && !/rate|limit|too many|capacity/i.test(msg)) throw new Error(msg)
    }
  } catch (e) { if (e instanceof SizeError || !/abort|fetch|rate|limit/i.test((e as Error).message)) throw e }
  return queued(method, params, lane)
}

/**
 * Candles straight from the chain for one Uniswap v4 pool: a single eth_getLogs (filtered on the poolId)
 * covers hours of Elysium blocks in well under a second, so the open chart never waits on GeckoTerminal.
 * Logs are kept per pool and only new blocks are fetched on refresh.
 */
export const V4_MANAGERS = ['0xe2e105d3f7209a9da11f83ccf3e7398a753823f1', '0x5c54a7293d96b11a29a0256ee8dfdbc3059637da']
const V4_SWAP = '0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f'
// Uniswap v3 Swap(sender, recipient, int256 amount0, int256 amount1, uint160 sqrtPriceX96, ...): also Aero Slipstream and Ramses v3
const V3_SWAP = '0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67'
const BLOCKS_PER_SEC = 7.5
const MAX_SPAN = 400_000

export const IV_SEC: Record<string, number> = { '1m': 60, '5m': 300, '15m': 900 }
const MAX_SPAN_LONG = 700_000
export type OCandle = { t: number; o: number; h: number; l: number; c: number; v: number }
type Swap = { block: number; ts: number; tx: string; a0: bigint; a1: bigint; sqrt: bigint }
type Entry = { from: number; to: number; swaps: Swap[]; at: number }

const g = globalThis as unknown as { __oc?: Map<string, Entry>; __ocJobs?: Map<string, Promise<Swap[]>>; __dec?: Map<string, number> }
const cache: Map<string, Entry> = (g.__oc ??= new Map())
const jobs = (g.__ocJobs ??= new Map())
const decs = (g.__dec ??= new Map())

const word = (d: string, i: number) => BigInt('0x' + d.slice(2 + i * 64, 2 + (i + 1) * 64))
// int128 values are sign-extended to a full 256-bit word in the log data
const int256 = (v: bigint) => (v >= 1n << 255n ? v - (1n << 256n) : v)
const hex = (n: number) => '0x' + n.toString(16)

async function decimals(token: string): Promise<number> {
  if (/^0x0{40}$/.test(token)) return 18
  const hit = decs.get(token)
  if (hit !== undefined) return hit
  try {
    const d = Number(await rawCall('eth_call', [{ to: token, data: '0x313ce567' }, 'latest'], 'user'))
    const v = d >= 0 && d <= 36 ? d : 18
    decs.set(token, v)
    return v
  } catch { return 18 }
}

// the block span that last worked for each pool: a busy pool overflows the node's 10 000-log cap on big spans,
// so remembering it saves a ladder of failing calls on every refresh
const g2 = globalThis as unknown as { __ocSpan?: Map<string, number>; __ocFill?: Set<string> }
const spans = (g2.__ocSpan ??= new Map())
const filling = (g2.__ocFill ??= new Set())

async function logsOnce(pool: string, a: number, b: number): Promise<Swap[]> {
  // v4: one PoolManager, filtered by poolId; amounts from the trader's side.
  // v3-style pools (20-byte address): the pool itself emits; amounts from the pool's side, so flip them.
  const v3 = pool.length === 42
  const filter = v3 ? { address: pool, topics: [V3_SWAP] } : { address: V4_MANAGERS, topics: [V4_SWAP, pool] }
  const raw: any[] = await rawCall('eth_getLogs', [{ ...filter, fromBlock: hex(a), toBlock: hex(b) }], 'user')
  const k = v3 ? -1n : 1n
  return raw.map((l) => ({ block: Number(l.blockNumber), ts: Number(l.blockTimestamp ?? 0), tx: String(l.transactionHash), a0: k * int256(word(l.data, 0)), a1: k * int256(word(l.data, 1)), sqrt: word(l.data, 2) }))
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Swaps in [from, to]: chunks of the span known to work for this pool, in order, halving a chunk that overflows. */
async function logs(pool: string, from: number, to: number): Promise<Swap[]> {
  const span = Math.min(spans.get(pool) ?? to - from + 1, to - from + 1)
  const one = async (a: number, b: number, tries = 0): Promise<Swap[]> => {
    try {
      return await logsOnce(pool, a, b)
    } catch (e) {
      if (!RANGE_ERR.test((e as Error).message ?? '')) {
        // rate limited or a blip: same range again after a pause, a few times
        if (tries >= 3) throw e
        await sleep(700 * (tries + 1))
        return one(a, b, tries + 1)
      }
      if (b - a + 1 <= 5_000) throw e
      const half = Math.floor((b - a + 1) / 2)
      spans.set(pool, Math.min(spans.get(pool) ?? Infinity, half))
      const mid = a + half - 1
      return [...(await one(a, mid)), ...(await one(mid + 1, b))]
    }
  }
  const chunks: [number, number][] = []
  for (let a = from; a <= to; a += span) chunks.push([a, Math.min(a + span - 1, to)])
  const out: Swap[] = []
  for (const [a, b] of chunks) out.push(...(await one(a, b)))
  return out
}

/** ~1 hour of blocks: what a cold chart fetches before answering; the rest is filled in behind it. */
const QUICK_SPAN = 30_000

/** one backfill step: small enough for any RPC's range cap and quick to answer */
const FILL_SPAN = 50_000

/**
 * Fills a pool's cached swaps back to block `want` in the background, newest first, one 50 000-block step at a time
 * with a short pause between steps (the primary RPC answers bursts and parallel getLogs with 429). Every step that
 * lands is kept, so the chart's history grows step by step even if a later step fails; one fill per pool.
 */
function backfill(pool: string, want: number) {
  const c = cache.get(pool)
  if (!c || c.from <= want || filling.has(pool)) return
  filling.add(pool)
  ;(async () => {
    for (let to = c.from - 1; to >= want;) {
      const from = Math.max(want, to - FILL_SPAN + 1)
      const older = await logs(pool, from, to)
      const e = cache.get(pool)
      if (!e || e.from !== to + 1) return // the entry was replaced meanwhile
      e.swaps = older.concat(e.swaps)
      e.from = from
      to = from - 1
      await sleep(250)
    }
  })()
    .catch(() => { /* kept what landed; the next request continues from there */ })
    .finally(() => filling.delete(pool))
}

/** Swaps of `pool` from `secs` ago up to the latest block; concurrent callers share one fetch. */
async function swapsSince(pool: string, secs: number): Promise<Swap[]> {
  const running = jobs.get(pool)
  if (running) return running
  const job = (async () => {
    const latest = Number(await rawCall('eth_blockNumber', [], 'user'))
    const want = Math.max(0, latest - Math.min(secs > 50_000 ? MAX_SPAN_LONG : MAX_SPAN, Math.ceil(secs * BLOCKS_PER_SEC)))
    const c = cache.get(pool)
    // a known pool: only the new blocks are fetched; older history still missing is filled in behind the answer
    if (c && (c.from <= want || filling.has(pool))) {
      if (latest > c.to) {
        const fresh = await logs(pool, c.to + 1, latest)
        c.swaps = c.swaps.concat(fresh)
        c.to = latest
      }
      c.at = Date.now()
      if (c.from > want) backfill(pool, want)
      return c.swaps.filter((s: Swap) => s.block >= want)
    }
    // a cold pool: answer with the last ~hour right away (one fast call), then backfill the rest of the window
    const quickFrom = Math.max(want, latest - QUICK_SPAN)
    const swaps = await logs(pool, quickFrom, latest)
    cache.set(pool, { from: quickFrom, to: latest, swaps, at: Date.now() })
    if (cache.size > 300) for (const [k, v] of cache) if (Date.now() - v.at > 10 * 60_000) cache.delete(k)
    if (quickFrom > want) backfill(pool, want)
    return swaps
  })()
  jobs.set(pool, job)
  try { return await job } finally { jobs.delete(pool) }
}

/** OHLCV of the base token priced in the quote token, plus the latest swaps (newest first). */
export async function chainCandles(pool: string, token: string, quote: string, iv: string, bars = 300) {
  const sec = IV_SEC[iv]
  if (!sec) throw new Error('interval not served on-chain')
  const base = token.toLowerCase(), q = quote.toLowerCase()
  const baseIs0 = BigInt(base) < BigInt(q)
  const [db, dq] = await Promise.all([decimals(base), decimals(q)])
  const swaps = await swapsSince(pool.toLowerCase(), sec * bars)
  const Q192 = 1n << 192n
  const out = new Map<number, OCandle>()
  const trades: { ts: number; tx: string; side: 'buy' | 'sell'; base: number; quote: number; price: number }[] = []
  for (const s of swaps) {
    if (!s.sqrt || !s.ts) continue
    const p10 = Number((s.sqrt * s.sqrt * 10n ** 18n) / Q192) / 1e18 // raw token1 per raw token0
    const raw = baseIs0 ? p10 : 1 / p10                               // raw quote per raw base
    const price = raw * 10 ** (db - dq)                                // whole quote per whole base
    if (!isFinite(price) || price <= 0) continue
    const aBase = baseIs0 ? s.a0 : s.a1, aQuote = baseIs0 ? s.a1 : s.a0
    const vq = Math.abs(Number(aQuote)) / 10 ** dq
    const t = Math.floor(s.ts / sec) * sec
    const k = out.get(t)
    if (!k) out.set(t, { t, o: price, h: price, l: price, c: price, v: vq })
    else { k.h = Math.max(k.h, price); k.l = Math.min(k.l, price); k.c = price; k.v += vq }
    // amounts are from the trader's side: receiving the base token is a buy
    trades.push({ ts: s.ts, tx: s.tx, side: aBase > 0n ? 'buy' : 'sell', base: Math.abs(Number(aBase)) / 10 ** db, quote: vq, price })
  }
  // open of each bar = close of the bar before, so candles connect like on an exchange chart
  const list = [...out.values()].sort((a, b) => a.t - b.t)
  for (let i = 1; i < list.length; i++) { const k = list[i]!; k.o = list[i - 1]!.c; k.h = Math.max(k.h, k.o); k.l = Math.min(k.l, k.o) }
  return { candles: list.slice(-bars), trades: trades.slice(-60).reverse() }
}
