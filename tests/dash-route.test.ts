import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (n: string) => (n === 'quarn_session' ? { value: 'sess' } : undefined) }),
  headers: async () => new Headers(),
}))

import { POST } from '../app/api/quarn/dash/[name]/route'

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

const call = (name: string, args: Record<string, unknown>) => POST(
  new Request(`http://localhost:3010/api/quarn/dash/${name}`, { method: 'POST', headers: { origin: 'http://localhost:3010', host: 'localhost:3010', 'content-type': 'application/json' }, body: JSON.stringify(args) }),
  { params: Promise.resolve({ name }) },
)
const answer = (v: unknown) => new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { structuredContent: { data: v } } }), { status: 200 })

describe('dashboard tool cache', () => {
  it('serves an expired result at once and refreshes it behind the answer', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    let n = 0
    let release!: () => void
    vi.stubGlobal('fetch', vi.fn(() => (++n === 1 ? Promise.resolve(answer({ v: 1 })) : new Promise<Response>((r) => { release = () => r(answer({ v: 2 })) }))))
    const w = { wallet: '0x' + 'ab'.repeat(20) }
    expect((await (await call('quarn_wallet_holdings', w)).json()).data).toEqual({ v: 1 })
    vi.setSystemTime(Date.now() + 61_000) // past the 60 s TTL
    const stale = await call('quarn_wallet_holdings', w)
    expect(stale.headers.get('x-quarn-cache')).toBe('stale')
    expect((await stale.json()).data).toEqual({ v: 1 }) // answered before the refresh finished
    release(); await new Promise((r) => setTimeout(r, 0))
    expect((await (await call('quarn_wallet_holdings', w)).json()).data).toEqual({ v: 2 })
  })
  it('what the warmer (or sign-in) loads is what the dashboard gets, with no second upstream call', async () => {
    const { warmTool } = await import('../lib/server/toolcache')
    const fetchMock = vi.fn(async () => answer({ score: 65 }))
    vi.stubGlobal('fetch', fetchMock)
    await warmTool('quarn_scan_token', { address: '0xE45A355D9E9CAD2AD85F2D03E3EE3102A036ACF0' })
    const r = await call('quarn_scan_token', { address: '0xe45a355d9e9cad2ad85f2d03e3ee3102a036acf0' }) // other casing, same key
    expect(r.headers.get('x-quarn-cache')).toBe('hit')
    expect((await r.json()).data).toEqual({ score: 65 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('approvals are never served stale: right after a revoke the list must be current', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    let n = 0
    vi.stubGlobal('fetch', vi.fn(async () => answer({ v: ++n })))
    const w = { wallet: '0x' + 'cd'.repeat(20) }
    await call('quarn_wallet_approvals', w)
    vi.setSystemTime(Date.now() + 61_000)
    const r = await call('quarn_wallet_approvals', w)
    expect(r.headers.get('x-quarn-cache')).toBe('miss')
    expect((await r.json()).data).toEqual({ v: 2 })
  })
})
