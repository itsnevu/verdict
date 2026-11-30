import { NextResponse } from 'next/server';

const API = process.env.QUARN_API_URL ?? 'http://127.0.0.1:8080';

const g = globalThis as unknown as { __strip?: { at: number; data: unknown[] }; __stripJob?: Promise<unknown[]> };

/** Latest ratings for the live strip: one API read per 30 s shared by every visitor, last copy kept when the API is down. */
export async function GET() {
  const c = g.__strip;
  if (!c || Date.now() - c.at > 30_000) {
    g.__stripJob ??= fetch(`${API}/v1/tokens?limit=12`, { headers: { 'x-agent-id': 'landing-strip' }, signal: AbortSignal.timeout(8_000), cache: 'no-store' })
      .then((r) => r.json() as Promise<{ data?: unknown[] }>)
      .then((b) => { const data = Array.isArray(b.data) ? b.data : []; g.__strip = { at: Date.now(), data }; return data; })
      .finally(() => { g.__stripJob = undefined; });
    if (!c) { try { await g.__stripJob; } catch { /* empty list below */ } } else g.__stripJob.catch(() => {});
  }
  return NextResponse.json({ data: g.__strip?.data ?? [] }, { headers: { 'cache-control': 'public, max-age=30' } });
}
