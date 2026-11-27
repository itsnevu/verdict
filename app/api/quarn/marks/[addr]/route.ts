import { NextResponse } from 'next/server';
import { fail } from '@/lib/server/quarn';
import { limit } from '@/lib/server/ratelimit';
import { marksFor } from '@/lib/marks';

export const dynamic = 'force-dynamic';

/** Chart markers for a token: dev buys and sells, DEX Paid time, and (when configured) X posts with the CA. */
export async function GET(_req: Request, { params }: { params: Promise<{ addr: string }> }) {
  const blocked = await limit('chain'); if (blocked) return blocked;
  const { addr } = await params;
  if (!/^0x[0-9a-f]{40}$/i.test(addr)) return fail(400, 'INVALID_ADDRESS', 'token must be a 0x address');
  try {
    return NextResponse.json({ data: await marksFor(addr) }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return fail(503, 'MARKS_UNAVAILABLE', String((e as Error).message).slice(0, 120));
  }
}
