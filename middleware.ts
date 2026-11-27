import { NextResponse, type NextRequest } from 'next/server';

/**
 * Subdomains on one deployment:
 *   app.quarn.xyz   → the app (today: /login; "/" redirects there)
 *   docs.quarn.xyz  → the docs, served from /docs/* ("/" is the docs home)
 *   quarn.xyz       → the marketing site, unchanged
 * Locally, app.localhost:3001 and docs.localhost:3001 behave the same way.
 */
export function middleware(req: NextRequest) {
  const host = (req.headers.get('host') ?? '').split(':')[0].toLowerCase();
  const sub = host.split('.')[0];
  const { pathname } = req.nextUrl;

  const signedIn = Boolean(req.cookies.get('quarn_session')?.value);
  const isDash = pathname === '/app' || pathname.startsWith('/app/');
  // the dashboard needs a session; the backend still checks it on every call
  if (isDash && !signedIn) return NextResponse.redirect(new URL('/login', req.url));

  if (sub === 'app') {
    if (pathname === '/') {
      if (!signedIn) return NextResponse.redirect(new URL('/login', req.url));
      const url = req.nextUrl.clone();
      url.pathname = '/app';
      return NextResponse.rewrite(url);
    }
    if (pathname === '/login' && signedIn) return NextResponse.redirect(new URL('/app', req.url));
    return NextResponse.next();
  }
  if (sub === 'docs') {
    if (pathname === '/docs' || pathname.startsWith('/docs/')) return NextResponse.next();
    const url = req.nextUrl.clone();
    url.pathname = pathname === '/' ? '/docs' : `/docs${pathname}`;
    return NextResponse.rewrite(url);
  }
  return NextResponse.next();
}

export const config = {
  // pages only: never static files, images, the API or Next internals
  matcher: ['/((?!_next/|api/|brand/|tokens/|icon\\.png|apple-icon\\.png|opengraph-image|favicon\\.ico).*)'],
};
