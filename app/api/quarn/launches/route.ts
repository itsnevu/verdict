import { NextResponse } from 'next/server';
import { fail } from '@/lib/server/quarn';
import { montraLaunches, montraMeta, proxied, type Launch } from '@/lib/montra';
import { ascendLaunches, boxaLaunches, voltaLaunches, type PadLaunch } from '@/lib/pads-live';
import { MIGRATE_USD, padOf, socialsOf, type Socials } from '@/lib/launchpads';

export const dynamic = 'force-dynamic';

type Row = Launch & { pad: string; website?: string | null; x?: string | null; telegram?: string | null };

/**
 * Launches from every Elysium launchpad with volume, split like BasedBot: new, stretch (graduating) and migrated.
 * Montra is the only one with a bonding curve. Ascend, Volta and Boxa coins trade in their own pool from the first
 * block, so for them migrated means a market cap past $40k (Ascend's own line), and their progress is the way to
 * it. Migration is a market-cap line, never volume. Each launchpad is read on its own: one being down only
 * drops its rows, and the list fails only when every source does.
 */
export async function GET() {
  const sources: [string, () => Promise<Row[]>][] = [
    ['montra', async () => {
      const raw = await montraLaunches();
      // zero launches almost always means Montra changed its page, not that nothing launched
      if (!raw.length) { console.warn('[launches] Montra page parsed to 0 tokens: the page format may have changed'); throw new Error('montra unparsed'); }
      return raw.map((l) => ({ ...l, pad: 'montra' }));
    }],
    ['ascend', ascendLaunches as () => Promise<PadLaunch[]>],
    ['volta', voltaLaunches as () => Promise<PadLaunch[]>],
    ['boxa', boxaLaunches as () => Promise<PadLaunch[]>],
  ];
  const got = await Promise.allSettled(sources.map(([, load]) => load()));
  const down = sources.filter((_, i) => got[i]!.status === 'rejected').map(([k]) => padOf(k)!.name);
  if (down.length === sources.length) return fail(503, 'LAUNCHES_UNAVAILABLE', 'Launch data is not reachable right now');

  // the same token can only come from one launchpad, but keep the first seen just in case
  const seen = new Set<string>();
  const raw = got.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])).filter((l) => !seen.has(l.address) && seen.add(l.address));
  // socials: the launchpad's own links first, then DexScreener (30 tokens per call), then Montra's token page
  const soc = new Map<string, Socials & { image: string | null }>();
  const need = raw.filter((l) => !(l.website || l.x || l.telegram)).map((l) => l.address);
  for (let i = 0; i < need.length; i += 30) for (const [k, v] of await socialsOf(need.slice(i, i + 30))) soc.set(k, v);

  const all = await Promise.all(raw.map(async (l) => {
    const s = soc.get(l.address);
    const m = l.pad === 'montra' && !(s?.website || s?.x) ? await montraMeta(l.address) : null;
    const pad = padOf(l.pad)!;
    return {
      ...l, image: proxied(l.image ?? s?.image ?? null), pad: { ...pad, icon: proxied(pad.icon) },
      website: l.website ?? s?.website ?? m?.website ?? null, x: l.x ?? s?.x ?? m?.x ?? null, telegram: l.telegram ?? s?.telegram ?? m?.telegram ?? null,
    };
  }));
  const by = (s: string) => all.filter((l) => l.stage === s);
  return NextResponse.json({
    data: {
      new: by('new').sort((a, b) => (b.launchedAt ?? 0) - (a.launchedAt ?? 0)),
      stretch: by('graduating').sort((a, b) => (b.progress ?? 0) - (a.progress ?? 0)),
      // migrated: graduated (Montra) or past $40k (no curve), and only what still holds $40k, biggest first
      migrated: by('graduated').filter((l) => (l.marketCapUsd ?? 0) >= MIGRATE_USD).sort((a, b) => (b.marketCapUsd ?? 0) - (a.marketCapUsd ?? 0)),
      // launchpads that could not be read this time (their rows are missing, not empty)
      unavailable: down,
    },
  }, { headers: { 'cache-control': 'no-store' } });
}
