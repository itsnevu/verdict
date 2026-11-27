import { NextResponse, type NextRequest } from 'next/server'

// API routes open without a session: login itself, and what the public landing page shows
const PUBLIC = [
  /^\/api\/auth\//, /^\/api\/quarn\/auth\//,
  /^\/api\/quarn\/prices/, /^\/api\/quarn\/launches/,
  /^\/api\/quarn\/(market|scan|tokens|tool|img)(\/|$|\?)/,
]
const SESSION_COOKIE = 'qrn_sess'
// the current login flow sets this one (backend session token); both count as signed in
const LEGACY_COOKIE = 'quarn_session'

const hasSession = (req: NextRequest) => Boolean(req.cookies.get(SESSION_COOKIE)?.value || req.cookies.get(LEGACY_COOKIE)?.value)

/**
 * API: /api/internal/* needs the internal token; /api/quarn/* needs a session except the public list.
 * Pages (unchanged): subdomains on one deployment —
 *   app.quarn.xyz   → the app (/login; "/" goes to the dashboard)
 *   docs.quarn.xyz  → the docs, served from /docs/*
 *   quarn.xyz       → the marketing site
 */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl

  if (pathname.startsWith('/api/internal/')) {
    const tok = req.headers.get('x-internal-token')
    if (!process.env.INTERNAL_TOKEN || tok !== process.env.INTERNAL_TOKEN) {
      return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 })
    }
    return NextResponse.next()
  }

  if (pathname.startsWith('/api/quarn/') && !PUBLIC.some((r) => r.test(pathname))) {
    if (!hasSession(req)) {
      return NextResponse.json({ ok: false, error: 'login dulu' }, { status: 401 })
    }
  }

  if (pathname.startsWith('/api/')) return NextResponse.next()

  // ── pages ──
  const host = (req.headers.get('host') ?? '').split(':')[0].toLowerCase()
  const sub = host.split('.')[0]
  const signedIn = hasSession(req)
  const isDash = pathname === '/app' || pathname.startsWith('/app/')
  if (isDash && !signedIn) return NextResponse.redirect(new URL('/login', req.url))

  if (sub === 'app') {
    if (pathname === '/') {
      if (!signedIn) return NextResponse.redirect(new URL('/login', req.url))
      const url = req.nextUrl.clone()
      url.pathname = '/app'
      return NextResponse.rewrite(url)
    }
    if (pathname === '/login' && signedIn) return NextResponse.redirect(new URL('/app', req.url))
    return NextResponse.next()
  }
  if (sub === 'docs') {
    if (pathname === '/docs' || pathname.startsWith('/docs/')) return NextResponse.next()
    const url = req.nextUrl.clone()
    url.pathname = pathname === '/' ? '/docs' : `/docs${pathname}`
    return NextResponse.rewrite(url)
  }
  return NextResponse.next()
}

export const config = {
  matcher: [
    '/api/quarn/:path*', '/api/internal/:path*',
    // pages only: never static files, images, other API routes or Next internals
    '/((?!_next/|api/|brand/|tokens/|icon\\.png|apple-icon\\.png|opengraph-image|favicon\\.ico).*)',
  ],
}
