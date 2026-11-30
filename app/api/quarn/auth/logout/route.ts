import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { SESSION_COOKIE, api, fail, sameOrigin } from '@/lib/server/quarn';
import { COOKIE_NAME, drop } from '@/lib/server/session';
import { clearWho } from '@/lib/server/whohint';

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, 'BAD_ORIGIN', 'request did not come from this site');
  try { await api('/v1/auth/logout', { method: 'POST' }); } catch { /* the cookie is cleared either way */ }
  drop((await cookies()).get(COOKIE_NAME)?.value);
  const res = new NextResponse(null, { status: 204 });
  res.cookies.set(SESSION_COOKIE, '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0 });
  res.cookies.set(COOKIE_NAME, '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0 });
  clearWho(res, req);
  return res;
}
