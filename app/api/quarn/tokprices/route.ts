import { NextResponse } from 'next/server';
import { proxied } from '@/lib/montra';
import { limit } from '@/lib/server/ratelimit';
import { bestPrices, type DsPair, type Price } from '@/lib/tokprices';

export const dynamic = 'force-dynamic';

/**
 * USD price per Elysium token, for valuing a wallet's holdings: DexScreener, 30 tokens per call, the deepest pool per
 * token wins (see bestPrices). Up to 90 tokens per request; a token with no pool simply has no price.
 */
export async function GET(req: Request) {
  const blocked = await limit('read'); if (blocked) return blocked;
  const list = [...new Set((new URL(req.url).searchParams.get('tokens') ?? '').toLowerCase().split(',').filter((t) => /^0x[0-9a-f]{40}$/.test(t)))].slice(0, 90);
  const want = new Set(list);
  const out: Record<string, Price> = {};
  for (let i = 0; i < list.length; i += 30) {
    try {
      const r = await fetch(`https://api.dexscreener.com/tokens/v1/elysium/${list.slice(i, i + 30).join(',')}`, { headers: { 'user-agent': 'quarn-dashboard' }, next: { revalidate: 30 }, signal: AbortSignal.timeout(8000) });
      const pairs = (await r.json()) as DsPair[];
      bestPrices(Array.isArray(pairs) ? pairs : [], want, (u) => proxied(u), out);
    } catch { /* prices are optional: the row still shows its amount */ }
  }
  return NextResponse.json({ data: out }, { headers: { 'cache-control': 'no-store' } });
}
