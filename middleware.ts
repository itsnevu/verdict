import { NextResponse, type NextRequest } from 'next/server'

// API routes open without a session: login itself (wallet sign-in, and a phone redeeming a code its computer
// approved), and what the public landing page shows. Starting, approving and listing phone sign-ins need a session.
const PUBLIC = [
  /^\/api\/quarn\/auth\/(nonce|verify|logout|pair)$/,
  /^\/api\/quarn\/prices/, /^\/api\/quarn\/launches/, /^\/api\/quarn\/demo$/,
  /^\/api\/quarn\/(market|scan|tokens|tool|img)(\/|$|\?)/,
]
const SESSION_COOKIE = 'qrn_sess'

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
  if (sub !== 'app' && (pathname === '/login' || pathname === '/pair' || isDash) && !/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const full = req.headers.get('host') ?? ''
    const base = sub === 'docs' ? full.slice('docs.'.length) : full
    const proto = req.headers.get('x-forwarded-proto') ?? req.nextUrl.protocol.replace(':', '')
    return NextResponse.redirect(`${proto}://app.${base}${pathname}${req.nextUrl.search}`, 308)
  }

  const signedIn = await hasSession(req)
  if (isDash && !signedIn) return NextResponse.redirect(new URL('/login', req.url))

  // An internal rewrite must keep the server's own origin. Behind Caddy, nextUrl takes https from X-Forwarded-Proto,
  // and a rewrite to https://localhost:3010 is then proxied as an outside URL over TLS to a plain-http server (500).
  const internal = (path: string) => { const u = req.nextUrl.clone(); u.pathname = path; u.protocol = 'http:'; return NextResponse.rewrite(u) }

  if (sub === 'app') {
    if (pathname === '/') {
      if (!signedIn) return NextResponse.redirect(new URL('/login', req.url))
      return internal('/app')
    }
    if (pathname === '/login' && signedIn) return NextResponse.redirect(new URL('/app', req.url))
    return NextResponse.next()
  }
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
