export const runtime = 'nodejs'

import { ethCall } from '@/lib/rpc/proxy'

export async function POST(req: Request) {
  const { to, data } = await req.json()
  try {
    return Response.json({ ok: true, result: await ethCall(to, data, 'user') })
  } catch {
    return Response.json({ ok: false, error: 'rate-limited, try again in a moment' }, { status: 503 })
  }
}
