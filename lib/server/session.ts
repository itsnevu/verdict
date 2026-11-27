import crypto from 'node:crypto'
import { db } from '../db'

const COOKIE = 'qrn_sess'
const TTL = 1000 * 60 * 60 * 24 * 7

function sign(id: string) {
  return crypto.createHmac('sha256', process.env.SESSION_SECRET ?? 'dev').update(id).digest('hex')
}

export function issue(wallet: string) {
  const id = crypto.randomBytes(24).toString('hex')
  db.prepare('INSERT INTO sessions (id, wallet, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run(id, wallet.toLowerCase(), Date.now(), Date.now() + TTL)
  return { cookie: `${COOKIE}=${id}.${sign(id)}`, maxAge: TTL / 1000 }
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
