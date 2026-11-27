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
  'gateway.pinata.cloud', 'ipfs.io', 'ipfs.filebase.io', 'api.montramarkets.xyz', 'montramarkets.xyz',
  'ascendlaunch.xyz', 'www.volta.family', 'boxa.club', 'stokx.b-cdn.net',
  'cdn.dexscreener.com', 'dd.dexscreener.com', 'coin-images.coingecko.com', 'assets.coingecko.com', 'assets.geckoterminal.com',
]
const g = globalThis as unknown as { __img?: Map<string, { at: number; buf: Buffer | null }> }
const cache = (g.__img ??= new Map())

/**
 * IPFS CIDs are raced on other gateways too. ipfs.io, dweb.link and w3s.link now answer servers with 429
 * ("service worker gateway only"), so filebase (fast) and pinata (slow but complete) carry the load.
 */
function candidates(u: URL): string[] {
  const m = u.pathname.match(/\/ipfs\/(.+)$/)
  return m ? [u.toString(), ...['ipfs.filebase.io', 'gateway.pinata.cloud', 'ipfs.io'].map((h) => `https://${h}/ipfs/${m[1]}`).filter((x) => x !== u.toString())] : [u.toString()]
}

async function publicHost(host: string) {
  try { const r = await lookup(host, { all: true }); return r.length > 0 && r.every((x) => !privateIp(x.address)) } catch { return false }
}

const MAX_BYTES = 5 * 1024 * 1024

/** One upstream fetch: 6 s budget, redirects refused, body read as a stream and cut off past 5 MB. */
async function fetchCapped(target: string): Promise<{ status: number; buf?: Buffer; type?: string }> {
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), 6000)
  try {
    const res = await fetch(target, { signal: ac.signal, redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0 (compatible; quarn-dashboard)', accept: 'image/*' } })
    if (res.status >= 300 && res.status < 400) return { status: 400 }
    if (!res.ok || !res.body) return { status: 502 }

    const reader = res.body.getReader()
    const chunks: Uint8Array[] = []
    let total = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > MAX_BYTES) {
        await reader.cancel()
        return { status: 413 }
      }
      chunks.push(value)
    }

    const type = res.headers.get('content-type') ?? 'application/octet-stream'
    return { status: 200, buf: Buffer.concat(chunks), type }
  } finally {
    clearTimeout(timer)
  }
}

/** Logo as a 96px PNG, or the HTTP status that explains why not (413 too big, 400 redirect, 502 upstream). */
async function load(u: URL): Promise<{ buf: Buffer | null; status: number }> {
  // every gateway is raced at once (each still capped at 6 s and 5 MB): slow IPFS pins lose to a fast copy
  let final: number | null = null
  const attempt = async (src: string): Promise<Buffer> => {
    if (!(await publicHost(new URL(src).hostname))) throw new Error('host')
    const r = await fetchCapped(src)
    if (r.status === 413 || r.status === 400) { final = r.status; throw new Error('refused') }
    if (r.status !== 200 || !r.buf || !(r.type ?? '').startsWith('image/')) throw new Error(`upstream ${r.status}`)
    return sharp(r.buf, { animated: false }).resize(96, 96, { fit: 'cover' }).png().toBuffer()
  }
  try {
    return { buf: await Promise.any(candidates(u).map(attempt)), status: 200 }
  } catch {
    return { buf: null, status: final ?? 502 }
  }
}

export async function GET(req: Request) {
  const blocked = await limit('chain'); if (blocked) return blocked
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
  if (!hit || Date.now() - hit.at > (hit.buf ? 86_400_000 : 120_000)) {
    const got = await load(u)
    if (got.status === 413) return Response.json({ ok: false, error: 'image too large' }, { status: 413 })
    if (got.status === 400) return Response.json({ ok: false, error: 'redirects are not followed' }, { status: 400 })
    hit = { at: Date.now(), buf: got.buf }
    cache.set(key, hit)
    if (cache.size > 2000) cache.delete(cache.keys().next().value!)
  }
  if (!hit.buf) return new Response('not found', { status: 404, headers: { 'cache-control': 'public, max-age=300' } })
  return new Response(new Uint8Array(hit.buf), { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400, immutable' } })
}
