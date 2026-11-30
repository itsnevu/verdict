import { NextResponse } from 'next/server';

import { clientIp, limit } from '@/lib/server/ratelimit';
import { sessionToken } from '@/lib/server/quarn';

const API = process.env.QUARN_API_URL ?? 'http://127.0.0.1:8080';


/** Who is checking: the signed-in wallet's session, else the visitor's IP, so each person counts once in the owner's ranking and gets their own quota. */
async function who(req: Request): Promise<Record<string, string>> {
  const h: Record<string, string> = { 'x-agent-id': 'landing-try-live' };
  const s = await sessionToken(); if (s) h['x-quarn-session'] = s;
  const ip = clientIp(req); if (ip) h['x-forwarded-for'] = ip;
  return h;
}

/** Proxy to the Quarn API so the browser never needs CORS or an API key. Read-only. */
export async function GET(req: Request, { params }: { params: Promise<{ addr: string }> }) {
  const blocked = await limit('tool'); if (blocked) return blocked;
  const { addr } = await params;
  if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) {
    return NextResponse.json({ error: { code: 'INVALID_ADDRESS', message: 'paste a 0x + 40 hex token address', retryable: false } }, { status: 400 });
  }
  try {
    const r = await fetch(`${API}/v1/scan/${addr.toLowerCase()}`, { headers: await who(req), signal: AbortSignal.timeout(55_000), cache: 'no-store' });
    const body = await r.json();
    return NextResponse.json(body, { status: r.status, headers: { 'cache-control': 'public, max-age=45' } });
  } catch {
    return NextResponse.json({ error: { code: 'API_UNAVAILABLE', message: 'the Quarn API is not reachable right now', retryable: true } }, { status: 503 });
  }
}
