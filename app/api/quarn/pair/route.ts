import { NextResponse } from 'next/server';
import { fail, sameOrigin } from '@/lib/server/quarn';
import { pairs, signedInHere } from '@/lib/server/paired';
import { qrPath } from '@/lib/server/qr';

export const dynamic = 'force-dynamic';

/**
 * Computer, signed in: a QR code that signs a phone in. The code rides in the URL fragment (#…), which browsers never
 * send to a server, so it stays out of access logs; the phone's page reads it and posts it.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, 'BAD_ORIGIN', 'request did not come from this site');
  const me = await signedInHere();
  if (!me) return fail(401, 'SIGNED_OUT', 'sign in again');
  const p = pairs().start(me.wallet, me.sid);
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? 'app.quarn.xyz';
  const proto = req.headers.get('x-forwarded-proto') ?? (host.startsWith('localhost') || host.includes('.localhost') ? 'http' : 'https');
  const url = `${proto}://${host}/pair#${p.code}`;
  return NextResponse.json({ data: { id: p.id, url, qr: qrPath(url), expiresIn: p.expiresAt - Date.now() } }, { headers: { 'cache-control': 'no-store' } });
}
