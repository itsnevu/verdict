import { cookies, headers } from 'next/headers';
import { NextResponse } from 'next/server';

/**
 * Sliding-window limits for the heavy dashboard routes (bubble map, bundlers, token facts, logos, charts).
 * Keyed by the signed-in session when there is one, else by the client IP. In memory: per server instance.
 */
const g = globalThis as unknown as { __rl?: Map<string, number[]> };
const hits = (g.__rl ??= new Map());

export const LIMITS = {
  heavy: { max: 20, windowMs: 60_000 },   // quarn_holder_map, bundle scan, token facts
  tool: { max: 60, windowMs: 60_000 },    // other dashboard tools
  read: { max: 240, windowMs: 60_000 },   // market, live, chart, logos
} as const;

async function who() {
  const s = (await cookies()).get('quarn_session')?.value;
  if (s) return `s:${s.slice(0, 24)}`;
  const h = await headers();
  return `ip:${(h.get('x-forwarded-for') ?? '').split(',')[0]?.trim() || h.get('x-real-ip') || 'local'}`;
}

/** Returns a 429 response when the caller is over the limit, else null. */
export async function limit(kind: keyof typeof LIMITS): Promise<NextResponse | null> {
  const { max, windowMs } = LIMITS[kind];
  const key = `${kind}:${await who()}`;
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t: number) => now - t < windowMs);
  if (list.length >= max) {
    const retry = Math.ceil((windowMs - (now - list[0]!)) / 1000);
    return NextResponse.json({ error: { code: 'RATE_LIMITED', message: `Too many requests, try again in ${retry}s` } }, { status: 429, headers: { 'retry-after': String(retry) } });
  }
  list.push(now);
  hits.set(key, list);
  if (hits.size > 20_000) for (const [k, v] of hits) if (now - (v[v.length - 1] ?? 0) > windowMs) hits.delete(k);
  return null;
}
