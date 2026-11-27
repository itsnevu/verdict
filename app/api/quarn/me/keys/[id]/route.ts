import { api, fail, relay, sameOrigin, unreachable } from '@/lib/server/quarn';

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return fail(403, 'BAD_ORIGIN', 'request did not come from this site');
  const { id } = await params;
  if (!/^[0-9a-f]{12}$/.test(id)) return fail(400, 'BAD_ID', 'not a key id');
  try { return await relay(await api(`/v1/me/keys/${id}`, { method: 'DELETE' })); } catch { return unreachable(); }
}
