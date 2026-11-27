import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }))

import { DELETE, GET, POST } from '../app/mcp/route'
import { GET as connectMd } from '../app/connect.md/route'
import { brand, connect } from '../lib/site-data'

afterEach(() => vi.unstubAllGlobals())

const rpc = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('https://quarn.xyz/mcp', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })

describe('/mcp proxy', () => {
  it('forwards body, key and client ip to the API and relays the answer', async () => {
    const fetchMock = vi.fn(async () => new Response('{"jsonrpc":"2.0","id":1,"result":{}}', { status: 200, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    // the first X-Forwarded-For entry is whatever the client sent; our proxy appends the real one last
    const res = await POST(rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, { authorization: 'Bearer qrn_x', 'x-forwarded-for': '6.6.6.6, 1.2.3.4', cookie: 'qrn_sess=secret' }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ jsonrpc: '2.0', id: 1, result: {} })
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toMatch(/\/mcp$/)
    const h = new Headers(init.headers)
    expect(h.get('authorization')).toBe('Bearer qrn_x')
    expect(h.get('x-forwarded-for')).toBe('1.2.3.4')
    expect(h.get('cookie')).toBeNull() // site session never leaks to the API
    expect(new TextDecoder().decode(init.body as ArrayBuffer)).toContain('tools/list')
  })

  it('passes 202 for notifications with no body', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 202 })))
    const res = await POST(rpc({ jsonrpc: '2.0', method: 'notifications/initialized' }))
    expect(res.status).toBe(202)
    expect(await res.text()).toBe('')
  })

  it('answers 503 as JSON-RPC when the API is down', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('fetch failed') }))
    const res = await POST(rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' }))
    expect(res.status).toBe(503)
    expect((await res.json()).error.code).toBe(-32000)
  })

  it('rejects bodies over 256 KB without calling the API', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const res = await POST(new Request('https://quarn.xyz/mcp', { method: 'POST', body: 'x'.repeat(256 * 1024 + 1) }))
    expect(res.status).toBe(413)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('GET and DELETE are 405 like the stateless API', async () => {
    for (const h of [GET, DELETE]) {
      const res = h()
      expect(res.status).toBe(405)
      expect(res.headers.get('allow')).toBe('POST')
    }
  })
})

describe('/connect.md', () => {
  it('is markdown with the endpoint and every client command', async () => {
    const res = connectMd()
    expect(res.headers.get('content-type')).toMatch(/text\/markdown/)
    const md = await res.text()
    expect(md).toContain(brand.mcpUrl)
    for (const c of connect.clients) {
      expect(md).toContain(`## ${c.id}`)
      expect(md).toContain(c.cmd)
    }
    expect(md).toMatch(/never guess it/i)
  })
})
