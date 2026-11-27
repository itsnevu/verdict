import { NextResponse } from 'next/server';
import { limit } from '@/lib/server/ratelimit';

export const dynamic = 'force-dynamic';

/**
 * 24 h trading stats for launch rows, up to 30 tokens per call: buys, sells, volume, price change, from the token's
 * deepest Elysium pair on DexScreener (one request for 30 tokens). Cached 30 s per token and shared by every viewer.
 */
type Stat = { buys: number; sells: number; volume: number | null; change24h: number | null; liquidity: number | null };
type Pair = { chainId: string; baseToken: { address: string }; liquidity?: { usd?: number }; volume?: { h24?: number }; priceChange?: { h24?: number }; txns?: { h24?: { buys?: number; sells?: number } } };
const g = globalThis as unknown as { __rowstats?: Map<string, { at: number; v: Stat | null }> };
const cache = (g.__rowstats ??= new Map());

export async function GET(req: Request) {
  const blocked = await limit('read'); if (blocked) return blocked;
  const want = [...new Set((new URL(req.url).searchParams.get('tokens') ?? '').toLowerCase().split(','))].filter((a) => /^0x[0-9a-f]{40}$/.test(a)).slice(0, 30);
  const out: Record<string, Stat | null> = {};
  const miss = want.filter((a) => { const h = cache.get(a); if (h && Date.now() - h.at < 30_000) { out[a] = h.v; return false; } return true; });
  if (miss.length) {
    try {
      const r = await fetch(`https://api.dexscreener.com/tokens/v1/elysium/${miss.join(',')}`, { headers: { 'user-agent': 'quarn-dashboard' }, signal: AbortSignal.timeout(6000), cache: 'no-store' });
      const pairs = (await r.json()) as Pair[];
      const best = new Map<string, Pair>();
      for (const p of Array.isArray(pairs) ? pairs : []) {
        const a = p.baseToken.address.toLowerCase();
        if (p.chainId !== 'elysium' || !miss.includes(a)) continue;
        if ((p.liquidity?.usd ?? 0) >= (best.get(a)?.liquidity?.usd ?? -1)) best.set(a, p);
      }
      for (const a of miss) {
        const p = best.get(a);
        const v: Stat | null = p ? { buys: p.txns?.h24?.buys ?? 0, sells: p.txns?.h24?.sells ?? 0, volume: p.volume?.h24 ?? null, change24h: p.priceChange?.h24 ?? null, liquidity: p.liquidity?.usd ?? null } : null;
        cache.set(a, { at: Date.now(), v });
        out[a] = v;
      }
      if (cache.size > 5000) cache.delete(cache.keys().next().value!);
    } catch { for (const a of miss) out[a] = cache.get(a)?.v ?? null; }
  }
  return NextResponse.json({ data: out }, { headers: { 'cache-control': 'no-store' } });
}
