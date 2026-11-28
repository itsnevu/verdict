import crypto from 'node:crypto'
import { db } from '../db'

const COOKIE = 'qrn_sess'
const TTL = 1000 * 60 * 60 * 24 * 7

function sign(id: string) {
  return crypto.createHmac('sha256', process.env.SESSION_SECRET ?? 'dev').update(id).digest('hex')
}

/**
 * A new session for `wallet`. A phone signed in from a computer also records its label and the ref of its own API
 * session, so the computer can list it and sign it out later.
 */
export function issue(wallet: string, paired?: { device: string; apiRef: string }) {
  const id = crypto.randomBytes(24).toString('hex')
  db.prepare('INSERT INTO sessions (id, wallet, created_at, expires_at, device, api_ref) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, wallet.toLowerCase(), Date.now(), Date.now() + TTL, paired?.device ?? null, paired?.apiRef ?? null)
  return { cookie: `${COOKIE}=${id}.${sign(id)}`, maxAge: TTL / 1000 }
}

export type Device = { ref: string; device: string; signedInAt: number; expiresAt: number }

/** Phones this wallet signed in from a computer, newest first. Ids never leave the server; `ref` names a device. */
export function devices(wallet: string): Device[] {
  return (db.prepare('SELECT api_ref, device, created_at, expires_at FROM sessions WHERE wallet = ? AND api_ref IS NOT NULL AND expires_at > ? ORDER BY created_at DESC')
    .all(wallet.toLowerCase(), Date.now()) as { api_ref: string; device: string | null; created_at: number; expires_at: number }[])
    .map((r) => ({ ref: r.api_ref, device: r.device ?? 'Phone', signedInAt: r.created_at, expiresAt: r.expires_at }))
}

/** Sign a paired phone out on this site (its API session is revoked separately, through the API). */
export function dropDevice(wallet: string, ref: string) {
  return db.prepare('DELETE FROM sessions WHERE wallet = ? AND api_ref = ?').run(wallet.toLowerCase(), ref).changes
}

export function read(raw: string | undefined) {
  if (!raw) return null
  const [id, mac] = raw.split('.')
  if (!id || !mac) return null
  const expected = sign(id)
  if (mac.length !== expected.length) return null
  if (!crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null
  const row = db.prepare('SELECT wallet, expires_at FROM sessions WHERE id = ?').get(id) as any
  if (!row || row.expires_at < Date.now()) return null
  return { id, wallet: row.wallet as string }
}

export function drop(raw: string | undefined) {
  const id = raw?.split('.')[0]
  if (id) db.prepare('DELETE FROM sessions WHERE id = ?').run(id)
}

export const COOKIE_NAME = COOKIE
