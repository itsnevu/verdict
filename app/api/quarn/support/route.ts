import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { migrate } from '@/lib/db/migrate';
import { fail, sameOrigin } from '@/lib/server/quarn';
import { COOKIE_NAME, read } from '@/lib/server/session';
import { limit } from '@/lib/server/ratelimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const KINDS = ['bug', 'feedback', 'question', 'other'] as const;
const COOLDOWN_MS = 2 * 60_000;
const DAILY_MAX = 5;
export type Ticket = { id: number; wallet: string; kind: string; subject: string; body: string; token: string | null; contact: string | null; status: string; createdAt: number };

const OWNER_DEFAULT = '0xed2eb19876aa2d5c1ec2fb6147fa83142f7958a2';
const isOwner = (wallet: string) =>
  (process.env.OWNER_WALLETS || OWNER_DEFAULT).toLowerCase().split(',').map((x) => x.trim()).includes(wallet.toLowerCase());

async function who() {
  return read((await cookies()).get(COOKIE_NAME)?.value);
}

const rowOut = (r: Record<string, unknown>): Ticket => ({
  id: r.id as number, wallet: r.wallet as string, kind: r.kind as string, subject: r.subject as string, body: r.body as string,
  token: (r.token as string | null) ?? null, contact: (r.contact as string | null) ?? null, status: r.status as string, createdAt: r.created_at as number,
});

/** The signed-in wallet's own tickets; the owner sees everyone's. */
export async function GET() {
  const s = await who();
  if (!s) return fail(401, 'SIGNED_OUT', 'Sign in with your wallet to see your tickets');
  migrate();
  const owner = isOwner(s.wallet);
  const rows = owner
    ? db.prepare('SELECT * FROM support_tickets ORDER BY created_at DESC LIMIT 200').all()
    : db.prepare('SELECT * FROM support_tickets WHERE wallet = ? ORDER BY created_at DESC LIMIT 50').all(s.wallet);
  return NextResponse.json({ data: { owner, tickets: (rows as Record<string, unknown>[]).map(rowOut) } }, { headers: { 'cache-control': 'no-store' } });
}

/** Send a ticket. A wallet sign-in is required (the middleware already refuses a request without a session). */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, 'BAD_ORIGIN', 'request did not come from this site');
  const s = await who();
  if (!s) return fail(401, 'SIGNED_OUT', 'Sign in with your wallet to send');
  const blocked = await limit('heavy'); if (blocked) return blocked;

  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const kind = KINDS.includes(b.kind as (typeof KINDS)[number]) ? (b.kind as string) : 'other';
  const subject = str(b.subject, 120);
  const body = str(b.body, 4000);
  const token = str(b.token, 42);
  const contact = str(b.contact, 120);
  if (subject.length < 3) return fail(400, 'BAD_SUBJECT', 'Add a short subject');
  if (body.length < 10) return fail(400, 'BAD_BODY', 'Tell us a bit more (at least 10 characters)');
  if (token && !/^0x[0-9a-fA-F]{40}$/.test(token)) return fail(400, 'BAD_TOKEN', 'The token address should be 0x + 40 hex characters');

  migrate();
  // anti-spam per wallet: 2 minutes between tickets, 5 a day, and the same ticket only once a day
  const now = Date.now();
  const last = db.prepare('SELECT created_at FROM support_tickets WHERE wallet = ? ORDER BY created_at DESC LIMIT 1').get(s.wallet) as { created_at: number } | undefined;
  const wait = last ? Math.ceil((last.created_at + COOLDOWN_MS - now) / 1000) : 0;
  if (wait > 0) return NextResponse.json({ error: { code: 'COOLDOWN', message: `Please wait ${wait >= 60 ? `${Math.ceil(wait / 60)} min` : `${wait} s`} before sending another ticket.`, retryAfter: wait } }, { status: 429, headers: { 'retry-after': String(wait) } });
  const today = (db.prepare('SELECT count(*) n FROM support_tickets WHERE wallet = ? AND created_at > ?').get(s.wallet, now - 86_400_000) as { n: number }).n;
  if (today >= DAILY_MAX) return fail(429, 'TOO_MANY', `You sent ${DAILY_MAX} tickets today. Try again tomorrow.`);
  const dup = db.prepare('SELECT 1 FROM support_tickets WHERE wallet = ? AND created_at > ? AND lower(subject) = lower(?) AND lower(body) = lower(?)').get(s.wallet, now - 86_400_000, subject, body);
  if (dup) return fail(409, 'DUPLICATE', 'You already sent this ticket. We have it.');

  const r = db.prepare('INSERT INTO support_tickets (wallet, kind, subject, body, token, contact, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(s.wallet, kind, subject, body, token ? token.toLowerCase() : null, contact || null, now);
  return NextResponse.json({ data: { id: Number(r.lastInsertRowid) } }, { status: 201 });
}

/** Owner only: mark a ticket open or closed. */
export async function PATCH(req: Request) {
  if (!sameOrigin(req)) return fail(403, 'BAD_ORIGIN', 'request did not come from this site');
  const s = await who();
  if (!s || !isOwner(s.wallet)) return fail(403, 'FORBIDDEN', 'Only the owner can change tickets');
  const b = (await req.json().catch(() => ({}))) as { id?: unknown; status?: unknown };
  if (typeof b.id !== 'number' || (b.status !== 'open' && b.status !== 'closed')) return fail(400, 'BAD_REQUEST', 'send id and status (open or closed)');
  migrate();
  db.prepare('UPDATE support_tickets SET status = ? WHERE id = ?').run(b.status, b.id);
  return NextResponse.json({ data: { ok: true } });
}
