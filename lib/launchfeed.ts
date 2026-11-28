/**
 * The launch feed: launches from every Elysium launchpad with volume, split like BasedBot into new, stretch
 * (graduating) and migrated. Montra is the only one with a bonding curve. Ascend, Volta and Boxa coins trade in their
 * own pool from the first block, so for them migrated means a market cap past $40k (Ascend's own line), and their
 * progress is the way to it. Migration is a market-cap line, never volume. Each launchpad is read on its own: one
 * being down only drops its rows, and the feed fails only when every source does.
 *
 * Served stale-while-revalidate (fresh 20 s, an older copy up to 10 min while it refreshes) and kept warm by the
 * background warmer, so opening the dashboard never waits on four launchpads.
 */
import { montraLaunches, montraMeta, proxied, type Launch } from './montra'
import { ascendLaunches, boxaLaunches, voltaLaunches, type PadLaunch } from './pads-live'
import { MIGRATE_USD, padOf, socialsOf, type Socials } from './launchpads'
import { swr, warm } from './swr'

type Row = Launch & { pad: string; website?: string | null; x?: string | null; telegram?: string | null }

/** market cap from which a migrated coin counts as established and moves to the "$1M+" list */
export const TOP_USD = 1_000_000

async function build() {
  const sources: [string, () => Promise<Row[]>][] = [
    ['montra', async () => {
      const raw = await montraLaunches()
      // zero launches almost always means Montra changed its page, not that nothing launched
      if (!raw.length) { console.warn('[launches] Montra page parsed to 0 tokens: the page format may have changed'); throw new Error('montra unparsed') }
      return raw.map((l) => ({ ...l, pad: 'montra' }))
    }],
    ['ascend', ascendLaunches as () => Promise<PadLaunch[]>],
    ['volta', voltaLaunches as () => Promise<PadLaunch[]>],
    ['boxa', boxaLaunches as () => Promise<PadLaunch[]>],
  ]
  const got = await Promise.allSettled(sources.map(([, load]) => load()))
  const down = sources.filter((_, i) => got[i]!.status === 'rejected').map(([k]) => padOf(k)!.name)
  if (down.length === sources.length) throw new Error('every launchpad is unreachable')

  // the same token can only come from one launchpad, but keep the first seen just in case
  const seen = new Set<string>()
  const raw = got.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])).filter((l) => !seen.has(l.address) && seen.add(l.address))
  // socials: the launchpad's own links first, then DexScreener (30 tokens per call, in parallel), then Montra's page
  const soc = new Map<string, Socials & { image: string | null }>()
  const need = raw.filter((l) => !(l.website || l.x || l.telegram)).map((l) => l.address)
  const parts = await Promise.all(Array.from({ length: Math.ceil(need.length / 30) }, (_, i) => socialsOf(need.slice(i * 30, i * 30 + 30))))
  for (const p of parts) for (const [k, v] of p) soc.set(k, v)

  const all = await Promise.all(raw.map(async (l) => {
    const s = soc.get(l.address)
    const m = l.pad === 'montra' && !(s?.website || s?.x) ? await montraMeta(l.address) : null
    const pad = padOf(l.pad)!
    return {
      ...l, image: proxied(l.image ?? s?.image ?? null), pad: { ...pad, icon: proxied(pad.icon) },
      website: l.website ?? s?.website ?? m?.website ?? null, x: l.x ?? s?.x ?? m?.x ?? null, telegram: l.telegram ?? s?.telegram ?? m?.telegram ?? null,
    }
  }))
  const by = (s: string) => all.filter((l) => l.stage === s)
  // graduated (Montra) or past $40k (no curve), and only what still holds $40k
  const graduated = by('graduated').filter((l) => (l.marketCapUsd ?? 0) >= MIGRATE_USD)
  return {
    new: by('new').sort((a, b) => (b.launchedAt ?? 0) - (a.launchedAt ?? 0)),
    stretch: by('graduating').sort((a, b) => (b.progress ?? 0) - (a.progress ?? 0)),
    // migrated: coins that just crossed over, $40k up to $1M, the most recent first (graduation time, else launch)
    migrated: graduated.filter((l) => (l.marketCapUsd ?? 0) < TOP_USD).sort((a, b) => (b.graduatedAt ?? b.launchedAt ?? 0) - (a.graduatedAt ?? a.launchedAt ?? 0)),
    // established coins past $1M get their own list, biggest first, so they do not crowd out the fresh migrations
    top: graduated.filter((l) => (l.marketCapUsd ?? 0) >= TOP_USD).sort((a, b) => (b.marketCapUsd ?? 0) - (a.marketCapUsd ?? 0)),
    // launchpads that could not be read this time (their rows are missing, not empty)
    unavailable: down,
  }
}

export type Feed = Awaited<ReturnType<typeof build>>
const OPTS = { fresh: 20_000, maxStale: 10 * 60_000 }
export const launchFeed = () => swr('launchfeed', OPTS, build)
export const warmLaunchFeed = () => warm('launchfeed', build)
