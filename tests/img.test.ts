import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('node:dns/promises', () => ({ lookup: async () => [{ address: '93.184.216.34', family: 4 }] }))
vi.mock('@/lib/server/ratelimit', () => ({ limit: async () => null }))

const realFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = realFetch })

/** 10 MB streamed in 64 KB chunks, no content-length header */
function bigStream() {
  let sent = 0
  return new ReadableStream<Uint8Array>({
    pull(c) { if (sent >= 10 * 1024 * 1024) return c.close(); sent += 65536; c.enqueue(new Uint8Array(65536)) },
  })
}

describe('image proxy size cap', () => {
  it('rejects a 10 MB body without content-length with 413 in under 7 s', async () => {
    globalThis.fetch = (async () => new Response(bigStream(), { status: 200, headers: { 'content-type': 'image/png' } })) as typeof fetch
    const { GET } = await import('../app/api/quarn/img/route')
    const t = Date.now()
    const res = await GET(new Request('http://local/api/quarn/img?u=' + encodeURIComponent('https://example-logo-host.com/big.png')))
    expect(res.status).toBe(413)
    expect(Date.now() - t).toBeLessThan(7000)
  })
  it('refuses redirects', async () => {
    globalThis.fetch = (async () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/' } })) as typeof fetch
    const { GET } = await import('../app/api/quarn/img/route')
    const res = await GET(new Request('http://local/api/quarn/img?u=' + encodeURIComponent('https://example-logo-host.com/redir.png')))
    expect(res.status).toBe(400)
  })
})
