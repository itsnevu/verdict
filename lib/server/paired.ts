import { cookies } from 'next/headers'
import { db } from '../db'
import { SESSION_COOKIE, api } from './quarn'
import { pairing, type Minted } from './pairing'
import { COOKIE_NAME, read } from './session'

/** The pairing store on the site's database. */
export const pairs = () => pairing(db)

/** The signed-in computer: its site session (checked against the database, not only the cookie's signature) and its API session. */
export async function signedInHere() {
  const jar = await cookies()
  const s = read(jar.get(COOKIE_NAME)?.value)
  const token = jar.get(SESSION_COOKIE)?.value
  return s && token ? { sid: s.id, wallet: s.wallet, token } : null
}

/** Ask the API for a NEW session for this wallet, on the computer's own session (the phone never gets a copy of it). */
export async function mintPhoneSession(desktopToken: string): Promise<Minted | { error: string }> {
  const r = await api('/v1/me/sessions', { method: 'POST', headers: { 'x-quarn-session': desktopToken }, body: '{}' }, false)
  const j = (await r.json().catch(() => ({}))) as { data?: Minted; error?: { code?: string } }
  if (r.ok && j.data?.token && /^[0-9a-f]{20}$/.test(j.data.ref ?? '')) return j.data
  return { error: j.error?.code ?? (r.status === 404 ? 'NOT_SUPPORTED' : 'API_UNAVAILABLE') }
}

/** Revoke a paired phone's API session, on the computer's session. True when it is gone (or was already). */
export async function revokePhoneSession(desktopToken: string, ref: string) {
  const r = await api(`/v1/me/sessions/${ref}`, { method: 'DELETE', headers: { 'x-quarn-session': desktopToken } }, false)
  return r.status === 204 || r.status === 404
}
