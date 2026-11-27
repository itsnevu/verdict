export const runtime = 'nodejs'

import sharp from 'sharp'
import { lookup } from 'node:dns/promises'
import { limit } from '@/lib/server/ratelimit'
import { internalHost, privateIp } from '@/lib/netguard'

/**
 * Token logo proxy. Logos live on slow or hotlink-limited hosts (public IPFS gateways, launchpad APIs), so the
 * server fetches each one once, shrinks it to a 96px PNG and keeps it in memory; browsers then get it from us.
 */
const HOSTS = [
  'gateway.pinata.cloud', 'ipfs.io', 'cloudflare-ipfs.com', 'api.montramarkets.xyz', 'montramarkets.xyz',
  'cdn.dexscreener.com', 'dd.dexscreener.com', 'coin-images.coingecko.com', 'assets.coingecko.com', 'assets.geckoterminal.com',
]
const g = globalThis as unknown as { __img?: Map<string, { at: number; buf: Buffer | null }> }
const cache = (g.__img ??= new Map())

/** IPFS CIDs are tried on a second gateway when the first is slow. */
function candidates(u: URL): string[] {
  const m = u.pathname.match(/\/ipfs\/(.+)$/)
  return m ? [u.toString(), `https://ipfs.io/ipfs/${m[1]}`] : [u.toString()]
}

async function publicHost(host: string) {
  try { const r = await lookup(host, { all: true }); return r.length > 0 && r.every((x) => !privateIp(x.address)) } catch { return false }
}

async function load(u: URL): Promise<Buffer | null> {
  for (const src of candidates(u)) {
    try {
      if (!(await publicHost(new URL(src).hostname))) continue
      const r = await fetch(src, { redirect: 'error', headers: { 'user-agent': 'Mozilla/5.0 (compatible; quarn-dashboard)', accept: 'image/*' }, signal: AbortSignal.timeout(12_000) })
      if (!r.ok || !(r.headers.get('content-type') ?? '').startsWith('image/')) continue
      if (Number(r.headers.get('content-length') ?? 0) > 8_000_000) continue
      const raw = Buffer.from(await r.arrayBuffer())
      if (raw.length > 8_000_000) continue
      return await sharp(raw, { animated: false }).resize(96, 96, { fit: 'cover' }).png().toBuffer()
    } catch { /* try the next gateway */ }
  }
  return null
}

export async function GET(req: Request) {
  const blocked = await limit('read'); if (blocked) return blocked
  const raw = new URL(req.url).searchParams.get('u') ?? ''
  let u: URL
  try { u = new URL(raw) } catch { return new Response('bad url', { status: 400 }) }
  // known logo hosts, any IPFS gateway path, or any public https host serving an image (never IPs or internal names)
  const h = u.hostname.toLowerCase()
  const internal = internalHost(h)
  if (u.protocol !== 'https:' || internal || (u.port && u.port !== '443')) return new Response('host not allowed', { status: 400 })
  void HOSTS

  const key = u.toString()
  let hit = cache.get(key)
  // a found logo stays a day, a miss is retried after 10 minutes
  if (!hit || Date.now() - hit.at > (hit.buf ? 86_400_000 : 600_000)) {
    hit = { at: Date.now(), buf: await load(u) }
    cache.set(key, hit)
    if (cache.size > 2000) cache.delete(cache.keys().next().value!)
  }
  if (!hit.buf) return new Response('not found', { status: 404, headers: { 'cache-control': 'public, max-age=300' } })
  return new Response(new Uint8Array(hit.buf), { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400, immutable' } })
}
