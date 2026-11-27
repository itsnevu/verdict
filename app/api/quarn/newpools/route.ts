import { NextResponse } from 'next/server';
import { fail } from '@/lib/server/quarn';
import { newPools } from '@/lib/newpools';

/** Newest pools on Elysium for the "Pairs" tab (lib/newpools.ts): served from a warm cache, refreshed in the background. */
export async function GET() {
  try {
    return NextResponse.json({ data: await newPools() }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return fail(503, 'MARKET_UNAVAILABLE', 'new pairs are not reachable right now');
  }
}
