export const runtime = 'nodejs'

import { ethCall } from '@/lib/rpc/proxy'
import { limit } from '@/lib/server/ratelimit'

/** Public eth_call relay: rate limited per visitor and only well-formed calls, so nobody can drain the RPC quota the charts share. */
export async function POST(req: Request) {
  const blocked = await limit('chain'); if (blocked) return blocked
  const { to, data } = (await req.json().catch(() => ({}))) as { to?: unknown; data?: unknown }
  if (typeof to !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(to) || typeof data !== 'string' || !/^0x([0-9a-fA-F]{2}){4,4096}$/.test(data)) {
    return Response.json({ ok: false, error: 'to must be a 0x address and data 0x hex calldata' }, { status: 400 })
  }
  try {
    return Response.json({ ok: true, result: await ethCall(to, data, 'user') })
  } catch {
    return Response.json({ ok: false, error: 'rate-limited, try again in a moment' }, { status: 503 })
  }
}
