import { gtGet } from './gt'
import { fromDb, merge, TFS, type Candle } from './candles'
import { slugsOf } from './chains'

export type Result = { candles: Candle[]; source: string; degraded: boolean; skipped: string[] }

type Adapter = {
  name: string
  budget: number
  on: () => boolean
  fetch: (slug: string, pool: string, tf: string, limit: number) => Promise<Candle[]>
}

const g = globalThis as any
if (!g.__router) g.__router = { spent: new Map<string, number[]>(), down: new Map<string, number>() }
const s = g.__router as { spent: Map<string, number[]>; down: Map<string, number> }

function allow(name: string, budget: number) {
  const now = Date.now()
  if ((s.down.get(name) ?? 0) > now) return false
  const hits = (s.spent.get(name) ?? []).filter((t) => now - t < 60_000)
  if (hits.length >= budget) { s.spent.set(name, hits); return false }
  hits.push(now)
  s.spent.set(name, hits)
  return true
}

// short cooldown: GeckoTerminal's free limit is shared by every dashboard call, a 429 clears within seconds
function trip(name: string, ms = 20_000) { s.down.set(name, Date.now() + ms) }

const num = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : NaN
}

function norm(rows: any[]): Candle[] {
  return rows.map((r) => Array.isArray(r)
    ? { t: num(r[0]), o: num(r[1]), h: num(r[2]), l: num(r[3]), c: num(r[4]), v: num(r[5]) || 0 }
    : { t: num(r.t ?? r.time ?? r.timestamp), o: num(r.o ?? r.open), h: num(r.h ?? r.high), l: num(r.l ?? r.low), c: num(r.c ?? r.close), v: num(r.v ?? r.volume) || 0 }
  ).filter((c) => Number.isFinite(c.t) && Number.isFinite(c.c))
}

const GT_TF: Record<string, string> = {
  '1m': 'minute?aggregate=1',
  '5m': 'minute?aggregate=5',
  '15m': 'minute?aggregate=15',
  '1h': 'hour?aggregate=1',
  '4h': 'hour?aggregate=4',
  D: 'day?aggregate=1',
}

const gt: Adapter = {
  name: 'gt',
  budget: 20,
  on: () => true,
  async fetch(slug, pool, tf, limit) {
    const raw = await gtGet(`/networks/${slug}/pools/${pool}/ohlcv/${GT_TF[tf]}&limit=${limit}&currency=token`)
    return norm(JSON.parse(raw)?.data?.attributes?.ohlcv_list ?? [])
  },
}

const paprica: Adapter = {
  name: 'dexpaprika',
  budget: 10,
  on: () => process.env.SRC_DEXPAPRIKA !== '0',
  async fetch(slug, pool, tf, limit) {
    const end = Math.floor(Date.now() / 1000)
    const start = end - (TFS[tf] ?? 60) * limit
    const res = await fetch(`https://api.dexpaprika.com/networks/${slug}/pools/${pool}/ohlcv?start=${start}&end=${end}&interval=${tf}&limit=${limit}`, {
      signal: AbortSignal.timeout(12_000),
    })
    if (!res.ok) throw new Error(`dexpaprika ${res.status}`)
    const body = await res.json()
    return norm(Array.isArray(body) ? body : body?.candles ?? body?.data ?? [])
  },
}

const screener: Adapter = {
  name: 'dexscreener',
  budget: 20,
  on: () => process.env.SRC_DEXSCREENER === '1',
  async fetch(slug, pool, tf, limit) {
    const ver = process.env.DEXSCREENER_PATH ?? 'amm/v2'
    const res = await fetch(`https://io.dexscreener.com/dex/chart/${ver}/${slug}/${pool}?res=${tf}&limit=${limit}&cb=${limit}`, {
      headers: {
        accept: 'application/json, text/plain, */*',
        'accept-language': 'en-US,en;q=0.9',
        referer: `https://dexscreener.com/${slug}/${pool}`,
        'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        origin: 'https://dexscreener.com',
      },
      signal: AbortSignal.timeout(12_000),
    })
    if (!res.ok) throw new Error(`dexscreener ${res.status}`)
    const body = await res.json()
    return norm(body?.candles ?? body?.data?.candles ?? body?.bars ?? [])
  },
}

const goldrush: Adapter = {
  name: 'goldrush',
  budget: 6,
  on: () => Boolean(process.env.GOLDRUSH_KEY && process.env.GOLDRUSH_OHLC_PATH),
  async fetch(slug, pool, tf, limit) {
    const path = (process.env.GOLDRUSH_OHLC_PATH as string)
      .replace('{chain}', slug).replace('{pool}', pool)
      .replace('{tf}', tf).replace('{limit}', String(limit))
    const res = await fetch(`https://api.covalenthq.com/v1${path}`, {
      headers: { Authorization: `Bearer ${process.env.GOLDRUSH_KEY}` },
      signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) throw new Error(`goldrush ${res.status}`)
    const body = await res.json()
    return norm(body?.data?.items ?? body?.data ?? [])
  },
}

const chain: Adapter[] = [gt, paprica, screener, goldrush]
const MAX_TRIES = 2

export async function getCandles(chainKey: string, pool: string, tf: string, limit: number): Promise<Result> {
  const slugs = slugsOf(chainKey)
  if (!slugs) return { candles: [], source: 'none', degraded: true, skipped: ['chain tidak dikenal'] }

  const own = fromDb(chainKey, pool, tf, limit)
  const target = Math.ceil(limit * 0.9)
  if (own.length >= target) return { candles: own, source: 'own', degraded: false, skipped: [] }

  let out = own
  const used: string[] = []
  const skipped: string[] = []
  let tries = 0

  for (const a of chain) {
    const slug = (slugs as Record<string, string | undefined>)[a.name]
    if (!slug) { skipped.push(`${a.name}: chain tidak didukung`); continue }
    if (!a.on()) { skipped.push(`${a.name}: env mati`); continue }
    if (out.length >= target || tries >= MAX_TRIES) break
    if (!allow(a.name, a.budget)) { skipped.push(`${a.name}: budget/cooldown`); continue }

    tries++
    try {
      out = merge(out, await a.fetch(slug, pool, tf, limit))
      used.push(a.name)
    } catch (e) {
      trip(a.name)
      skipped.push(`${a.name}: ${String((e as Error).message).slice(0, 60)}`)
    }
  }

  return { candles: out, source: used.length ? used.join('+') : 'own', degraded: out.length < target, skipped }
}

export function routerState() {
  return {
    down: Object.fromEntries(s.down),
    spentLastMin: Object.fromEntries([...s.spent].map(([k, v]) => [k, v.filter((t) => Date.now() - t < 60_000).length])),
  }
}
