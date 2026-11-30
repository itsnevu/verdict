import { cookies, headers as nextHeaders } from 'next/headers';
import { clientIp } from './ratelimit';
import { NextResponse } from 'next/server';

/** Server-side helpers for the dashboard. The session token lives only in an httpOnly cookie. */
export const API = process.env.QUARN_API_URL ?? 'http://127.0.0.1:8080';
export const SESSION_COOKIE = 'quarn_session';
const AGENT = 'quarn-dashboard';

export async function sessionToken() {
  return (await cookies()).get(SESSION_COOKIE)?.value;
}

/** State-changing requests must come from this site (the cookie is SameSite=Lax; this closes the rest). */
export function sameOrigin(req: Request) {
  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  if (!origin || !host) return false;
  try { return new URL(origin).host === host; } catch { return false; }
}

export const fail = (status: number, code: string, message: string) => NextResponse.json({ error: { code, message } }, { status });
export const unreachable = () => fail(503, 'API_UNAVAILABLE', 'the Quarn API is not reachable right now');

/** Call the Quarn API with the signed-in session, if any. */
export async function api(path: string, init: RequestInit = {}, withSession = true) {
  const headers = new Headers(init.headers);
  headers.set('x-agent-id', AGENT);
  if (init.body) headers.set('content-type', 'application/json');
  if (withSession) { const t = await sessionToken(); if (t) headers.set('x-quarn-session', t); }
  // without a session the API buckets by IP: pass the visitor's, or every anonymous visitor shares this server's
  if (!headers.has('x-quarn-session') && !headers.has('x-forwarded-for')) {
    const ip = clientIp(new Request('http://local', { headers: await nextHeaders() }));
    if (ip) headers.set('x-forwarded-for', ip);
  }
  return fetch(`${API}${path}`, { ...init, headers, cache: 'no-store', signal: AbortSignal.timeout(55_000) });
}

/** Forward an API response as-is (status and JSON body). */
export async function relay(r: Response) {
  if (r.status === 204) return new NextResponse(null, { status: 204 });
  const body = await r.json().catch(() => ({}));
  return NextResponse.json(body, { status: r.status, headers: { 'cache-control': 'no-store' } });
}

/**
 * One MCP tools/call on behalf of the dashboard. `session` is the signed-in user's API session token: the API then
 * charges the call to that user's own daily quota (`user:<wallet>`) instead of the site server's address, which every
 * visitor would otherwise share. Background work (the warmer) passes none.
 */
export async function callTool(name: string, args: Record<string, unknown>, session?: string | null) {
  let r: Response;
  try {
    r = await api('/mcp', { method: 'POST', headers: session ? { 'x-quarn-session': session } : {}, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }, false);
  } catch (e) {
    // a timeout is not an outage: say which one it was
    if ((e as Error).name === 'TimeoutError') return fail(504, 'TIMEOUT', 'the Quarn API took longer than 55 s to answer');
    throw e;
  }
  const raw = await r.text();
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return fail(502, 'API_BAD_ANSWER', `the Quarn API answered ${r.status} without a result`); }
  const j = parsed as { result?: { structuredContent?: unknown; content?: { text?: string }[] }; error?: { message: string } };
  if (j.error) return fail(502, 'TOOL_FAILED', j.error.message);
  const busy = (m?: string) => (m && /429|rate|unexpected failure/i.test(m) ? fail(503, 'RPC_BUSY', 'The Elysium RPC is rate-limiting right now. Try again in a minute.') : null);
  const sc = j.result?.structuredContent as { error?: { code: string; message: string } } | undefined;
  if (sc?.error) return busy(sc.error.message) ?? fail(400, sc.error.code, sc.error.message);
  if (!sc) {
    // errors come back as text content
    try { const parsed = JSON.parse(j.result?.content?.[0]?.text ?? '{}'); if (parsed.error) return fail(400, parsed.error.code, parsed.error.message); } catch { /* not JSON */ }
    return fail(502, 'TOOL_FAILED', 'no result');
  }
  return NextResponse.json(sc, { headers: { 'cache-control': 'no-store' } });
}
