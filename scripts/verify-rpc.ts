const BASE = process.env.BASE_URL ?? 'http://localhost:3010'
const TABS = 5
const MINUTES = 5
const CHART = process.env.CHART_PATH ?? ''
const H = { cookie: process.env.SESSION_COOKIE ?? '', 'x-internal-token': process.env.INTERNAL_TOKEN ?? '' }

type Metrics = { total: number; rate429: number; cacheHit: number; cacheMiss: number; upstreams: { url: string; verified: boolean }[] }

async function metrics(): Promise<Metrics> {
  return (await (await fetch(`${BASE}/api/internal/rpc-metrics`, { headers: H })).json()) as Metrics
}

async function main() {
  const before = await metrics()
  const verified = before.upstreams.filter((u) => u.verified).map((u) => u.url)
  console.log(`upstream terverifikasi: ${verified.length}`, verified)
  if (!verified.length) {
    console.log('FAILED: no upstream passed the chain id guard; measure again once the guard is fixed')
    process.exit(1)
  }
  if (!CHART) console.log('note: CHART_PATH is empty, only /api/rpc/call was hit')

  const start = Date.now()
  const tab = async () => {
    while (Date.now() - start < MINUTES * 60_000) {
      if (CHART) await fetch(`${BASE}${CHART}`, { headers: H }).catch(() => {})
      await fetch(`${BASE}/api/rpc/call`, {
        method: 'POST',
        headers: { ...H, 'content-type': 'application/json' },
        body: JSON.stringify({ to: '0x0000000000000000000000000000000000000000', data: '0x' }),
      }).catch(() => {})
      await new Promise((r) => setTimeout(r, 15_000 + Math.random() * 5_000))
    }
  }
  await Promise.all(Array.from({ length: TABS }, tab))

  const after = await metrics()
  const total = after.total - before.total
  const perMin = total / MINUTES
  const r429 = after.rate429 - before.rate429
  const ch = after.cacheHit - before.cacheHit
  const cm = after.cacheMiss - before.cacheMiss
  const hit = ch / Math.max(1, ch + cm)

  console.log(`total RPC: ${total} | per minute: ${perMin.toFixed(1)} | 429: ${r429} | cache hit: ${hit.toFixed(2)}`)

  let fail = false
  if (perMin > 80) { console.log('FAILED: above 80 requests per minute'); fail = true }
  if (r429 > 20) { console.log('FAILED: too many 429s'); fail = true }
  if (hit < 0.5) { console.log('FAILED: cache hit rate below 0.5'); fail = true }
  process.exit(fail ? 1 : 0)
}

main()
