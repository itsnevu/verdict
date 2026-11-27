const RATE = 25

const g = globalThis as any
if (!g.__gt) g.__gt = { tokens: RATE, cache: new Map<string, { at: number; body: string; refreshing: boolean }>() }
const s = g.__gt as { tokens: number; cache: Map<string, { at: number; body: string; refreshing: boolean }> }

if (!g.__gtTimer) {
  g.__gtTimer = setInterval(() => { s.tokens = Math.min(RATE, s.tokens + RATE / 60) }, 1000)
  g.__gtTimer.unref?.()
}

const TTL = 55_000
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function gate() {
  while (s.tokens < 1) await sleep(120)
  s.tokens--
}

async function refresh(path: string) {
  await gate()
  const res = await fetch(`https://api.geckoterminal.com/api/v2${path}`, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  })
  if (res.status === 429) {
    s.tokens = 0
    await sleep(3000)
  }
  if (!res.ok) throw new Error(`gt ${res.status}`)
  const body = await res.text()
  s.cache.set(path, { at: Date.now(), body, refreshing: false })
  return body
}

export async function gtGet(path: string): Promise<string> {
  const c = s.cache.get(path)
  if (c && Date.now() - c.at < TTL) return c.body
  if (c) {
    if (!c.refreshing) {
      c.refreshing = true
      void refresh(path).catch(() => {})
    }
    return c.body
  }
  return refresh(path)
}
