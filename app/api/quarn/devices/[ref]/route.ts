import { NextResponse } from 'next/server';
import { fail, sameOrigin } from '@/lib/server/quarn';
import { revokePhoneSession, signedInHere } from '@/lib/server/paired';
import { dropDevice } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

/** Sign a paired phone out: its API session is revoked first, then its site session is dropped. */
export async function DELETE(req: Request, ctx: { params: Promise<{ ref: string }> }) {
  if (!sameOrigin(req)) return fail(403, 'BAD_ORIGIN', 'request did not come from this site');
  const { ref } = await ctx.params;
  if (!/^[0-9a-f]{20}$/.test(ref)) return fail(400, 'BAD_REF', 'not a device');
  const me = await signedInHere();
  if (!me) return fail(401, 'SIGNED_OUT', 'sign in again');
  let gone = false;
  try { gone = await revokePhoneSession(me.token, ref); } catch { /* reported below */ }
  if (!gone) return fail(503, 'API_UNAVAILABLE', 'The Quarn API is not reachable right now. Try again in a minute.');
  dropDevice(me.wallet, ref);
  return new NextResponse(null, { status: 204 });
}
