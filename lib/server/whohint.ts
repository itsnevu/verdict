import type { NextResponse } from 'next/server';

/**
 * A readable hint on every quarn.xyz subdomain that this browser is signed in, so the marketing header can show the
 * wallet instead of "Log in". It holds only the public wallet address, never a token; the dashboard still checks the
 * real (httpOnly, app.* only) session.
 */
export const WHO_COOKIE = 'qrn_who';
const domainOf = (req: Request) => {
  const host = (req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? '').split(':')[0].toLowerCase();
  return host === 'quarn.xyz' || host.endsWith('.quarn.xyz') ? '.quarn.xyz' : undefined;
};
export function setWho(res: NextResponse, req: Request, wallet: string, maxAge = 7 * 86_400) {
  res.cookies.set(WHO_COOKIE, wallet.toLowerCase(), { domain: domainOf(req), path: '/', sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge });
}
export function clearWho(res: NextResponse, req: Request) {
  res.cookies.set(WHO_COOKIE, '', { domain: domainOf(req), path: '/', maxAge: 0 });
}
