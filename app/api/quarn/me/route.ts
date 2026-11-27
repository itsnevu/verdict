import { api, relay, unreachable } from '@/lib/server/quarn';

export async function GET() {
  try { return await relay(await api('/v1/me')); } catch { return unreachable(); }
}
