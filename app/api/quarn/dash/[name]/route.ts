import { callTool, fail, sameOrigin, sessionToken, unreachable } from '@/lib/server/quarn';
import { limit } from '@/lib/server/ratelimit';

/**
 * Tools the signed-in dashboard may call. All are read-only or prepare-only: nothing here signs,
 * watches or attests. Signing happens in the user's own wallet.
 */
const ALLOWED = new Set(['quarn_scan_token', 'quarn_explain_score', 'quarn_wallet_approvals', 'quarn_wallet_holdings', 'quarn_prepare_revoke', 'quarn_check_policy', 'quarn_read_contract', 'quarn_holder_map', 'quarn_token_tax']);

export async function POST(req: Request, { params }: { params: Promise<{ name: string }> }) {
  if (!sameOrigin(req)) return fail(403, 'BAD_ORIGIN', 'request did not come from this site');
  if (!(await sessionToken())) return fail(401, 'SIGNED_OUT', 'sign in again');
  const { name } = await params;
  const blocked = await limit(name === 'quarn_holder_map' || name === 'quarn_token_tax' ? 'heavy' : 'tool'); if (blocked) return blocked;
  if (!ALLOWED.has(name)) return fail(404, 'NOT_ALLOWED', 'this tool runs from your agent, not the dashboard');
  const args = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  try { return await callTool(name, args); } catch { return unreachable(); }
}
