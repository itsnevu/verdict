import { NextResponse } from 'next/server';
import { fail } from '@/lib/server/quarn';
import { limit } from '@/lib/server/ratelimit';
import { leaders, WINDOWS, type Win } from '@/lib/leaders';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Top traders on Elysium over 1h / 6h / 24h / 7d, from Quarn's own swap index. Cached 20 s and shared by every viewer. */
export async function GET(req: Request) {
  const blocked = await limit('read'); if (blocked) return blocked;
  const w = (new URL(req.url).searchParams.get('window') ?? '24h') as Win;
  if (!(w in WINDOWS)) return fail(400, 'WINDOW', 'window is one of 1h, 6h, 24h, 7d');
  try {
    return NextResponse.json({ data: await leaders(w) }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return fail(503, 'LEADERS_UNAVAILABLE', String((e as Error).message).slice(0, 120));
  }
}
