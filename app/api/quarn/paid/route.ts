import { NextResponse } from 'next/server';
import { limit } from '@/lib/server/ratelimit';

export const dynamic = 'force-dynamic';

/**
 * Which of up to 20 tokens have an approved paid DexScreener profile ("DEX Paid").
 * Cached 30 s per token and shared by every viewer, so polling stays well under DexScreener's limit.
 */
const g = globalThis as unknown as { __paid?: Map<string, { at: number; paid: boolean; since: number | null }> };
const cache = (g.__paid ??= new Map());

async function check(t: string) {
  const hit = cache.get(t);
  if (hit && Date.now() - hit.at < 30_000) return hit;
  try {
    const r = await fetch(`https://api.dexscreener.com/orders/v1/elysium/${t}`, { headers: { 'user-agent': 'quarn-dashboard' }, signal: AbortSignal.timeout(6000), cache: 'no-store' });
    const j = (await r.json()) as { orders?: { type: string; status: string; paymentTimestamp?: number }[] };
    const o = (j.orders ?? []).find((x) => x.type === 'tokenProfile' && x.status === 'approved');
    const v = { at: Date.now(), paid: Boolean(o), since: o?.paymentTimestamp ?? null };
    cache.set(t, v);
    if (cache.size > 5000) cache.delete(cache.keys().next().value!);
    return v;
  } catch { return hit ?? null; }
}

export async function GET(req: Request) {
  const blocked = await limit('read'); if (blocked) return blocked;
  const list = [...new Set((new URL(req.url).searchParams.get('tokens') ?? '').toLowerCase().split(','))].filter((a) => /^0x[0-9a-f]{40}$/.test(a)).slice(0, 20);
  const res = await Promise.all(list.map(async (a) => [a, await check(a)] as const));
  const data: Record<string, { paid: boolean; since: number | null }> = {};
  for (const [a, v] of res) if (v) data[a] = { paid: v.paid, since: v.since };
  return NextResponse.json({ data }, { headers: { 'cache-control': 'no-store' } });
}
