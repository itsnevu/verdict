import { NextResponse } from 'next/server';
import { fail } from '@/lib/server/quarn';
import { signedInHere } from '@/lib/server/paired';
import { devices } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

/** Phones this wallet signed in from a computer (QR), newest first. */
export async function GET() {
  const me = await signedInHere();
  if (!me) return fail(401, 'SIGNED_OUT', 'sign in again');
  return NextResponse.json({ data: devices(me.wallet) }, { headers: { 'cache-control': 'no-store' } });
}
