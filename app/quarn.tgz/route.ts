import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { db } from '@/lib/db';
import { migrate } from '@/lib/db/migrate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * https://quarn.xyz/quarn.tgz — the CLI package, so `npx -y https://quarn.xyz/quarn.tgz init` works without the npm registry.
 * Each download is counted for the owner's usage page: day + a salted hash of the client IP, never the IP itself.
 * npx caches the package, so one machine running init twice is usually one download.
 */
const FILE = join(process.cwd(), 'cli', 'quarn.tgz');
let ready = false;

function clientIp(req: Request) {
  const xff = req.headers.get('x-forwarded-for');
  if (xff) { const hops = xff.split(',').map((x) => x.trim()).filter(Boolean); if (hops.length) return hops[hops.length - 1]!; }
  return req.headers.get('x-real-ip') ?? 'local';
}

export function GET(req: Request) {
  if (!existsSync(FILE)) return new Response('not built yet', { status: 404 });
  try {
    if (!ready) { migrate(); ready = true; }
    const day = new Date().toISOString().slice(0, 10);
    // salted per day: unique-per-day counts work, but hashes cannot be joined across days or reversed to an IP
    const ipHash = createHash('sha256').update(`${process.env.SESSION_SECRET ?? 'dev'}|${day}|${clientIp(req)}`).digest('hex').slice(0, 24);
    const ua = (req.headers.get('user-agent') ?? '').slice(0, 80);
    db.prepare('INSERT INTO installs (ts, day, ip_hash, ua) VALUES (?, ?, ?, ?)').run(Date.now(), day, ipHash, ua);
  } catch { /* counting must never break the download */ }
  return new Response(readFileSync(FILE), {
    headers: { 'content-type': 'application/gzip', 'cache-control': 'no-store', 'content-disposition': 'attachment; filename="quarn.tgz"' },
  });
}
