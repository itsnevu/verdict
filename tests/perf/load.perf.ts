/**
 * Dashboard load audit: every route the signed-in dashboard calls, run against the REAL upstreams (Elysium RPC,
 * DexScreener, GeckoTerminal, launchpad indexers, the Quarn API on QUARN_API_URL). Cookies are mocked (no login
 * needed); nothing else is. Run: npm run perf. Prints a table: cold, warm, payload size, and the first-paint wave
 * fired in parallel the way the browser does it.
 */
import { describe, it, vi } from 'vitest'

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (n: string) => (n === 'quarn_session' ? { value: 'perf-audit' } : undefined) }),
  headers: async () => new Headers({ 'x-forwarded-for': '127.0.0.1' }),
}))

const WATCH = ['0xe45a355d9e9cad2ad85f2d03e3ee3102a036acf0', '0x8df4f39d592de2aaee15838b265c2392d19a4128', '0x063f7cc5339f92a5fd7baf3d22233044fda1f327']
const SEL = WATCH[0]!
const WALLET = '0x9fa68ade161be3e3a6bc319fcb87e02b78045ee2' // a real Elysium wallet with tokens (e/acc's creator)
const ORIGIN = 'http://localhost:3010'

type Call = { name: string; run: () => Promise<Response> }
const P = (addr: string) => ({ params: Promise.resolve({ addr }) })
const req = (path: string, init?: RequestInit) => new Request(`${ORIGIN}${path}`, { ...init, headers: { origin: ORIGIN, host: 'localhost:3010', ...(init?.headers ?? {}) } })
const tool = async (name: string, args: Record<string, unknown>) => {
  const { POST } = await import('../../app/api/quarn/dash/[name]/route')
  return POST(req(`/api/quarn/dash/${name}`, { method: 'POST', body: JSON.stringify(args), headers: { 'content-type': 'application/json' } }), { params: Promise.resolve({ name }) })
}

async function time(c: Call) {
  const t = performance.now()
  try {
    const r = await c.run()
    const body = await r.text()
    return { ms: performance.now() - t, status: r.status, kb: body.length / 1024 }
  } catch (e) {
    return { ms: performance.now() - t, status: 0, kb: 0, err: (e as Error).message.slice(0, 60) }
  }
}

describe('dashboard load audit (live)', () => {
  it('measures every route cold, warm and in the first-paint wave', async () => {
    // PERF_WARM=1: start the server's background warmer and give it time first, i.e. a visitor arriving at a server
    // that has been up a while (the normal case); without it, the very first visitor after a deploy
    if (process.env.PERF_WARM) {
      const { startWarmer } = await import('../../lib/warm')
      startWarmer()
      await new Promise((s) => setTimeout(s, Number(process.env.PERF_WARM_MS ?? 45_000)))
    }
    const r = {
      market: (await import('../../app/api/quarn/market/[addr]/route')).GET,
      pad: (await import('../../app/api/quarn/pad/[addr]/route')).GET,
      history: (await import('../../app/api/quarn/history/[addr]/route')).GET,
      live: (await import('../../app/api/quarn/live/[addr]/route')).GET,
      newpools: (await import('../../app/api/quarn/newpools/route')).GET,
      launches: (await import('../../app/api/quarn/launches/route')).GET,
      prices: (await import('../../app/api/quarn/prices/route')).GET,
      tokeninfo: (await import('../../app/api/quarn/tokeninfo/[addr]/route')).GET,
      paid: (await import('../../app/api/quarn/paid/route')).GET,
      block: (await import('../../app/api/quarn/block/route')).GET,
      native: (await import('../../app/api/quarn/native/route')).GET,
      tokprices: (await import('../../app/api/quarn/tokprices/route')).GET,
      marks: (await import('../../app/api/quarn/marks/[addr]/route')).GET,
    }
    // launch rows the feed shows first, for the per-row facts fan-out
    const feed = (await (await r.launches()).json()) as { data?: { new: { address: string; launchedAt: number | null; creator: string | null }[] } }
    const rows = (feed.data?.new ?? []).slice(0, 12)

    const calls: Call[] = [
      { name: 'block (status bar)', run: () => r.block() },
      { name: 'prices (status bar)', run: () => r.prices() },
      ...WATCH.map((a, i) => ({ name: `market ${i + 1}/3`, run: () => r.market(req(`/api/quarn/market/${a}`), P(a)) })),
      ...WATCH.map((a, i) => ({ name: `scan tool ${i + 1}/3`, run: () => tool('quarn_scan_token', { address: a }) })),
      ...WATCH.map((a, i) => ({ name: `pad ${i + 1}/3`, run: () => r.pad(req(`/api/quarn/pad/${a}?v=2`), P(a)) })),
      { name: 'history (score chart)', run: () => r.history(req(`/api/quarn/history/${SEL}?hours=24`), P(SEL)) },
      { name: 'live (candles+trades)', run: () => r.live(req(`/api/quarn/live/${SEL}?tf=15m`), P(SEL)) },
      { name: 'marks (chart markers)', run: () => r.marks(req(`/api/quarn/marks/${SEL}`), P(SEL)) },
      { name: 'newpools (Pairs tab)', run: () => r.newpools() },
      { name: 'launches (feed)', run: () => r.launches() },
      { name: 'paid (DEX Paid poll)', run: () => r.paid(req(`/api/quarn/paid?tokens=${rows.map((x) => x.address).join(',')}`)) },
      ...rows.map((l, i) => ({ name: `tokeninfo row ${i + 1}/${rows.length}`, run: () => r.tokeninfo(req(`/api/quarn/tokeninfo/${l.address}?${new URLSearchParams({ ...(l.launchedAt ? { born: String(l.launchedAt) } : {}), ...(l.creator ? { creator: l.creator } : {}) })}`), P(l.address)) })),
      { name: 'approvals tool', run: () => tool('quarn_wallet_approvals', { wallet: WALLET }) },
      { name: 'holdings tool', run: () => tool('quarn_wallet_holdings', { wallet: WALLET }) },
      { name: 'native balance', run: () => r.native(req(`/api/quarn/native?address=${WALLET}`)) },
      { name: 'tokprices', run: () => r.tokprices(req(`/api/quarn/tokprices?tokens=${WATCH.join(',')}`)) },
    ]

    // 1) the first-paint wave, all at once like the browser (cold caches); PERF_SOLO=1 runs them one by one instead,
    //    which shows each route's own latency without the crowd
    const t0 = performance.now()
    const wave = process.env.PERF_SOLO
      ? await calls.reduce(async (acc, c) => [...(await acc), { c, res: await time(c) }], Promise.resolve([] as { c: Call; res: Awaited<ReturnType<typeof time>> }[]))
      : await Promise.all(calls.map(async (c) => ({ c, res: await time(c) })))
    const waveMs = performance.now() - t0
    // 2) the same calls again, one at a time (warm caches)
    const warm = new Map<string, Awaited<ReturnType<typeof time>>>()
    for (const c of calls) warm.set(c.name, await time(c))

    const pad = (s: string, n: number) => (s.length >= n ? s.slice(0, n) : s + ' '.repeat(n - s.length))
    const fmt = (ms: number) => `${(ms / 1000).toFixed(2)}s`
    const lines = ['route                      cold(wave)  warm    status  KB', '-'.repeat(62)]
    for (const { c, res } of [...wave].sort((a, b) => b.res.ms - a.res.ms)) {
      const w = warm.get(c.name)!
      lines.push(`${pad(c.name, 26)} ${pad(fmt(res.ms), 11)} ${pad(fmt(w.ms), 7)} ${pad(String(res.status), 7)} ${res.kb.toFixed(1)}${res.err ? `  ERR ${res.err}` : ''}`)
    }
    const rowsMs = wave.filter((x) => x.c.name.startsWith('tokeninfo')).map((x) => x.res.ms)
    lines.push('-'.repeat(62), `first-paint wave: ${calls.length} requests, all done in ${fmt(waveMs)}`,
      `launch feed facts: ${rowsMs.length} rows, slowest ${fmt(Math.max(...rowsMs))}, median ${fmt(rowsMs.sort((a, b) => a - b)[Math.floor(rowsMs.length / 2)] ?? 0)}`)
    console.log('\n' + lines.join('\n') + '\n')
  }, 300_000)
})
