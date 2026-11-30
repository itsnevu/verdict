import { NextResponse } from 'next/server';
import { clientIp, limit } from '@/lib/server/ratelimit';

const API = process.env.QUARN_API_URL ?? 'http://127.0.0.1:8080';

/**
 * Public and scriptable on purpose (curl works): the exact recorded inputs behind a stored rating, their keccak256
 * inputsHash, the input manifest and a re-run of the engine. ?at=<ISO> for an older rating.
 */
export async function GET(req: Request, { params }: { params: Promise<{ addr: string }> }) {
  const r = limit(req, 'read');
  if (!r.ok) return NextResponse.json({ error: { code: 'RATE_LIMITED', message: `wait ${r.retryAfter}s` } }, { status: 429, headers: { 'retry-after': String(r.retryAfter) } });
  const { addr } = await params;
  if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) return NextResponse.json({ error: { code: 'INVALID_ADDRESS', message: 'use a 0x + 40 hex token address' } }, { status: 400 });
  const at = new URL(req.url).searchParams.get('at');
  const ip = clientIp(req);
  try {
    const res = await fetch(`${API}/v1/ratings/${addr.toLowerCase()}${at ? `?at=${encodeURIComponent(at)}` : ''}`, {
      headers: { 'x-agent-id': 'public-verify', ...(ip ? { 'x-forwarded-for': ip } : {}) }, signal: AbortSignal.timeout(20_000), cache: 'no-store',
    });
    return NextResponse.json(await res.json(), { status: res.status, headers: { 'cache-control': 'public, max-age=30', 'access-control-allow-origin': '*' } });
  } catch {
    return NextResponse.json({ error: { code: 'API_UNAVAILABLE', message: 'the Quarn API is not reachable right now' } }, { status: 503 });
  }
}
