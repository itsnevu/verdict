import { api, fail, relay, unreachable } from '@/lib/server/quarn';

/** Stored score timeline of one token. */
export async function GET(req: Request, { params }: { params: Promise<{ addr: string }> }) {
  const { addr } = await params;
  if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) return fail(400, 'INVALID_ADDRESS', 'paste a 0x + 40 hex address');
  const hours = Math.min(720, Math.max(1, Number(new URL(req.url).searchParams.get('hours') ?? 24) || 24));
  try { return await relay(await api(`/v1/tokens/${addr.toLowerCase()}/history?hours=${hours}`, {}, false)); } catch { return unreachable(); }
}
