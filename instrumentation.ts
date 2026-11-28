export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { migrate } = await import('./lib/db/migrate')
    migrate()
    const { guardUpstreams } = await import('./lib/rpc/upstreams')
    const { live, dead } = await guardUpstreams()
    console.log('[rpc] upstreams verified on chain 99901:', live.length, live, '| failed:', dead)
    const { initMulticall } = await import('./lib/rpc/multicall')
    await initMulticall()
    // QUARN_BACKGROUND=0: a smoke-test instance (deploy checks a new build before switching) must not index or warm
    if (process.env.QUARN_BACKGROUND !== '0') {
      const { startTick } = await import('./scripts/tick')
      startTick()
      // keep the dashboard's first screen loaded (feed, first rows' facts, default charts): no visitor waits on a cold read
      const { startWarmer } = await import('./lib/warm')
      startWarmer()
    }
  }
}
