import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it } from 'vitest'
import { APPROVE_TTL, CODE_TTL, deviceLabel, pairing } from '../lib/server/pairing'

const DDL = `CREATE TABLE pairings (
  id TEXT PRIMARY KEY, code_hash TEXT NOT NULL UNIQUE, wallet TEXT NOT NULL, desktop_sid TEXT NOT NULL,
  status TEXT NOT NULL, claim_hash TEXT UNIQUE, device TEXT, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
)`
const W = '0x9fa68ade161be3e3a6bc319fcb87e02b78045ee2'
const minted = (n = 1) => async () => ({ token: `qs_test_${n}`, ref: 'a'.repeat(20), expiresAt: '2026-12-05T00:00:00.000Z' })

let db: Database.Database
let t = 1_000_000
const now = () => t
beforeEach(() => { db = new Database(':memory:'); db.exec(DDL); t = 1_000_000 })

describe('phone sign-in by QR', () => {
  it('runs start → claim → approve → redeem, once', async () => {
    const p = pairing(db, now)
    const s = p.start(W.toUpperCase(), 'desk1')
    expect(s.code).toMatch(/^[A-Za-z0-9_-]{43}$/) // 256 bits
    // only hashes are stored: neither the code nor the claim appears in the table
    const c = p.claim(s.code, 'iPhone · Safari')!
    expect(c.claim).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(JSON.stringify(db.prepare('SELECT * FROM pairings').all())).not.toContain(s.code)
    expect(JSON.stringify(db.prepare('SELECT * FROM pairings').all())).not.toContain(c.claim)
    expect(p.status(s.id, 'desk1')).toMatchObject({ status: 'claimed', device: 'iPhone · Safari' })
    expect(p.phoneStatus(c.claim)).toBe('claimed')
    expect(p.redeem(c.claim)).toBeNull() // not approved yet
    expect(await p.approve(s.id, 'desk1', minted())).toEqual({ ok: true })
    expect(p.phoneStatus(c.claim)).toBe('approved')
    const got = p.redeem(c.claim)!
    expect(got).toMatchObject({ token: 'qs_test_1', ref: 'a'.repeat(20), wallet: W, device: 'iPhone · Safari' })
    expect(p.redeem(c.claim)).toBeNull() // single use
    expect(p.phoneStatus(c.claim)).toBe('done')
  })

  it('spends the code on the first claim', () => {
    const p = pairing(db, now)
    const s = p.start(W, 'desk1')
    expect(p.claim(s.code, 'iPhone · Safari')).not.toBeNull()
    expect(p.claim(s.code, 'Android · Chrome')).toBeNull()
    expect(p.status(s.id, 'desk1')?.device).toBe('iPhone · Safari')
  })

  it('refuses a code after 2 minutes, and bad input', () => {
    const p = pairing(db, now)
    const s = p.start(W, 'desk1')
    t += CODE_TTL
    expect(p.claim(s.code, 'x')).toBeNull()
    expect(p.status(s.id, 'desk1')?.status).toBe('expired')
    expect(p.claim('1234', 'x')).toBeNull()
    expect(p.claim("' OR 1=1 --", 'x')).toBeNull()
    expect(p.phoneStatus('nope')).toBeNull()
  })

  it('lets only the computer that started it see or approve it', async () => {
    const p = pairing(db, now)
    const s = p.start(W, 'desk1')
    p.claim(s.code, 'x')
    expect(p.status(s.id, 'desk2')).toBeNull()
    expect(await p.approve(s.id, 'desk2', minted())).toEqual({ ok: false, error: 'NOT_FOUND' })
    expect(p.deny(s.id, 'desk2')).toBe(false)
  })

  it('cannot approve before a phone claims, after a deny, or after the approval window', async () => {
    const p = pairing(db, now)
    const s = p.start(W, 'desk1')
    expect(await p.approve(s.id, 'desk1', minted())).toEqual({ ok: false, error: 'NOT_WAITING' })
    const c = p.claim(s.code, 'x')!
    expect(p.deny(s.id, 'desk1')).toBe(true)
    expect(p.phoneStatus(c.claim)).toBe('denied')
    expect(await p.approve(s.id, 'desk1', minted())).toEqual({ ok: false, error: 'NOT_WAITING' })

    const s2 = p.start(W, 'desk1')
    p.claim(s2.code, 'x')
    t += APPROVE_TTL
    expect(await p.approve(s2.id, 'desk1', minted())).toEqual({ ok: false, error: 'EXPIRED' })
  })

  it('mints one session for a double click, and can retry after a failed mint', async () => {
    const p = pairing(db, now)
    const s = p.start(W, 'desk1')
    p.claim(s.code, 'x')
    let calls = 0
    const slow = async () => { calls++; await new Promise((r) => setTimeout(r, 20)); return { token: 'qs_x', ref: 'b'.repeat(20), expiresAt: 'z' } }
    const [a, b] = await Promise.all([p.approve(s.id, 'desk1', slow), p.approve(s.id, 'desk1', slow)])
    expect(calls).toBe(1)
    expect([a.ok, b.ok].sort()).toEqual([false, true])

    const s2 = p.start(W, 'desk1')
    const c2 = p.claim(s2.code, 'x')!
    expect(await p.approve(s2.id, 'desk1', async () => ({ error: 'SESSION_LIMIT' }))).toEqual({ ok: false, error: 'SESSION_LIMIT' })
    expect(p.phoneStatus(c2.claim)).toBe('claimed') // still waiting, so the computer can try again
    expect(await p.approve(s2.id, 'desk1', minted(2))).toEqual({ ok: true })
    expect(p.redeem(c2.claim)?.token).toBe('qs_test_2')
  })

  it('cancels the earlier code when the computer shows a new one', async () => {
    const p = pairing(db, now)
    const s1 = p.start(W, 'desk1')
    const c1 = p.claim(s1.code, 'x')!
    await p.approve(s1.id, 'desk1', minted())
    p.start(W, 'desk1')
    expect(p.phoneStatus(c1.claim)).toBe('expired')
    expect(p.redeem(c1.claim)).toBeNull()
  })

  it('refuses a redeem after the approval window', async () => {
    const p = pairing(db, now)
    const s = p.start(W, 'desk1')
    const c = p.claim(s.code, 'x')!
    await p.approve(s.id, 'desk1', minted())
    t += APPROVE_TTL
    expect(p.redeem(c.claim)).toBeNull()
  })
})

describe('deviceLabel', () => {
  it('names common phones and browsers', () => {
    expect(deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')).toBe('iPhone · Safari')
    expect(deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0 Mobile/15E148 Safari/604.1')).toBe('iPhone · Chrome')
    expect(deviceLabel('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36')).toBe('Android · Chrome')
    expect(deviceLabel('Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0 Mobile Safari/537.36')).toBe('Android · Samsung Internet')
    expect(deviceLabel(null)).toBe('Unknown device')
  })
})
