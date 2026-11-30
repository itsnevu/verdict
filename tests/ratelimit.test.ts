import { afterEach, describe, expect, it } from 'vitest'
import { limit } from '../lib/server/ratelimit'

const READ = 90 // LIMITS.read

const req = (xff: string, extra: Record<string, string> = {}) => new Request('http://x/', { headers: { 'x-forwarded-for': xff, ...extra } })
const g = globalThis as any

afterEach(() => { g.__rl?.clear(); delete process.env.TRUST_PROXY; delete process.env.PROXY_HOPS })

describe('rate limit keys', () => {
  it('ignores X-Forwarded-For without TRUST_PROXY: rotating it gives no extra quota', () => {
    const r = Array.from({ length: READ + 1 }, (_, i) => limit(req(`9.9.9.${i % 250}`), 'read'))
    expect(r.filter((x) => x.ok)).toHaveLength(READ)
    expect(r[READ]).toMatchObject({ ok: false })
  })
  it('with TRUST_PROXY=1 and one hop, the last hop is the client', () => {
    process.env.TRUST_PROXY = '1'
    for (let i = 0; i < READ; i++) expect(limit(req(`1.1.1.${i % 250}, 203.0.113.7`), 'read').ok).toBe(true)
    // spoofed first entry changes, last hop (added by the proxy) stays: still limited
    expect(limit(req('6.6.6.6, 203.0.113.7'), 'read').ok).toBe(false)
    // another real client has its own quota
    expect(limit(req('1.1.1.1, 198.51.100.2'), 'read').ok).toBe(true)
  })
  it('session key wins over IP', () => {
    for (let i = 0; i < 20; i++) limit(req('1.2.3.4'), 'heavy', 'sessA')
    expect(limit(req('1.2.3.4'), 'heavy', 'sessA').ok).toBe(false)
    expect(limit(req('1.2.3.4'), 'heavy', 'sessB').ok).toBe(true)
  })
})
