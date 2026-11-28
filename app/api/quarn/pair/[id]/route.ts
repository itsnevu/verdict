import { NextResponse } from 'next/server';
import { fail, sameOrigin } from '@/lib/server/quarn';
import { mintPhoneSession, pairs, signedInHere } from '@/lib/server/paired';

export const dynamic = 'force-dynamic';

const ID = /^[0-9a-f]{24}$/;

/** Computer: where the pairing it started stands (pending → claimed by a phone → approved → done). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!ID.test(id)) return fail(400, 'BAD_ID', 'not a pairing id');
  const me = await signedInHere();
  if (!me) return fail(401, 'SIGNED_OUT', 'sign in again');
  const s = pairs().status(id, me.sid);
  if (!s) return fail(404, 'NOT_FOUND', 'no such pairing on this computer');
  return NextResponse.json({ data: s }, { headers: { 'cache-control': 'no-store' } });
}

const WHY: Record<string, [number, string]> = {
  NOT_FOUND: [404, 'No such pairing on this computer.'],
  EXPIRED: [410, 'This request expired. Show a new code.'],
  NOT_WAITING: [409, 'No phone is waiting for approval.'],
  SESSION_LIMIT: [409, 'This wallet has 10 signed-in devices. Sign one out first.'],
  SIGNED_OUT: [401, 'Your session on this computer ended. Sign in again.'],
  NOT_SUPPORTED: [503, 'Phone sign-in is not available on the API yet.'],
  API_UNAVAILABLE: [503, 'The Quarn API is not reachable right now. Try again in a minute.'],
};

/** Computer: { action: 'approve' } signs the waiting phone in with its own new session; { action: 'deny' } refuses it. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return fail(403, 'BAD_ORIGIN', 'request did not come from this site');
  const { id } = await ctx.params;
  if (!ID.test(id)) return fail(400, 'BAD_ID', 'not a pairing id');
  const me = await signedInHere();
  if (!me) return fail(401, 'SIGNED_OUT', 'sign in again');
  const { action } = (await req.json().catch(() => ({}))) as { action?: string };
  if (action === 'deny') { pairs().deny(id, me.sid); return new NextResponse(null, { status: 204 }); }
  if (action !== 'approve') return fail(400, 'BAD_ACTION', "send { action: 'approve' } or { action: 'deny' }");
  const r = await pairs().approve(id, me.sid, () => mintPhoneSession(me.token));
  if (r.ok) return new NextResponse(null, { status: 204 });
  const [status, message] = WHY[r.error] ?? WHY.API_UNAVAILABLE!;
  return fail(status, r.error, message);
}
