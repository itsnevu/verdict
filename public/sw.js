/*
 * Quarn service worker: makes the dashboard installable and quick to open again.
 *
 * What it never does: touch /api/* (live data, signed-in data, sign-in itself) or keep any page. Pages depend on the
 * session, so they always come from the network; only when there is no network at all does it show a static offline
 * page. It keeps just Next's build files (/_next/static/, content-hashed, so a file never changes under one name),
 * the PWA icons and the brand mark.
 */
const VERSION = 'quarn-v1';
const STATIC = `${VERSION}-static`;
const OFFLINE = '/pwa/offline.html';
const MAX_FILES = 400;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(STATIC).then((c) => c.addAll([OFFLINE, '/pwa/icon-192.png'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(`${VERSION}-`)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const keep = (p) => p.startsWith('/_next/static/') || /^\/(pwa|brand)\/[\w.-]+\.(png|svg|webp)$/.test(p);

/** old build files pile up across deploys: drop the oldest past MAX_FILES */
async function trim(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_FILES; i++) await cache.delete(keys[i]);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match(OFFLINE).then((r) => r ?? Response.error())));
    return;
  }

  if (keep(url.pathname)) {
    e.respondWith(
      caches.open(STATIC).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok && res.type === 'basic') { await cache.put(req, res.clone()); void trim(cache); }
        return res;
      }),
    );
  }
});
