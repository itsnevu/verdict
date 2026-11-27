export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { migrate } = await import('./lib/db/migrate')
    migrate()
    const { guardUpstreams } = await import('./lib/rpc/upstreams')
    const { live, dead } = await guardUpstreams()
    console.log('[rpc] upstream terverifikasi chain 99901:', live.length, live, '| gagal:', dead)
    const { initMulticall } = await import('./lib/rpc/multicall')
    await initMulticall()
    const { startTick } = await import('./scripts/tick')
    startTick()
  }
}
