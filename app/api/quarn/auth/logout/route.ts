import { NextResponse } from 'next/server';
import { SESSION_COOKIE, api, fail, sameOrigin } from '@/lib/server/quarn';

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, 'BAD_ORIGIN', 'request did not come from this site');
  try { await api('/v1/auth/logout', { method: 'POST' }); } catch { /* the cookie is cleared either way */ }
  const res = new NextResponse(null, { status: 204 });
  res.cookies.set(SESSION_COOKIE, '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0 });
  return res;
}
