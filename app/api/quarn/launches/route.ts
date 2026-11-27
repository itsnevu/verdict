import { NextResponse } from 'next/server';
import { fail } from '@/lib/server/quarn';
import { launchFeed } from '@/lib/launchfeed';

export const dynamic = 'force-dynamic';

/** The launch feed (lib/launchfeed.ts): served from a warm cache, refreshed in the background. */
export async function GET() {
  try {
    return NextResponse.json({ data: await launchFeed() }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return fail(503, 'LAUNCHES_UNAVAILABLE', 'Launch data is not reachable right now');
  }
}
