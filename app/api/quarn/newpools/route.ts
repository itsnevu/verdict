import { NextResponse } from 'next/server';
import { fail } from '@/lib/server/quarn';
import { gtGet } from '@/lib/gt';
import { montraMeta, proxied } from '@/lib/montra';
import { padOf, socialsOf } from '@/lib/launchpads';
import { launchpadOf } from '@/lib/padchain';

/** Newest pools on Elysium (GeckoTerminal), for the dashboard's live "new pairs" list. */
export async function GET() {
  try {
    const j = JSON.parse(await gtGet('/networks/elysium/new_pools?page=1&include=base_token')) as { included?: { id: string; attributes: { image_url?: string | null; symbol?: string } }[]; data?: { attributes: { name: string; address: string; pool_created_at: string; reserve_in_usd: string; volume_usd?: { h24?: string } }; relationships?: { base_token?: { data?: { id: string } }; dex?: { data?: { id: string } } } }[] };
    const img = new Map((j.included ?? []).map((t) => [t.id, t.attributes.image_url && !t.attributes.image_url.includes('missing') ? t.attributes.image_url : null]));
    const data = (j.data ?? []).slice(0, 12).map((p) => ({
      image: (img.get(p.relationships?.base_token?.data?.id ?? '') ?? null) as string | null,
      name: p.attributes.name,
      pool: p.attributes.address,
      token: (p.relationships?.base_token?.data?.id ?? '').split('_').pop() ?? null,
      dex: p.relationships?.dex?.data?.id ?? null,
      createdAt: p.attributes.pool_created_at,
      liquidityUsd: Number(p.attributes.reserve_in_usd) || 0,
      volume24h: Number(p.attributes.volume_usd?.h24 ?? 0) || 0,
    }));
    // GeckoTerminal often has no logo yet for brand-new tokens: ask DexScreener for the rest (one batched call)
    const need = data.filter((d) => !d.image && d.token).map((d) => d.token!).slice(0, 30);
    if (need.length) {
      try {
        const ds = await fetch(`https://api.dexscreener.com/tokens/v1/elysium/${need.join(',')}`, { headers: { 'user-agent': 'quarn-dashboard' }, next: { revalidate: 60 }, signal: AbortSignal.timeout(6000) });
        const pairs = (await ds.json()) as { baseToken: { address: string }; info?: { imageUrl?: string } }[];
        const m = new Map((Array.isArray(pairs) ? pairs : []).filter((x) => x.info?.imageUrl).map((x) => [x.baseToken.address.toLowerCase(), x.info!.imageUrl!]));
        for (const d of data) if (!d.image && d.token) d.image = m.get(d.token.toLowerCase()) ?? null;
      } catch { /* logos are optional */ }
    }
    // launchpad from the pool's dex; website / X / Telegram from DexScreener, else from Montra's token page
    const soc = await socialsOf(data.map((d) => d.token).filter(Boolean) as string[]);
    const out = await Promise.all(data.map(async (d) => {
      const s = d.token ? soc.get(d.token.toLowerCase()) : undefined;
      const pad = d.dex === 'montra' || !d.token ? padOf(d.dex) : ((await launchpadOf(d.token).catch(() => null)) ?? padOf(d.dex));
      const m = d.token && (pad?.name === 'Montra' || !d.image || !(s?.website || s?.x)) ? await montraMeta(d.token) : null;
      return { ...d, image: proxied(d.image ?? s?.image ?? m?.image ?? null), pad: pad ? { ...pad, icon: proxied(pad.icon) } : null,
        website: s?.website ?? m?.website ?? null, x: s?.x ?? m?.x ?? null, telegram: s?.telegram ?? m?.telegram ?? null };
    }));
    return NextResponse.json({ data: out }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return fail(503, 'MARKET_UNAVAILABLE', 'new pairs are not reachable right now');
  }
}
