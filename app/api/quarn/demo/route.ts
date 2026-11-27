import { NextResponse } from 'next/server';
import { chainCandles } from '@/lib/onchain';
import { batch } from '@/lib/rpcbatch';

export const dynamic = 'force-dynamic';

/**
 * Live data for the landing page's dashboard demo: one fixed token (KNTQ), never a parameter, so this
 * public route cannot be used as a free indexer. One upstream read per 20 s, shared by every visitor.
 */
const TOKEN = '0xe45a355d9e9cad2ad85f2d03e3ee3102a036acf0';
const TTL = 20_000;

type DsPair = { chainId: string; dexId?: string; pairAddress: string; priceUsd?: string; priceNative?: string; liquidity?: { usd?: number }; baseToken: { address: string; symbol: string }; quoteToken: { address: string; symbol: string } };
type Demo = {
  token: string; pool: string; quote: string; quoteUsd: number | null; block: number | null;
  candles: { t: number; o: number; h: number; l: number; c: number; v: number }[];
  trades: { ts: number; tx: string; wallet: string; kind: 'buy' | 'sell'; usd: number; amount: number; quoteAmount: number; price: number }[];
};

const g = globalThis as unknown as { __demo?: { at: number; v: Demo }; __demoJob?: Promise<Demo> };

async function read(): Promise<Demo> {
  const r = await fetch(`https://api.dexscreener.com/tokens/v1/elysium/${TOKEN}`, { headers: { 'user-agent': 'quarn-dashboard' }, signal: AbortSignal.timeout(6000), cache: 'no-store' });
  const pairs = ((await r.json()) as DsPair[]).filter((p) => p.chainId === 'elysium' && /^0x([0-9a-fA-F]{64}|[0-9a-fA-F]{40})$/.test(p.pairAddress) && /^(uniswap|aero|ramses)/.test(p.dexId ?? ''));
  const p = pairs.sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0];
  if (!p) throw new Error('no pool');
  const mine = p.baseToken.address.toLowerCase() === TOKEN;
  const quoteAddr = (mine ? p.quoteToken.address : p.baseToken.address).toLowerCase();
  const quoteUsd = p.priceUsd && p.priceNative ? Number(p.priceUsd) / Number(p.priceNative) : null;
  const k = quoteUsd ?? 1;
  const c = await chainCandles(p.pairAddress, TOKEN, quoteAddr, '15m', 96);
  const trades = c.trades.slice(0, 14);
  const [blockHex, ...txs] = await batch([{ method: 'eth_blockNumber', params: [] }, ...trades.map((t) => ({ method: 'eth_getTransactionByHash', params: [t.tx] }))]);
  return {
    token: TOKEN, pool: p.pairAddress, quote: mine ? p.quoteToken.symbol : p.baseToken.symbol, quoteUsd,
    block: typeof blockHex === 'string' ? Number(blockHex) : null,
    candles: c.candles.map((x) => ({ t: x.t, o: x.o * k, h: x.h * k, l: x.l * k, c: x.c * k, v: x.v * k })),
    trades: trades.map((t, i) => ({
      ts: t.ts, tx: t.tx, wallet: String((txs[i] as { from?: string } | null)?.from ?? '').toLowerCase(), kind: t.side,
      usd: t.quote * k, amount: t.base, quoteAmount: t.quote, price: t.price * k,
    })),
  };
}

function refresh(): Promise<Demo> {
  g.__demoJob ??= read()
    .then((v) => { g.__demo = { at: Date.now(), v }; return v; })
    .finally(() => { g.__demoJob = undefined; });
  return g.__demoJob;
}

/** Stale-while-revalidate: visitors always get the last copy at once; a refresh runs behind it every 20 s. */
export async function GET() {
  const hit = g.__demo;
  if (hit) {
    if (Date.now() - hit.at > TTL) refresh().catch(() => {});
    return NextResponse.json({ data: hit.v });
  }
  try {
    return NextResponse.json({ data: await refresh() });
  } catch {
    return NextResponse.json({ error: { code: 'DEMO_UNAVAILABLE', message: 'Live demo data is not reachable right now' } }, { status: 503 });
  }
}
