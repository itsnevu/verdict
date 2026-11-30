import { api, relay, unreachable } from '@/lib/server/quarn';
import { setWho } from '@/lib/server/whohint';

export async function GET(req: Request) {
  try {
    const res = await relay(await api('/v1/me'));
    const body = (await res.clone().json().catch(() => ({}))) as { data?: { address?: string } };
    if (body.data?.address) setWho(res, req, body.data.address);
    return res;
  } catch { return unreachable(); }
}
