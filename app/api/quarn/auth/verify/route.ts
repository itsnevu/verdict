import { NextResponse } from 'next/server';
import { SESSION_COOKIE, api, fail, sameOrigin, unreachable } from '@/lib/server/quarn';
import { COOKIE_NAME, issue } from '@/lib/server/session';
import { warmTool } from '@/lib/server/toolcache';
import { clientIp } from '@/lib/server/ratelimit';
import { setWho } from '@/lib/server/whohint';

/** Verifies the signed Sign-In with Ethereum message and keeps the session in an httpOnly cookie. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, 'BAD_ORIGIN', 'request did not come from this site');
  let r: Response;
  // the visitor's IP goes along (the API trusts one proxy hop): it caps how many new accounts one network makes a day
  const ip = clientIp(req);
  try { r = await api('/v1/auth/verify', { method: 'POST', body: JSON.stringify(await req.json()), headers: ip ? { 'x-forwarded-for': ip } : {} }, false); } catch { return unreachable(); }
  const body = (await r.json().catch(() => ({}))) as { data?: { token: string; address: string; expiresAt: string; created: boolean }; error?: unknown };
  if (!r.ok || !body.data) return NextResponse.json(body, { status: r.status });
  const res = NextResponse.json({ data: { address: body.data.address, created: body.data.created } });
  res.cookies.set(SESSION_COOKIE, body.data.token, {
    httpOnly: true, sameSite: 'lax', path: '/', secure: process.env.NODE_ENV === 'production', expires: new Date(body.data.expiresAt),
  });
  // persistent session: signed id in an httpOnly cookie, row in SQLite; the middleware checks its signature
  const s = issue(body.data.address);
  res.cookies.set(COOKIE_NAME, s.cookie.slice(COOKIE_NAME.length + 1), {
    httpOnly: true, sameSite: 'lax', path: '/', secure: process.env.NODE_ENV === 'production', maxAge: s.maxAge,
  });
  setWho(res, req, body.data.address, s.maxAge);
  // start reading this wallet's holdings and approvals now: by the time the dashboard has loaded and asks, they are
  // usually in the tool cache (same args as the dashboard's calls, so the keys match). Fire and forget.
  // charged to this user's own quota (their new session), like the dashboard's own calls would be
  const wallet = body.data.address.toLowerCase();
  void warmTool('quarn_wallet_holdings', { wallet }, body.data.token);
  void warmTool('quarn_wallet_approvals', { wallet }, body.data.token);
  return res;
}
