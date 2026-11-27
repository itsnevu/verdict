import { NextResponse } from 'next/server';
import { fail } from '@/lib/server/quarn';
import { limit } from '@/lib/server/ratelimit';
import { chainCandles, IV_SEC } from '@/lib/onchain';

export const dynamic = 'force-dynamic';

/** 1m / 5m / 15m candles for a v4 pool, built from on-chain swaps (no GeckoTerminal). */
export async function GET(req: Request, { params }: { params: Promise<{ pool: string }> }) {
  const blocked = await limit('chain'); if (blocked) return blocked;
  const { pool } = await params;
  const sp = new URL(req.url).searchParams;
  const token = sp.get('token') ?? '', quote = sp.get('quote') ?? '', iv = sp.get('iv') ?? '1m';
  if (!/^0x([0-9a-f]{64}|[0-9a-f]{40})$/i.test(pool)) return fail(400, 'NOT_A_POOL', 'on-chain candles need a v4 pool id or a v3-style pool address');
  if (!/^0x[0-9a-f]{40}$/i.test(token) || !/^0x[0-9a-f]{40}$/i.test(quote)) return fail(400, 'INVALID_ADDRESS', 'token and quote must be 0x addresses');
  if (!IV_SEC[iv]) return fail(400, 'INTERVAL', 'on-chain candles serve 1m, 5m and 15m');
  try {
    const r = await chainCandles(pool, token, quote, iv);
    return NextResponse.json({ data: { ...r, source: 'chain' } }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return fail(503, 'RPC_BUSY', String((e as Error).message).slice(0, 120));
  }
}
