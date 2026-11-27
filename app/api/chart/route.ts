export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

import { getCandles } from '@/lib/chartrouter'
import { TFS } from '@/lib/candles'
import { limit as rateLimit } from '@/lib/server/ratelimit'

export async function GET(req: Request) {
  const blocked = await rateLimit('read'); if (blocked) return blocked
  const url = new URL(req.url)
  const chainKey = url.searchParams.get('chain') ?? 'elysium'
  const pool = url.searchParams.get('pool')
  const tf = url.searchParams.get('tf') ?? '1m'
  const limit = Math.min(1000, Number(url.searchParams.get('limit') ?? 300))

  if (!pool) return Response.json({ ok: false, error: 'pool is required' }, { status: 400 })
  if (!TFS[tf]) return Response.json({ ok: false, error: 'unknown timeframe' }, { status: 400 })

  const r = await getCandles(chainKey, pool, tf, limit)
  return Response.json({ ok: true, ...r, chain: chainKey, tf }, { headers: { 'cache-control': 'no-store' } })
}
