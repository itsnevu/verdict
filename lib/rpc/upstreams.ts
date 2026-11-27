export type Upstream = { url: string; score: number; cooldownUntil: number; verified: boolean }

// string, bukan number — eth_chainId mengembalikan "0x1863d"
export const CHAIN_ID = '0x1863d'

const g = globalThis as any
if (!g.__upstreams) {
  g.__upstreams = {
    list: [
      process.env.ELYSIUM_RPC_URL,
      'https://rpc.elysium.kinetiq.xyz',
      'https://rpc.elyscan.live',
      'https://rpc.arterytrade.xyz',
      'https://rpc-live.boxa.club',
      'https://elyscan.fun/api/rpc',
      'https://rpc.agoradex.app',
      process.env.RPC_UPSTREAM_2,
      process.env.RPC_UPSTREAM_3,
    ]
      .filter(Boolean)
      .map((url) => ({ url: url as string, score: 100, cooldownUntil: 0, verified: false })),
    cursor: 0,
  }
}
const s = g.__upstreams as { list: Upstream[]; cursor: number }

export function pick(exclude: Set<string>): Upstream | null {
  const now = Date.now()
  const live = s.list.filter((u) => u.verified && u.cooldownUntil < now && !exclude.has(u.url))
  if (!live.length) return null
  const best = Math.max(...live.map((u) => u.score))
  const top = live.filter((u) => u.score === best)
  return top[s.cursor++ % top.length]
}

export function ok(u: Upstream) { u.score = Math.min(100, u.score + 5) }

export function bad(u: Upstream, is429: boolean) {
  u.score -= is429 ? 25 : 15
  if (u.score <= 0) {
    u.score = 0
    u.cooldownUntil = Date.now() + 60_000
    setTimeout(() => { u.score = 50 }, 60_000).unref?.()
  }
}

export function dump() {
  return s.list.map((u) => ({ url: u.url, score: u.score, verified: u.verified, cooldownUntil: u.cooldownUntil }))
}

export async function guardUpstreams() {
  await Promise.all(s.list.map(async (u) => {
    try {
      const res = await fetch(u.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }),
        signal: AbortSignal.timeout(8000),
      })
      const body = await res.json()
      u.verified = String(body?.result ?? '').toLowerCase() === CHAIN_ID
    } catch {
      u.verified = false
    }
  }))
  const live = s.list.filter((u) => u.verified).map((u) => u.url)
  const dead = s.list.filter((u) => !u.verified).map((u) => u.url)
  return { live, dead }
}
