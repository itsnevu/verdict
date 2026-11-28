import crypto from 'node:crypto'
import type Database from 'better-sqlite3'

/**
 * Signing a phone in from a computer that is already signed in (QR).
 *
 *   computer  start()        → QR holding a 256-bit one-time code (only its hash is stored), good for 2 minutes
 *   phone     claim(code)    → the code is spent (atomic, first phone wins); the phone gets a claim secret to poll with
 *   computer  approve()      → "Sign in on iPhone · Safari?"; mints the phone's OWN API session (never a copy)
 *   phone     redeem(claim)  → takes that session once and gets its own site session (issue())
 *
 * Nothing secret is stored in clear: the code and the claim are kept as SHA-256 hashes, and the phone's new API
 * token waits in memory only (one site process), for at most 2 minutes, until the phone redeems it.
 */
export const CODE_TTL = 120_000
export const APPROVE_TTL = 120_000

export type PairStatus = 'pending' | 'claimed' | 'approving' | 'approved' | 'done' | 'denied' | 'expired'
export type Minted = { token: string; ref: string; expiresAt: string }
type Ticket = Minted & { wallet: string; device: string | null; until: number }
type Row = { id: string; wallet: string; status: PairStatus; device: string | null; expires_at: number }

const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex')
/** 32 random bytes, base64url: 43 characters */
const secret = () => crypto.randomBytes(32).toString('base64url')
export const SECRET_RE = /^[A-Za-z0-9_-]{43}$/

const g = globalThis as unknown as { __pairTickets?: Map<string, Ticket> }
const tickets = (g.__pairTickets ??= new Map())

export function pairing(db: Database.Database, now: () => number = Date.now) {
  /** an unfinished pairing past its deadline reads as expired */
  const live = (r: Pick<Row, 'status' | 'expires_at'>): PairStatus =>
    (r.status === 'pending' || r.status === 'claimed' || r.status === 'approving' || r.status === 'approved') && r.expires_at <= now() ? 'expired' : r.status
  const sweep = () => {
    db.prepare('DELETE FROM pairings WHERE expires_at < ?').run(now() - 15 * 60_000)
    for (const [k, t] of tickets) if (t.until <= now()) tickets.delete(k)
  }
  const byId = (id: string, desktopSid: string) =>
    db.prepare('SELECT id, wallet, status, device, expires_at FROM pairings WHERE id = ? AND desktop_sid = ?').get(id, desktopSid) as Row | undefined

  return {
    /** Computer: a new code. An unfinished pairing this computer started before is cancelled. */
    start(wallet: string, desktopSid: string) {
      sweep()
      for (const r of db.prepare("SELECT id FROM pairings WHERE desktop_sid = ? AND status IN ('pending', 'claimed', 'approving', 'approved')").all(desktopSid) as { id: string }[]) tickets.delete(r.id)
      db.prepare("UPDATE pairings SET status = 'expired' WHERE desktop_sid = ? AND status IN ('pending', 'claimed', 'approving', 'approved')").run(desktopSid)
      const id = crypto.randomBytes(12).toString('hex')
      const code = secret()
      db.prepare('INSERT INTO pairings (id, code_hash, wallet, desktop_sid, status, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(id, sha(code), wallet.toLowerCase(), desktopSid, 'pending', now(), now() + CODE_TTL)
      return { id, code, expiresAt: now() + CODE_TTL }
    },

    /** Phone: claim a scanned code. Single use: one UPDATE moves it from pending to claimed, so a second scan finds nothing. */
    claim(code: string, device: string | null) {
      if (!SECRET_RE.test(code)) return null
      const claim = secret()
      const r = db.prepare("UPDATE pairings SET status = 'claimed', claim_hash = ?, device = ?, expires_at = ? WHERE code_hash = ? AND status = 'pending' AND expires_at > ?")
        .run(sha(claim), device, now() + APPROVE_TTL, sha(code), now())
      return r.changes === 1 ? { claim } : null
    },

    /** Computer: where its pairing stands. Only the computer session that started it can read it. */
    status(id: string, desktopSid: string) {
      const r = byId(id, desktopSid)
      if (!r) return null
      const s = live(r)
      // expiresIn (ms) rather than a clock time: the browser's clock may not match the server's
      return { status: s === 'approving' ? 'claimed' as const : s, device: r.device, expiresIn: Math.max(0, r.expires_at - now()) }
    },

    /**
     * Computer: approve the phone that claimed the code. The pairing moves to `approving` first (atomic), so a double
     * click cannot mint two sessions; `mint` then makes the phone's own API session.
     */
    async approve(id: string, desktopSid: string, mint: (wallet: string) => Promise<Minted | { error: string }>): Promise<{ ok: true } | { ok: false; error: string }> {
      const r = byId(id, desktopSid)
      if (!r) return { ok: false, error: 'NOT_FOUND' }
      const moved = db.prepare("UPDATE pairings SET status = 'approving' WHERE id = ? AND status = 'claimed' AND expires_at > ?").run(id, now())
      if (moved.changes !== 1) return { ok: false, error: live(r) === 'expired' ? 'EXPIRED' : 'NOT_WAITING' }
      const m = await mint(r.wallet).catch(() => ({ error: 'API_UNAVAILABLE' }))
      if ('error' in m) {
        db.prepare("UPDATE pairings SET status = 'claimed' WHERE id = ? AND status = 'approving'").run(id)
        return { ok: false, error: m.error }
      }
      tickets.set(id, { ...m, wallet: r.wallet, device: r.device, until: now() + APPROVE_TTL })
      db.prepare("UPDATE pairings SET status = 'approved', expires_at = ? WHERE id = ? AND status = 'approving'").run(now() + APPROVE_TTL, id)
      return { ok: true }
    },

    /** Computer: say no (or cancel before anyone scanned). */
    deny(id: string, desktopSid: string) {
      tickets.delete(id)
      return db.prepare("UPDATE pairings SET status = 'denied' WHERE id = ? AND desktop_sid = ? AND status IN ('pending', 'claimed', 'approved')").run(id, desktopSid).changes === 1
    },

    /** Phone: its pairing's state, found by its claim secret. */
    phoneStatus(claim: string): PairStatus | null {
      if (!SECRET_RE.test(claim)) return null
      const r = db.prepare('SELECT status, expires_at FROM pairings WHERE claim_hash = ?').get(sha(claim)) as Row | undefined
      if (!r) return null
      const s = live(r)
      return s === 'approving' ? 'claimed' : s
    },

    /** Phone: take the approved session, once. Null when it is not approved, was taken, or expired. */
    redeem(claim: string): Ticket | null {
      if (!SECRET_RE.test(claim)) return null
      const r = db.prepare('SELECT id FROM pairings WHERE claim_hash = ?').get(sha(claim)) as { id: string } | undefined
      if (!r) return null
      const done = db.prepare("UPDATE pairings SET status = 'done' WHERE id = ? AND status = 'approved' AND expires_at > ?").run(r.id, now())
      if (done.changes !== 1) return null
      const t = tickets.get(r.id)
      tickets.delete(r.id)
      // the site restarted between approve and redeem: the token is gone, so the phone scans a new code
      return t && t.until > now() ? t : null
    },
  }
}

/** "iPhone · Safari", "Android · Chrome", … from a user agent; the label the computer sees when it approves. */
export function deviceLabel(ua: string | null | undefined): string {
  const u = ua ?? ''
  const os = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android' : /Mac OS X|Macintosh/.test(u) ? 'Mac'
    : /Windows/.test(u) ? 'Windows' : /Linux/.test(u) ? 'Linux' : 'Unknown device'
  const br = /EdgA?\//.test(u) ? 'Edge' : /SamsungBrowser\//.test(u) ? 'Samsung Internet' : /OPR\/|Opera/.test(u) ? 'Opera'
    : /Firefox\/|FxiOS\//.test(u) ? 'Firefox' : /CriOS\/|Chrome\//.test(u) ? 'Chrome' : /Safari\//.test(u) ? 'Safari' : null
  return br ? `${os} · ${br}` : os
}
