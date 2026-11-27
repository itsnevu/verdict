/**
 * Background warmer, started once per server process from instrumentation.ts. It keeps the dashboard's first screen
 * loaded so no visitor is the one who pays for a cold read: the launch feed, the facts for the rows shown first, and
 * the chart, markers and launchpad of the tokens every new dashboard opens on. Work runs one item at a time, so the
 * warmer itself never floods the public RPC.
 */
import { launchFeed, warmLaunchFeed } from './launchfeed'
import { warmNewPools } from './newpools'
import { tokenInfo } from './tokeninfo'
import { CHAIN_VIEW, chainChart } from './livechart'
import { marksFor } from './marks'
import { launchpadOf } from './padchain'
import { warmTool } from './server/toolcache'

/** The dashboard's default watchlist (components/dash/Dashboard.tsx DEFAULT_WATCH): KNTQ, e/acc, MONTRA. */
const DEFAULT_TOKENS = ['0xe45a355d9e9cad2ad85f2d03e3ee3102a036acf0', '0x8df4f39d592de2aaee15838b265c2392d19a4128', '0x063f7cc5339f92a5fd7baf3d22233044fda1f327']
/** rows whose facts are kept loaded: what a first screen shows of New and Stretch */
const ROWS = 16

const g = globalThis as unknown as { __warmer?: boolean }
const quiet = async (f: () => Promise<unknown>) => { try { await f() } catch { /* the next round tries again */ } }

async function feedRound() {
  await warmLaunchFeed()
  await warmNewPools()
  const f = await launchFeed().catch(() => null)
  if (!f) return
  for (const l of [...f.stretch, ...f.new].slice(0, ROWS)) await quiet(() => tokenInfo(l.address, { bornAt: l.launchedAt, creator: l.creator }))
}

async function chartRound() {
  // the widest on-chain view (15m bars, ~3 days) loads the swaps every other view of the same pool reuses
  for (const t of DEFAULT_TOKENS) {
    await quiet(() => chainChart(t, CHAIN_VIEW['15m']!, true))
    await quiet(() => marksFor(t))
  }
}

/**
 * The default watchlist's scores, kept in the dashboard tool cache: a cold scan can take far longer than anyone waits,
 * so a new dashboard shows the three scores the moment it opens. Same args as Dashboard's load(), so the keys match.
 */
async function scanRound() {
  for (const t of DEFAULT_TOKENS) await quiet(() => warmTool('quarn_scan_token', { address: t }))
}

export function startWarmer() {
  if (g.__warmer || process.env.QUARN_WARMER === '0') return
  g.__warmer = true
  let feedBusy = false, chartBusy = false, scanBusy = false
  const loop = (busy: () => boolean, set: (v: boolean) => void, round: () => Promise<void>) => async () => {
    if (busy()) return
    set(true)
    try { await round() } finally { set(false) }
  }
  const feed = loop(() => feedBusy, (v) => { feedBusy = v }, feedRound)
  const chart = loop(() => chartBusy, (v) => { chartBusy = v }, chartRound)
  const scan = loop(() => scanBusy, (v) => { scanBusy = v }, scanRound)
  // launchpads of the default tokens never change: read once
  void Promise.all(DEFAULT_TOKENS.map((t) => launchpadOf(t).catch(() => null)))
  void feed(); void chart(); void scan()
  setInterval(feed, 15_000).unref?.()
  setInterval(chart, 10_000).unref?.()
  // every 10 min, not every TTL: the tool cache serves a score up to 15 min old at once while it refreshes, and each
  // scan costs a unit of the site's own daily quota (500): 3 tokens x 144 rounds = 432 units a day at most
  setInterval(scan, 10 * 60_000).unref?.()
  console.log('[warm] keeping the launch feed, first rows and default charts loaded')
}
