import { callTool } from './quarn';

/**
 * The dashboard's shared cache of read-only tool results: one answer per (tool, args) serves every viewer for the
 * tool's TTL, identical calls in flight share one upstream call, and past the TTL a result is still served at once
 * (up to 15 min old) while one call refreshes it, so reopening the dashboard never waits on the chain again.
 * Approvals are never served stale: right after a revoke the list must be current.
 * The background warmer fills the same cache (lib/warm.ts), so the default watchlist's scores are there before anyone asks.
 */
export const TTL: Record<string, number> = { quarn_holder_map: 180_000, quarn_token_tax: 600_000, quarn_scan_token: 30_000, quarn_explain_score: 30_000, quarn_read_contract: 300_000,
  quarn_wallet_approvals: 60_000, quarn_wash_check: 120_000, quarn_lp_status: 120_000, quarn_deployer_history: 600_000, quarn_label_address: 600_000, quarn_wallet_score: 120_000, quarn_wallet_holdings: 60_000,
  quarn_preflight: 60_000, quarn_bundle_check: 300_000, quarn_exit_plan: 30_000, quarn_whats_changed: 60_000 };
const STALE_MAX = 15 * 60_000;
const NEVER_STALE = new Set(['quarn_wallet_approvals']);

type Hit = { at: number; status: number; body: string };
const g = globalThis as unknown as { __dashc?: Map<string, Hit>; __dashj?: Map<string, Promise<{ status: number; body: string }>> };
const cache: Map<string, Hit> = (g.__dashc ??= new Map());
const inflight: Map<string, Promise<{ status: number; body: string }>> = (g.__dashj ??= new Map());

const keyOf = (name: string, args: Record<string, unknown>) => `${name}:${JSON.stringify(args, Object.keys(args).sort()).toLowerCase()}`;

/** One upstream call per key at a time; it is charged to `session`'s quota (the user who asked), or to the site when none. */
function refresh(name: string, args: Record<string, unknown>, key: string, session?: string | null) {
  let job = inflight.get(key);
  if (!job) {
    job = (async () => { const r = await callTool(name, args, session); return { status: r.status, body: await r.text() }; })();
    inflight.set(key, job);
    job.then((x) => { if (x.status === 200) cache.set(key, { at: Date.now(), ...x }); if (cache.size > 2000) cache.delete(cache.keys().next().value!); }, () => {}).finally(() => inflight.delete(key));
  }
  return job;
}

/** A cached tool answer: `hit` (fresh), `stale` (served while refreshing) or `miss` (waited for the upstream). */
export async function cachedTool(name: string, args: Record<string, unknown>, session?: string | null): Promise<{ status: number; body: string; cache: 'hit' | 'stale' | 'miss' }> {
  const ttl = TTL[name]!;
  const key = keyOf(name, args);
  const hit = cache.get(key);
  const age = hit ? Date.now() - hit.at : Infinity;
  if (hit && age < ttl) return { ...hit, cache: 'hit' };
  const job = refresh(name, args, key, session);
  if (hit && age < STALE_MAX && !NEVER_STALE.has(name)) return { ...hit, cache: 'stale' };
  return { ...(await job), cache: 'miss' };
}

/** Refresh a tool answer in the background unless it is still fresh (for the warmer); never throws. */
export async function warmTool(name: string, args: Record<string, unknown>, session?: string | null): Promise<void> {
  const key = keyOf(name, args);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < (TTL[name] ?? 0)) return;
  await refresh(name, args, key, session).catch(() => undefined);
}
