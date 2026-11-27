import { NextResponse } from 'next/server';
import { fail } from '@/lib/server/quarn';
import { limit } from '@/lib/server/ratelimit';
import { gtGet } from '@/lib/gt';
import { chainCandles } from '@/lib/onchain';
import { batch } from '@/lib/rpcbatch';

type DsPair = { chainId: string; pairAddress: string; priceUsd?: string; priceNative?: string; liquidity?: { usd?: number }; baseToken: { address: string; symbol: string }; quoteToken: { address: string; symbol: string } };
/** Deepest DexScreener pair for the token (fast, no tight rate limit). */
async function dsPair(a: string): Promise<DsPair | null> {
  try {
    const r = await fetch(`https://api.dexscreener.com/tokens/v1/elysium/${a}`, { headers: { 'user-agent': 'quarn-dashboard' }, next: { revalidate: 20 }, signal: AbortSignal.timeout(5000) });
    const list = ((await r.json()) as DsPair[]).filter((p) => p.chainId === 'elysium');
    return list.sort((x, y) => (y.liquidity?.usd ?? 0) - (x.liquidity?.usd ?? 0))[0] ?? null;
  } catch { return null; }
}
const g = globalThis as unknown as { __txfrom?: Map<string, string> };
const txFrom = (g.__txfrom ??= new Map());

/** v4 pools: candles and trades from the pool's own swap logs; trader = sender of each tx (one batch call). */
async function fromChain(a: string, view: { iv: string; bars: number }, usd: boolean) {
  const p = await dsPair(a);
  if (!p || !/^0x([0-9a-fA-F]{64}|[0-9a-fA-F]{40})$/.test(p.pairAddress) || !/^(uniswap|aero|ramses)/.test((p as DsPair & { dexId?: string }).dexId ?? '')) return null;
  const mine = p.baseToken.address.toLowerCase() === a;
  const quoteAddr = (mine ? p.quoteToken.address : p.baseToken.address).toLowerCase();
  const quoteUsd = p.priceUsd && p.priceNative ? Number(p.priceUsd) / Number(p.priceNative) : null;
  const r = await chainCandles(p.pairAddress, a, quoteAddr, view.iv, view.bars);
  const k = usd && quoteUsd ? quoteUsd : 1;
  const missing = r.trades.map((t) => t.tx).filter((h) => !txFrom.has(h));
  if (missing.length) {
    const res = await batch(missing.map((h) => ({ method: 'eth_getTransactionByHash', params: [h] })));
    missing.forEach((h, i) => { const f = (res[i] as { from?: string } | null)?.from; if (f) txFrom.set(h, f.toLowerCase()); });
    if (txFrom.size > 20_000) txFrom.clear();
  }
  const trades = r.trades.map((t) => ({
    ts: new Date(t.ts * 1000).toISOString(), tx: t.tx, wallet: txFrom.get(t.tx) ?? '', kind: t.side,
    usd: quoteUsd ? t.quote * quoteUsd : 0, amount: t.base, quoteAmount: t.quote, price: quoteUsd ? t.price * quoteUsd : t.price,
  }));
  const candles = r.candles.map((c) => ({ t: c.t * 1000, o: c.o * k, h: c.h * k, l: c.l * k, c: c.c * k, v: c.v * (quoteUsd ?? 1) }));
  return { pool: p.pairAddress, name: `${p.baseToken.symbol} / ${p.quoteToken.symbol}`, quote: mine ? p.quoteToken.symbol : p.baseToken.symbol, candles, trades, source: 'chain' };
}
/** Which on-chain bars serve each window (anything longer stays on GeckoTerminal). */
const CHAIN_VIEW: Record<string, { iv: string; bars: number }> = { '1m': { iv: '1m', bars: 300 }, '5m': { iv: '5m', bars: 300 }, '15m': { iv: '15m', bars: 300 }, '1h': { iv: '1m', bars: 60 }, '24h': { iv: '15m', bars: 96 } };

// every GeckoTerminal call goes through lib/gt: shared rate limit, 55 s cache, stale copy served while it refreshes
const get = async (path: string, _revalidate?: number) => {
  // GeckoTerminal's free limit answers 429 for a few seconds when it is busy: wait and retry before failing
  for (let i = 0; ; i++) {
    try { return JSON.parse(await gtGet(`/networks/elysium${path}`)) }
    catch (e) { if (i >= 1) throw e; await new Promise((r) => setTimeout(r, 1500)) }
  }
}

/** Window → GeckoTerminal OHLCV query. */
const IV: Record<string, string> = {
  '1m': 'minute?aggregate=1&limit=300', '5m': 'minute?aggregate=5&limit=300', '15m': 'minute?aggregate=15&limit=300',
  '1h': 'hour?aggregate=1&limit=300', '4h': 'hour?aggregate=4&limit=300', '1d': 'day?aggregate=1&limit=300',
};
const TF: Record<string, string> = {
  '1h': 'minute?aggregate=1&limit=60',
  '24h': 'minute?aggregate=15&limit=96',
  '7d': 'hour?aggregate=1&limit=168',
  '30d': 'hour?aggregate=4&limit=180',
};

type Trade = { attributes: { block_timestamp: string; tx_hash: string; tx_from_address: string; kind: 'buy' | 'sell'; volume_in_usd: string; from_token_amount: string; to_token_amount: string; price_from_in_usd: string; price_to_in_usd: string } };

/**
 * Live market of one Elysium token from its deepest pool (GeckoTerminal): USD candles for the window
 * and the latest swaps. Cached a few seconds so many viewers share one upstream call.
 */
export async function GET(req: Request, { params }: { params: Promise<{ addr: string }> }) {
  const blocked = await limit('chain'); if (blocked) return blocked;
  const { addr } = await params;
  if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) return fail(400, 'INVALID_ADDRESS', 'paste a 0x + 40 hex address');
  const sp = new URL(req.url).searchParams;
  const tf = IV[sp.get('iv') ?? ''] ?? TF[sp.get('tf') ?? '24h'] ?? TF['24h']!;
  const currency = sp.get('cur') === 'token' ? 'token' : 'usd';
  const a = addr.toLowerCase();
  const view = CHAIN_VIEW[sp.get('iv') ?? ''] ?? (sp.get('iv') ? undefined : CHAIN_VIEW[sp.get('tf') ?? '24h']);
  if (view) {
    try {
      const d = await fromChain(a, view, currency === 'usd');
      if (d && (d.candles.length || d.trades.length)) return NextResponse.json({ data: d }, { headers: { 'cache-control': 'no-store' } });
    } catch { /* fall back to GeckoTerminal below */ }
  }
  try {
    const pools = await get(`/tokens/${a}/pools?page=1`, 120);
    const pool = pools.data?.[0];
    if (!pool) return NextResponse.json({ data: null });
    const id: string = pool.attributes.address;
    const base = (pool.relationships?.base_token?.data?.id ?? '').endsWith(a);
    const [o, t] = await Promise.all([
      get(`/pools/${id}/ohlcv/${tf}&currency=${currency}&token=${base ? 'base' : 'quote'}`, 20),
      get(`/pools/${id}/trades`, 8),
    ]);
    const candles = ((o.data?.attributes?.ohlcv_list ?? []) as number[][])
      .map(([ts, op, hi, lo, cl, vol]) => ({ t: ts! * 1000, o: op!, h: hi!, l: lo!, c: cl!, v: vol! }))
      .sort((x, y) => x.t - y.t);
    const trades = ((t.data ?? []) as Trade[]).slice(0, 300).map(({ attributes: x }) => {
      // "kind" is from the pool's base token; flip it when our token is the quote side
      const kind = base ? x.kind : x.kind === 'buy' ? 'sell' : 'buy';
      const amount = Number(kind === 'buy' ? x.to_token_amount : x.from_token_amount);
      const quoteAmount = Number(kind === 'buy' ? x.from_token_amount : x.to_token_amount);
      return { ts: x.block_timestamp, tx: x.tx_hash, wallet: x.tx_from_address, kind, usd: Number(x.volume_in_usd), amount, quoteAmount, price: Number(kind === 'buy' ? x.price_to_in_usd : x.price_from_in_usd) };
    });
    const quote = String(pool.attributes.name ?? '').split(' / ')[base ? 1 : 0] ?? '';
    return NextResponse.json({ data: { pool: id, name: pool.attributes.name, quote, candles, trades } }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return fail(503, 'MARKET_UNAVAILABLE', 'live market data is not reachable right now');
  }
}
