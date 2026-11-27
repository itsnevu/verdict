import { callTool, fail, sameOrigin, sessionToken, unreachable } from '@/lib/server/quarn';
import { limit } from '@/lib/server/ratelimit';
import { TTL, cachedTool } from '@/lib/server/toolcache';

/**
 * Tools the signed-in dashboard may call. All are read-only or prepare-only: nothing here signs,
 * watches or attests. Signing happens in the user's own wallet.
 */
const ALLOWED = new Set(['quarn_scan_token', 'quarn_explain_score', 'quarn_wallet_approvals', 'quarn_wallet_holdings', 'quarn_prepare_revoke', 'quarn_check_policy', 'quarn_read_contract', 'quarn_holder_map', 'quarn_token_tax',
  // the landing's "Go deeper" checks, read-only
  'quarn_wash_check', 'quarn_lp_status', 'quarn_deployer_history', 'quarn_label_address', 'quarn_wallet_score',
  // one-click checks: GO / CAUTION / NO, bundlers, exit estimate, what changed
  'quarn_preflight', 'quarn_bundle_check', 'quarn_exit_plan', 'quarn_whats_changed',
  // the signed-in user's own daily quota (costs nothing), shown in the sidebar
  'quarn_budget']);

const reply = (x: { status: number; body: string }, hit: string) => new Response(x.body, { status: x.status, headers: { 'content-type': 'application/json', 'x-quarn-cache': hit } });

export async function POST(req: Request, { params }: { params: Promise<{ name: string }> }) {
  if (!sameOrigin(req)) return fail(403, 'BAD_ORIGIN', 'request did not come from this site');
  const session = await sessionToken();
  if (!session) return fail(401, 'SIGNED_OUT', 'sign in again');
  const { name } = await params;
  const blocked = await limit(name === 'quarn_holder_map' || name === 'quarn_token_tax' || name === 'quarn_preflight' || name === 'quarn_bundle_check' ? 'heavy' : 'tool'); if (blocked) return blocked;
  if (!ALLOWED.has(name)) return fail(404, 'NOT_ALLOWED', 'this tool runs from your agent, not the dashboard');
  const args = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  // every call carries the user's session, so the API charges it to that user's own daily quota
  // tools without a TTL (prepare_revoke, check_policy, budget) are per request and never cached
  if (!TTL[name]) { try { return await callTool(name, args, session); } catch { return unreachable(); } }
  try { const r = await cachedTool(name, args, session); return reply(r, r.cache); } catch { return unreachable(); }
}
