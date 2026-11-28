import { NextResponse } from 'next/server';
import { SESSION_COOKIE, fail, sameOrigin } from '@/lib/server/quarn';
import { pairs } from '@/lib/server/paired';
import { deviceLabel } from '@/lib/server/pairing';
import { limit } from '@/lib/server/ratelimit';
import { COOKIE_NAME, issue } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

const busy = (s: number) => fail(429, 'RATE_LIMITED', `Too many tries. Wait ${s}s and scan again.`);

/**
 * The phone's side of signing in from a computer: the one pairing endpoint open without a session.
 *   { op: 'claim',  code }   the code from the scanned QR → { claim } (the code is spent)
 *   { op: 'status', claim }  → { status }: claimed (waiting for the computer), approved, denied, expired
 *   { op: 'redeem', claim }  → signs this phone in with its own new session (once)
 * Claim and redeem are limited per IP (10 a minute), status polls to 60 a minute.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, 'BAD_ORIGIN', 'request did not come from this site');
  const body = (await req.json().catch(() => ({}))) as { op?: string; code?: unknown; claim?: unknown };
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const p = pairs();

  if (body.op === 'status') {
    const rl = limit(req, 'pairpoll'); if (!rl.ok) return busy(rl.retryAfter);
    const status = p.phoneStatus(str(body.claim));
    if (!status) return fail(404, 'NOT_FOUND', 'Scan the code again.');
    return NextResponse.json({ data: { status } }, { headers: { 'cache-control': 'no-store' } });
  }

  const rl = limit(req, 'pair'); if (!rl.ok) return busy(rl.retryAfter);

  if (body.op === 'claim') {
    const c = p.claim(str(body.code), deviceLabel(req.headers.get('user-agent')));
    if (!c) return fail(410, 'CODE_INVALID', 'This code was already used or has expired. Show a new one on your computer.');
    return NextResponse.json({ data: c }, { headers: { 'cache-control': 'no-store' } });
  }

  if (body.op === 'redeem') {
    const t = p.redeem(str(body.claim));
    if (!t) return fail(410, 'NOT_APPROVED', 'This sign-in was not approved or has expired. Scan a new code.');
    const res = NextResponse.json({ data: { address: t.wallet } }, { headers: { 'cache-control': 'no-store' } });
    const secure = process.env.NODE_ENV === 'production';
    // the phone's own API session (minted for it on approval) and its own site session
    res.cookies.set(SESSION_COOKIE, t.token, { httpOnly: true, sameSite: 'lax', path: '/', secure, expires: new Date(t.expiresAt) });
    const s = issue(t.wallet, { device: t.device ?? 'Phone', apiRef: t.ref });
    res.cookies.set(COOKIE_NAME, s.cookie.slice(COOKIE_NAME.length + 1), { httpOnly: true, sameSite: 'lax', path: '/', secure, maxAge: s.maxAge });
    return res;
  }

  return fail(400, 'BAD_OP', "op must be 'claim', 'status' or 'redeem'");
}
