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

/** Read-only skills the landing may run. Anything that writes, watches or attests stays agent-only. */
const ALLOWED: Record<string, (a: string) => Record<string, unknown>> = {
  quarn_wash_check: (a) => ({ address: a }),
  quarn_lp_status: (a) => ({ address: a }),
  quarn_deployer_history: (a) => ({ address: a }),
  quarn_label_address: (a) => ({ address: a }),
  quarn_wallet_score: (a) => ({ wallet: a }),
  quarn_wallet_approvals: (a) => ({ wallet: a }),
  quarn_wallet_holdings: (a) => ({ wallet: a }),
};

/** Proxy one MCP tools/call so the browser needs no CORS, key or JSON-RPC. */
export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const blocked = await limit('tool'); if (blocked) return blocked;
  const { name } = await params;
  const addr = new URL(_req.url).searchParams.get('address') ?? '';
  const build = ALLOWED[name];
  if (!build) return NextResponse.json({ error: { code: 'NOT_ALLOWED', message: 'this skill runs from your agent, not the landing' } }, { status: 404 });
  if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) return NextResponse.json({ error: { code: 'INVALID_ADDRESS', message: 'paste a 0x + 40 hex address' } }, { status: 400 });
  try {
    const r = await fetch(`${API}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(await who(_req)) },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: build(addr.toLowerCase()) } }),
      signal: AbortSignal.timeout(55_000),
      cache: 'no-store',
    });
    const j = (await r.json()) as { result?: { structuredContent?: unknown }; error?: { message: string } };
    if (j.error || !j.result?.structuredContent) return NextResponse.json({ error: { code: 'TOOL_FAILED', message: j.error?.message ?? 'no result' } }, { status: 502 });
    return NextResponse.json(j.result.structuredContent, { headers: { 'cache-control': 'public, max-age=60' } });
  } catch {
    return NextResponse.json({ error: { code: 'API_UNAVAILABLE', message: 'the Quarn API is not reachable right now' } }, { status: 503 });
  }
}
