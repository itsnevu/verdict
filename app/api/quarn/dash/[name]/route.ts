import { callTool, fail, sameOrigin, sessionToken, unreachable } from '@/lib/server/quarn';
import { limit } from '@/lib/server/ratelimit';

/**
 * Tools the signed-in dashboard may call. All are read-only or prepare-only: nothing here signs,
 * watches or attests. Signing happens in the user's own wallet.
 */
const ALLOWED = new Set(['quarn_scan_token', 'quarn_explain_score', 'quarn_wallet_approvals', 'quarn_wallet_holdings', 'quarn_prepare_revoke', 'quarn_check_policy', 'quarn_read_contract', 'quarn_holder_map', 'quarn_token_tax',
  // the landing's "Go deeper" checks, read-only
  'quarn_wash_check', 'quarn_lp_status', 'quarn_deployer_history', 'quarn_label_address', 'quarn_wallet_score',
  // one-click checks: GO / CAUTION / NO, bundlers, exit estimate, what changed
  'quarn_preflight', 'quarn_bundle_check', 'quarn_exit_plan', 'quarn_whats_changed']);

// Read-only results shared across viewers for a short time; identical requests in flight share one call
const TTL: Record<string, number> = { quarn_holder_map: 180_000, quarn_token_tax: 600_000, quarn_scan_token: 30_000, quarn_explain_score: 30_000, quarn_read_contract: 300_000,
  quarn_wallet_approvals: 60_000, quarn_wash_check: 120_000, quarn_lp_status: 120_000, quarn_deployer_history: 600_000, quarn_label_address: 600_000, quarn_wallet_score: 120_000, quarn_wallet_holdings: 60_000,
  quarn_preflight: 60_000, quarn_bundle_check: 300_000, quarn_exit_plan: 30_000, quarn_whats_changed: 60_000 };
const g = globalThis as unknown as { __dashc?: Map<string, { at: number; status: number; body: string }>; __dashj?: Map<string, Promise<{ status: number; body: string }>> };
const cache: Map<string, { at: number; status: number; body: string }> = (g.__dashc ??= new Map());
const inflight: Map<string, Promise<{ status: number; body: string }>> = (g.__dashj ??= new Map());
const reply = (x: { status: number; body: string }, hit: string) => new Response(x.body, { status: x.status, headers: { 'content-type': 'application/json', 'x-quarn-cache': hit } });

export async function POST(req: Request, { params }: { params: Promise<{ name: string }> }) {
  if (!sameOrigin(req)) return fail(403, 'BAD_ORIGIN', 'request did not come from this site');
  if (!(await sessionToken())) return fail(401, 'SIGNED_OUT', 'sign in again');
  const { name } = await params;
  const blocked = await limit(name === 'quarn_holder_map' || name === 'quarn_token_tax' || name === 'quarn_preflight' || name === 'quarn_bundle_check' ? 'heavy' : 'tool'); if (blocked) return blocked;
  if (!ALLOWED.has(name)) return fail(404, 'NOT_ALLOWED', 'this tool runs from your agent, not the dashboard');
  const args = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const ttl = TTL[name];
  if (!ttl) { try { return await callTool(name, args); } catch { return unreachable(); } }
  const key = `${name}:${JSON.stringify(args, Object.keys(args).sort()).toLowerCase()}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return reply(hit, 'hit');
  let job = inflight.get(key);
  if (!job) {
    job = (async () => { const r = await callTool(name, args); return { status: r.status, body: await r.text() }; })();
    inflight.set(key, job);
    job.then((x) => { if (x.status === 200) cache.set(key, { at: Date.now(), ...x }); if (cache.size > 2000) cache.delete(cache.keys().next().value!); }, () => {}).finally(() => inflight.delete(key));
  }
  try { return reply(await job, 'miss'); } catch { return unreachable(); }
}
