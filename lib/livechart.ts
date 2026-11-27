/**
 * The dashboard's live market for one token from its own pool's swap logs (v4 and v3-style pools): USD candles and the
 * latest trades, with each trader resolved from its transaction. Shared by /api/quarn/live and the background warmer.
 */
import { chainCandles } from './onchain'
import { batch } from './rpcbatch'

type DsPair = { chainId: string; dexId?: string; pairAddress: string; priceUsd?: string; priceNative?: string; liquidity?: { usd?: number }; baseToken: { address: string; symbol: string }; quoteToken: { address: string; symbol: string } }

/** Deepest DexScreener pair for the token (fast, no tight rate limit). */
async function dsPair(a: string): Promise<DsPair | null> {
  try {
    const r = await fetch(`https://api.dexscreener.com/tokens/v1/elysium/${a}`, { headers: { 'user-agent': 'quarn-dashboard' }, next: { revalidate: 20 }, signal: AbortSignal.timeout(5000) })
    const list = ((await r.json()) as DsPair[]).filter((p) => p.chainId === 'elysium')
    return list.sort((x, y) => (y.liquidity?.usd ?? 0) - (x.liquidity?.usd ?? 0))[0] ?? null
  } catch { return null }
}

const g = globalThis as unknown as { __txfrom?: Map<string, string> }
const txFrom = (g.__txfrom ??= new Map())

/** Which on-chain bars serve each window (anything longer stays on GeckoTerminal). */
export const CHAIN_VIEW: Record<string, { iv: string; bars: number }> = { '1m': { iv: '1m', bars: 300 }, '5m': { iv: '5m', bars: 300 }, '15m': { iv: '15m', bars: 300 }, '1h': { iv: '1m', bars: 60 }, '24h': { iv: '15m', bars: 96 } }

/** v4 pools: candles and trades from the pool's own swap logs; trader = sender of each tx (one batch call). */
export async function chainChart(a: string, view: { iv: string; bars: number }, usd: boolean) {
  const p = await dsPair(a)
  if (!p || !/^0x([0-9a-fA-F]{64}|[0-9a-fA-F]{40})$/.test(p.pairAddress) || !/^(uniswap|aero|ramses)/.test(p.dexId ?? '')) return null
  const mine = p.baseToken.address.toLowerCase() === a
  const quoteAddr = (mine ? p.quoteToken.address : p.baseToken.address).toLowerCase()
  const quoteUsd = p.priceUsd && p.priceNative ? Number(p.priceUsd) / Number(p.priceNative) : null
  const r = await chainCandles(p.pairAddress, a, quoteAddr, view.iv, view.bars)
  const k = usd && quoteUsd ? quoteUsd : 1
  const missing = r.trades.map((t) => t.tx).filter((h) => !txFrom.has(h))
  if (missing.length) {
    const res = await batch(missing.map((h) => ({ method: 'eth_getTransactionByHash', params: [h] })))
    missing.forEach((h, i) => { const f = (res[i] as { from?: string } | null)?.from; if (f) txFrom.set(h, f.toLowerCase()) })
    if (txFrom.size > 20_000) txFrom.clear()
  }
  const trades = r.trades.map((t) => ({
    ts: new Date(t.ts * 1000).toISOString(), tx: t.tx, wallet: txFrom.get(t.tx) ?? '', kind: t.side,
    usd: quoteUsd ? t.quote * quoteUsd : 0, amount: t.base, quoteAmount: t.quote, price: quoteUsd ? t.price * quoteUsd : t.price,
  }))
  const candles = r.candles.map((c) => ({ t: c.t * 1000, o: c.o * k, h: c.h * k, l: c.l * k, c: c.c * k, v: c.v * (quoteUsd ?? 1) }))
  return { pool: p.pairAddress, name: `${p.baseToken.symbol} / ${p.quoteToken.symbol}`, quote: mine ? p.quoteToken.symbol : p.baseToken.symbol, candles, trades, source: 'chain' }
}
