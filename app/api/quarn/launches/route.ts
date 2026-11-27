import { NextResponse } from 'next/server';
import { fail } from '@/lib/server/quarn';
import { montraLaunches, montraMeta, proxied } from '@/lib/montra';
import { padOf, socialsOf } from '@/lib/launchpads';

export const dynamic = 'force-dynamic';

/** Montra launches split like BasedBot: new, stretch (graduating) and migrated (graduated). */
export async function GET() {
  try {
    const raw = await montraLaunches();
    // zero launches almost always means Montra changed its page, not that nothing launched
    if (!raw.length) {
      console.warn('[launches] Montra page parsed to 0 tokens: the page format may have changed');
      return fail(503, 'LAUNCHES_UNPARSED', 'Launch data from Montra could not be read right now');
    }
    const soc = await socialsOf(raw.map((l) => l.address));
    const pad = padOf('montra')!;
    const all = await Promise.all(raw.map(async (l) => {
      const s = soc.get(l.address);
      const m = s?.website || s?.x ? null : await montraMeta(l.address);
      return { ...l, image: proxied(l.image), pad: { ...pad, icon: proxied(pad.icon) }, website: s?.website ?? m?.website ?? null, x: s?.x ?? m?.x ?? null, telegram: s?.telegram ?? m?.telegram ?? null };
    }));
    const by = (s: string) => all.filter((l) => l.stage === s);
    return NextResponse.json({
      data: {
        new: by('new').sort((a, b) => (b.launchedAt ?? 0) - (a.launchedAt ?? 0)),
        stretch: by('graduating').sort((a, b) => b.progress - a.progress),
        migrated: by('graduated').sort((a, b) => (b.graduatedAt ?? b.launchedAt ?? 0) - (a.graduatedAt ?? a.launchedAt ?? 0)),
      },
    }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return fail(503, 'LAUNCHES_UNAVAILABLE', 'Montra launches are not reachable right now');
  }
}
