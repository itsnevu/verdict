import { API } from '@/lib/server/quarn';

/**
 * Public MCP endpoint: https://quarn.xyz/mcp → the Quarn API's POST /mcp (QUARN_API_URL).
 * The agent server is stateless Streamable HTTP (JSON responses, no SSE), so this is a plain request/response relay.
 * Forwarded: the body, Authorization (the user's qrn_ key), MCP headers, and the client IP for rate limits
 * (the API must run with TRUST_PROXY_HOPS ≥ 1 to use it).
 */
export const dynamic = 'force-dynamic';

const FORWARD = ['authorization', 'content-type', 'accept', 'mcp-protocol-version', 'mcp-session-id', 'x-agent-id'] as const;
const MAX_BODY = 256 * 1024; // same limit as the API

/** client IP as seen by our own proxy (Caddy appends it last); the first X-Forwarded-For entry is client-controlled */
function clientIp(req: Request): string | null {
  const xff = req.headers.get('x-forwarded-for');
  if (xff) { const hops = xff.split(',').map((x) => x.trim()).filter(Boolean); if (hops.length) return hops[hops.length - 1]!; }
  return req.headers.get('x-real-ip')?.trim() || null;
}

const rpcError = (status: number, message: string) =>
  Response.json({ jsonrpc: '2.0', id: null, error: { code: -32000, message } }, { status, headers: { 'cache-control': 'no-store' } });

export async function POST(req: Request) {
  const body = await req.arrayBuffer();
  if (body.byteLength > MAX_BODY) return rpcError(413, 'request body too large');

  const headers = new Headers();
  for (const h of FORWARD) {
    const v = req.headers.get(h);
    if (v) headers.set(h, v);
  }
  if (!headers.has('content-type')) headers.set('content-type', 'application/json');
  const ip = clientIp(req);
  if (ip) headers.set('x-forwarded-for', ip);

  let upstream: Response;
  try {
    upstream = await fetch(`${API}/mcp`, { method: 'POST', headers, body, cache: 'no-store', signal: AbortSignal.timeout(55_000) });
  } catch {
    return rpcError(503, 'the Quarn API is not reachable right now');
  }

  const out = new Headers({ 'cache-control': 'no-store' });
  for (const h of ['content-type', 'mcp-session-id', 'retry-after', 'x-ratelimit-remaining']) {
    const v = upstream.headers.get(h);
    if (v) out.set(h, v);
  }
  return new Response(upstream.status === 202 || upstream.status === 204 ? null : upstream.body, { status: upstream.status, headers: out });
}

/** stateless server: no GET stream, no session delete (same answer as the API) */
const noStream = () =>
  Response.json(
    { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'This server is stateless; use POST /mcp' } },
    { status: 405, headers: { allow: 'POST', 'cache-control': 'no-store' } },
  );
export const GET = noStream;
export const DELETE = noStream;
