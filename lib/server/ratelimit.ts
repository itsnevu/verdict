type Bucket = 'read' | 'chain' | 'tool' | 'heavy' | 'pair' | 'pairpoll' | 'img'

// pair: claiming or redeeming a phone sign-in code, per IP; pairpoll: the phone asking whether it was approved (every 2 s)
// img: token logos (cached, cheap) get their own bucket so a feed full of avatars never eats the chain budget
const LIMITS: Record<Bucket, number> = { read: 90, chain: 120, tool: 60, heavy: 20, pair: 10, pairpoll: 60, img: 600 }

const g = globalThis as any
if (!g.__rl) g.__rl = new Map<string, number[]>()
const store = g.__rl as Map<string, number[]>
// drop keys idle for a minute, so a crowd of one-time visitors does not grow this map forever
if (!g.__rlSweep) g.__rlSweep = setInterval(() => { const now = Date.now(); for (const [k, v] of store) if (!v.length || now - v[v.length - 1] > 60_000) store.delete(k) }, 60_000).unref?.()

function keyOf(req: Request, sessionId: string | null) {
  if (sessionId) return `s:${sessionId}`
  if (process.env.TRUST_PROXY === '1') {
    // X-Real-IP and CF-Connecting-IP are client-controlled unless the proxy overwrites them; trust only the
    // X-Forwarded-For hop our own proxy appended
    const xff = req.headers.get('x-forwarded-for')
    if (xff) {
      const hops = xff.split(',').map((s) => s.trim()).filter(Boolean)
      const n = Math.min(Number(process.env.PROXY_HOPS ?? '1') || 1, hops.length)
      return `ip:${hops[hops.length - n]}`
    }
  }
  return 'ip:local'
}

/** The visitor's IP as the proxy reported it (TRUST_PROXY=1), or null when unknown. */
export function clientIp(req: Request): string | null {
  const k = keyOf(req, null)
  return k.startsWith('ip:') && k !== 'ip:local' ? k.slice(3) : null
}

function check(req: Request, bucket: Bucket, sessionId: string | null = null) {
  const cap = LIMITS[bucket]
  const key = `${bucket}|${keyOf(req, sessionId)}`
  const now = Date.now()
  const hits = (store.get(key) ?? []).filter((t) => now - t < 60_000)
  if (hits.length >= cap) {
    const wait = Math.ceil((60_000 - (now - hits[0])) / 1000)
    store.set(key, hits)
    return { ok: false as const, retryAfter: wait }
  }
  hits.push(now)
  store.set(key, hits)
  return { ok: true as const, retryAfter: 0 }
}

// ── compatibility: existing routes call `await limit('read')` and expect a 429 response or null ──
// The new call `limit(req, bucket, sessionId)` returns { ok, retryAfter } exactly as specified.
export function limit(req: Request, bucket: Bucket, sessionId?: string | null): { ok: boolean; retryAfter: number }
export function limit(bucket: Bucket): Promise<Response | null>
export function limit(a: Request | Bucket, b?: Bucket, c: string | null = null): any {
  if (typeof a !== 'string') return check(a, b!, c)
  return (async () => {
    const { cookies, headers } = await import('next/headers')
    const raw = (await cookies()).get('quarn_session')?.value ?? (await cookies()).get('qrn_sess')?.value ?? null
    const req = new Request('http://local/', { headers: await headers() })
    const r = check(req, a, raw ? raw.slice(0, 32) : null)
    if (r.ok) return null
    return Response.json({ error: { code: 'RATE_LIMITED', message: `Too many requests, try again in ${r.retryAfter}s` } }, { status: 429, headers: { 'retry-after': String(r.retryAfter) } })
  })()
}
