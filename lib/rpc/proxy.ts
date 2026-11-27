import { take } from './bucket'
import { pick, ok, bad, dump } from './upstreams'

type Lane = 'user' | 'bg'
type Entry = { v: unknown; block: number }

const g = globalThis as any
if (!g.__rpc) {
  g.__rpc = {
    callCache: new Map<string, Entry>(),
    inflight: new Map<string, Promise<unknown>>(),
    block: { n: 0, at: 0 },
    blockInflight: null as Promise<number> | null,
    metrics: { total: 0, byUrl: new Map<string, number>(), rate429: 0, cacheHit: 0, cacheMiss: 0, startedAt: Date.now() },
  }
}
const s = g.__rpc as {
  callCache: Map<string, Entry>
  inflight: Map<string, Promise<unknown>>
  block: { n: number; at: number }
  blockInflight: Promise<number> | null
  metrics: { total: number; byUrl: Map<string, number>; rate429: number; cacheHit: number; cacheMiss: number; startedAt: number }
}

const BLOCK_TTL = 2000
const PRUNE_BLOCKS = 128

async function headBlock(): Promise<number> {
  if (Date.now() - s.block.at < BLOCK_TTL) return s.block.n
  if (s.blockInflight) return s.blockInflight
  s.blockInflight = rawCall('eth_blockNumber', [], 'user')
    .then((n) => {
      s.block = { n: Number(n), at: Date.now() }
      return s.block.n
    })
    .finally(() => { s.blockInflight = null })
  return s.blockInflight
}

function prune(currentBlock: number) {
  for (const [k, e] of s.callCache) {
    if (currentBlock - e.block > PRUNE_BLOCKS) s.callCache.delete(k)
  }
}

export async function ethCall(to: string, data: string, lane: Lane = 'user'): Promise<string> {
  const block = await headBlock()
  const key = `${block}:${to.toLowerCase()}:${data}`
  const hit = s.callCache.get(key)
  if (hit) {
    s.metrics.cacheHit++
    return hit.v as string
  }
  s.metrics.cacheMiss++
  const running = s.inflight.get(key)
  if (running) return running as Promise<string>

  const p = rawCall('eth_call', [{ to, data }, '0x' + block.toString(16)], lane)
    .then((v) => {
      s.callCache.set(key, { v, block })
      if (s.callCache.size > 5000) prune(block)
      return v as string
    })
    .finally(() => s.inflight.delete(key))

  s.inflight.set(key, p)
  return p
}

export async function getLogs(params: Record<string, unknown>, lane: Lane = 'bg') {
  return rawCall('eth_getLogs', [params], lane) as Promise<any[]>
}

export async function rawCall(method: string, params: unknown[], lane: Lane): Promise<any> {
  const tried = new Set<string>()
  let lastErr: Error | null = null

  for (let attempt = 0; attempt < 4; attempt++) {
    await take(lane)
    const u = pick(tried)
    if (!u) {
      tried.clear()
      await new Promise((r) => setTimeout(r, 800 + Math.random() * 800))
      continue
    }

    s.metrics.total++
    s.metrics.byUrl.set(u.url, (s.metrics.byUrl.get(u.url) ?? 0) + 1)

    try {
      const res = await fetch(u.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: AbortSignal.timeout(12_000),
      })

      if (res.status === 429) {
        s.metrics.rate429++
        bad(u, true)
        tried.add(u.url)
        const ra = Number(res.headers.get('retry-after'))
        await new Promise((r) => setTimeout(r, Number.isFinite(ra) && ra > 0 ? ra * 1000 : 500))
        continue
      }

      if (!res.ok) {
        bad(u, false)
        tried.add(u.url)
        lastErr = new Error(`HTTP ${res.status}`)
        continue
      }

      const body = await res.json()

      if (body && 'result' in body) {
        ok(u)
        return body.result
      }

      const msg = String(body?.error?.message ?? 'rpc error')
      tried.add(u.url)
      lastErr = new Error(msg)

      if (/rate|limit|too many|capacity/i.test(msg)) {
        s.metrics.rate429++
        bad(u, true)
        continue
      }
      ok(u)
    } catch (e) {
      bad(u, false)
      tried.add(u.url)
      lastErr = e as Error
      await new Promise((r) => setTimeout(r, 300 * (attempt + 1) + Math.random() * 300))
    }
  }

  throw lastErr ?? new Error('rpc exhausted')
}

export function report() {
  const m = s.metrics
  return {
    total: m.total,
    rate429: m.rate429,
    cacheHit: m.cacheHit,
    cacheMiss: m.cacheMiss,
    hitRate: m.cacheHit / Math.max(1, m.cacheHit + m.cacheMiss),
    upstreams: dump(),
    byUrl: Object.fromEntries(m.byUrl),
  }
}
