import { NextResponse, type NextRequest } from 'next/server'

// API routes open without a session: login itself (wallet sign-in, and a phone redeeming a code its computer
// approved), and what the public landing page shows. Starting, approving and listing phone sign-ins need a session.
const PUBLIC = [
  /^\/api\/quarn\/auth\/(nonce|verify|logout|pair)$/,
  /^\/api\/quarn\/prices/, /^\/api\/quarn\/launches/, /^\/api\/quarn\/demo$/,
  /^\/api\/quarn\/(market|scan|tokens|tool|img)(\/|$|\?)/,
]
const SESSION_COOKIE = 'qrn_sess'
// HTTP libraries and automation: never a person on the dashboard
const BOT_UA = /\b(curl|wget|python-requests|python-urllib|aiohttp|httpx|go-http-client|node-fetch|undici|axios|okhttp|java\/|libwww|scrapy|headlesschrome|phantomjs|puppeteer|playwright|selenium)\b/i
// dashboard pages besides the overview, at the root of app.* (files in app/(dash)/app/)
const DASH_PAGES = new Set(['/keys', '/usage'])

/**
 * Signed in = a qrn_sess cookie whose HMAC matches (same secret as lib/server/session.ts).
 * A forged or edited cookie fails here; expiry and logout are enforced against SQLite in the route handlers.
 */
async function hasSession(req: NextRequest): Promise<boolean> {
  const raw = req.cookies.get(SESSION_COOKIE)?.value
  if (!raw) return false
  const [id, mac] = raw.split('.')
  if (!id || !mac || !/^[0-9a-f]{48}$/.test(id) || !/^[0-9a-f]{64}$/.test(mac)) return false
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(process.env.SESSION_SECRET ?? 'dev'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(id)))
  const hex = Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('')
  let diff = 0
  for (let i = 0; i < 64; i++) diff |= hex.charCodeAt(i) ^ mac.charCodeAt(i)
  return diff === 0
}

/**
 * API: /api/internal/* needs the internal token; /api/quarn/* needs a session except the public list.
 * Pages (unchanged): subdomains on one deployment —
 *   app.quarn.xyz   → the app (/login; "/" goes to the dashboard)
 *   docs.quarn.xyz  → the docs, served from /docs/*
 *   quarn.xyz       → the marketing site
 */
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl

  if (pathname.startsWith('/api/internal/')) {
    const tok = req.headers.get('x-internal-token')
    if (!process.env.INTERNAL_TOKEN || tok !== process.env.INTERNAL_TOKEN) {
      return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 })
    }
    return NextResponse.next()
  }

  // bots and scripts: /api/quarn/* only serves this site's own pages (agents, the CLI and the extension use /mcp).
  // A scripted client (curl, python, headless browser) or a page on another site is turned away before any work.
  if (pathname.startsWith('/api/quarn/')) {
    const ua = req.headers.get('user-agent') ?? ''
    const site = req.headers.get('sec-fetch-site')
    if (!ua || BOT_UA.test(ua) || site === 'cross-site') {
      return NextResponse.json({ ok: false, error: 'not allowed' }, { status: 403 })
    }
  }

  if (pathname.startsWith('/api/quarn/') && !PUBLIC.some((r) => r.test(pathname))) {
    if (!(await hasSession(req))) {
      return NextResponse.json({ ok: false, error: 'sign in first' }, { status: 401 })
    }
  }

  if (pathname.startsWith('/api/')) return NextResponse.next()

  // ── pages ──
  const host = (req.headers.get('host') ?? '').split(':')[0].toLowerCase()
  const sub = host.split('.')[0]
  const isDash = pathname === '/app' || pathname.startsWith('/app/')

  // login, phone sign-in and the dashboard live only on app.*: quarn.xyz/login → app.quarn.xyz/login (same for docs.* and previews)
  // Not for localhost or an IP: app.*'s own rewrite to /app comes back through here as a request to localhost:3010,
  // and redirecting that sent signed-in visitors to app.localhost:3010.
  if (sub !== 'app' && (pathname === '/login' || pathname === '/pair' || pathname === '/support' || isDash) && !/^(\d+\.\d+\.\d+\.\d+|localhost)$/.test(host)) {
    const full = req.headers.get('host') ?? ''
    const base = sub === 'docs' ? full.slice('docs.'.length) : full
    const proto = req.headers.get('x-forwarded-proto') ?? req.nextUrl.protocol.replace(':', '')
    return NextResponse.redirect(`${proto}://app.${base}${pathname}${req.nextUrl.search}`, 308)
  }

  const signedIn = await hasSession(req)
  // Redirects go to the address the visitor used (Host + X-Forwarded-Proto). Behind Caddy, req.url is the internal
  // http://localhost:3010, so new URL(path, req.url) sent people to localhost.
  const proto = req.headers.get('x-forwarded-proto') ?? req.nextUrl.protocol.replace(':', '')
  const to = (path: string) => NextResponse.redirect(`${proto}://${req.headers.get('host') ?? host}${path}`)

  // An internal rewrite must keep the server's own origin. Behind Caddy, nextUrl takes https from X-Forwarded-Proto,
  // and a rewrite to https://localhost:3010 is then proxied as an outside URL over TLS to a plain-http server (500).
  const internal = (path: string) => { const u = req.nextUrl.clone(); u.pathname = path; u.protocol = 'http:'; return NextResponse.rewrite(u) }

  if (sub === 'app') {
    // the dashboard sits at the root of app.*: app.quarn.xyz/, /keys, /usage (served from /app, /app/keys, /app/usage)
    // /app itself is not redirected: the rewrite below re-enters this middleware as a request for /app (old links still work)
    if (isDash) return signedIn ? NextResponse.next() : to('/login')
    const dash = pathname === '/' ? '/app' : DASH_PAGES.has(pathname) ? `/app${pathname}` : null
    if (dash) return signedIn ? internal(dash) : to('/login')
    if (pathname === '/login' && signedIn) return to('/')
    return NextResponse.next()
  }
  if (isDash && !signedIn) return to('/login')
  if (sub === 'docs') {
    if (pathname === '/docs' || pathname.startsWith('/docs/')) return NextResponse.next()
    return internal(pathname === '/' ? '/docs' : `/docs${pathname}`)
  }
  return NextResponse.next()
}

export const config = {
  matcher: [
    '/api/quarn/:path*', '/api/internal/:path*',
    // pages only: never static files, images, other API routes or Next internals
    '/((?!_next/|api/|brand/|tokens/|pwa/|icon\\.png|apple-icon\\.png|opengraph-image|favicon\\.ico|manifest\\.webmanifest|sw\\.js).*)',
  ],
}
