import { describe, expect, it } from 'vitest'
import { migrate } from '../lib/db/migrate'
import { drop, issue, read, COOKIE_NAME } from '../lib/server/session'

migrate()
const value = (cookie: string) => cookie.slice(COOKIE_NAME.length + 1)

describe('persistent sessions', () => {
  it('issues a signed cookie that reads back to the wallet', () => {
    const { cookie, maxAge } = issue('0xABCdef0000000000000000000000000000000001')
    expect(cookie.startsWith('qrn_sess=')).toBe(true)
    expect(maxAge).toBe(604800)
    expect(read(value(cookie))).toMatchObject({ wallet: '0xabcdef0000000000000000000000000000000001' })
    drop(value(cookie))
  })
  it('rejects a tampered signature and a dropped session', () => {
    const v = value(issue('0x0000000000000000000000000000000000000002').cookie)
    const [id, mac] = v.split('.')
    expect(read(`${id}.${mac!.slice(0, -1)}${mac!.endsWith('0') ? '1' : '0'}`)).toBeNull()
    expect(read(`${id}`)).toBeNull()
    expect(read(v)).not.toBeNull()
    drop(v)
    expect(read(v)).toBeNull()
  })
})
