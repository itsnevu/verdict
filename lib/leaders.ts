import { db } from './db'
import { migrate } from './db/migrate'
import { bestPrices, type DsPair } from './tokprices'

/**
 * Top traders on Elysium, from our own swap index. Each swap's trader is the wallet that sent the transaction
 * (swaps.trader, filled by the indexer from eth_getTransactionByHash). Per wallet over the window:
 *   bought = quote paid into pools, sold = quote received, both in USD at today's quote price;
 *   net = sold - bought: what the wallet took out (positive) or put in (negative). It is a cash flow, not PnL:
 *   tokens still held are not counted.
 */
const WHYPE = '0xba876237b0f021a6c6d852d6c26e107997cc5e81'
const NATIVE = '0x0000000000000000000000000000000000000000'
export const WINDOWS = { '1h': 3600, '6h': 6 * 3600, '24h': 86_400, '7d': 7 * 86_400 } as const
export type Win = keyof typeof WINDOWS
export type Leader = { wallet: string; trades: number; buys: number; sells: number; boughtUsd: number; soldUsd: number; netUsd: number; volumeUsd: number; tokens: number; lastTs: number }
export type Leaders = { window: Win; since: number; rows: Leader[]; swaps: number; withTrader: number; quotePrices: Record<string, number>; coverage: { from: number | null; to: number | null } }

type Row = { trader: string; ts: number; amount0: string; amount1: string; base_is_token0: number | null; kind: string; quote: string | null; dec_quote: number | null; base: string | null }

const g = globalThis as unknown as { __qp?: { at: number; v: Record<string, number> }; __leaders?: Map<string, { at: number; v: Leaders }> }
const cache = (g.__leaders ??= new Map())

/** USD price of each quote token (WHYPE stands in for native HYPE), cached a minute. */
async function quotePrices(quotes: string[]): Promise<Record<string, number>> {
  if (g.__qp && Date.now() - g.__qp.at < 60_000) return g.__qp.v
  const want = new Set(quotes.map((q) => (q === NATIVE ? WHYPE : q)))
  const out: Record<string, number> = {}
  try {
    const r = await fetch(`https://api.dexscreener.com/tokens/v1/elysium/${[...want].slice(0, 30).join(',')}`, { headers: { 'user-agent': 'quarn-dashboard' }, signal: AbortSignal.timeout(6000) })
    const pairs = (await r.json()) as DsPair[]
    const best = bestPrices(Array.isArray(pairs) ? pairs : [], want)
    for (const [k, v] of Object.entries(best)) if (v.priceUsd) out[k] = v.priceUsd
  } catch { return g.__qp?.v ?? {} }
  if (out[WHYPE]) out[NATIVE] = out[WHYPE]
  g.__qp = { at: Date.now(), v: out }
  return out
}

/** Quote amount the trader paid (negative) or received (positive), in whole quote units. */
export function quoteFlow(r: Pick<Row, 'amount0' | 'amount1' | 'base_is_token0' | 'kind' | 'dec_quote'>): number | null {
  if (r.base_is_token0 === null) return null
  const raw = BigInt(r.base_is_token0 === 1 ? r.amount1 : r.amount0)
  // v4 logs amounts from the trader's side; v2/v3 from the pool's side, so flip those
  const trader = r.kind === 'v4' ? raw : -raw
  return Number(trader) / 10 ** (r.dec_quote ?? 18)
}

export function rank(rows: Row[], prices: Record<string, number>): Leader[] {
  const by = new Map<string, Leader & { tokenSet: Set<string> }>()
  for (const r of rows) {
    const q = quoteFlow(r)
    const px = r.quote ? prices[r.quote] : undefined
    if (q === null || !px || q === 0) continue
    const usd = Math.abs(q) * px
    const l = by.get(r.trader) ?? { wallet: r.trader, trades: 0, buys: 0, sells: 0, boughtUsd: 0, soldUsd: 0, netUsd: 0, volumeUsd: 0, tokens: 0, lastTs: 0, tokenSet: new Set<string>() }
    l.trades++
    if (q < 0) { l.buys++; l.boughtUsd += usd } else { l.sells++; l.soldUsd += usd }
    l.volumeUsd += usd
    if (r.base) l.tokenSet.add(r.base)
    l.lastTs = Math.max(l.lastTs, r.ts)
    by.set(r.trader, l)
  }
  return [...by.values()].map(({ tokenSet, ...l }) => ({ ...l, tokens: tokenSet.size, netUsd: l.soldUsd - l.boughtUsd }))
}

export async function leaders(win: Win): Promise<Leaders> {
  const hit = cache.get(win)
  if (hit && Date.now() - hit.at < 20_000) return hit.v
  migrate()
  const since = Math.floor(Date.now() / 1000) - WINDOWS[win]
  const rows = db.prepare(`SELECT s.trader, s.ts, s.amount0, s.amount1, p.base_is_token0, p.kind, lower(p.quote) quote, p.dec_quote, lower(p.base) base
    FROM swaps s JOIN pools p ON p.pool = s.pool WHERE s.ts >= ? AND s.trader IS NOT NULL`).all(since) as Row[]
  const counts = db.prepare('SELECT count(*) n, sum(trader IS NOT NULL) t, min(ts) a, max(ts) b FROM swaps WHERE ts >= ?').get(since) as { n: number; t: number | null; a: number | null; b: number | null }
  const quotes = [...new Set(rows.map((r) => r.quote).filter((q): q is string => !!q))]
  const prices = await quotePrices(quotes)
  const v: Leaders = {
    window: win, since, rows: rank(rows, prices).sort((a, b) => b.volumeUsd - a.volumeUsd).slice(0, 200),
    swaps: counts.n, withTrader: counts.t ?? 0, quotePrices: prices, coverage: { from: counts.a, to: counts.b },
  }
  cache.set(win, { at: Date.now(), v })
  return v
}
