import { api, fail, relay, sameOrigin, unreachable } from '@/lib/server/quarn';

export async function GET() {
  try { return await relay(await api('/v1/me/keys')); } catch { return unreachable(); }
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, 'BAD_ORIGIN', 'request did not come from this site');
  try { return await relay(await api('/v1/me/keys', { method: 'POST', body: JSON.stringify(await req.json().catch(() => ({}))) })); } catch { return unreachable(); }
}
