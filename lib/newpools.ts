/**
 * Newest pools on Elysium (GeckoTerminal) for the dashboard's "Pairs" tab, with logo, launchpad and socials.
 * Served stale-while-revalidate (fresh 20 s, an older copy up to 10 min while it refreshes) and kept warm by the
 * background warmer: each new pool's launchpad is traced on the chain, which is slow the first time.
 */
import { gtGet } from './gt'
import { montraMeta, proxied } from './montra'
import { padOf, socialsOf } from './launchpads'
import { launchpadOf } from './padchain'
import { swr, warm } from './swr'

async function build() {
  const j = JSON.parse(await gtGet('/networks/elysium/new_pools?page=1&include=base_token')) as { included?: { id: string; attributes: { image_url?: string | null; symbol?: string } }[]; data?: { attributes: { name: string; address: string; pool_created_at: string; reserve_in_usd: string; volume_usd?: { h24?: string } }; relationships?: { base_token?: { data?: { id: string } }; dex?: { data?: { id: string } } } }[] }
  const img = new Map((j.included ?? []).map((t) => [t.id, t.attributes.image_url && !t.attributes.image_url.includes('missing') ? t.attributes.image_url : null]))
  const data = (j.data ?? []).slice(0, 20).map((p) => ({
    image: (img.get(p.relationships?.base_token?.data?.id ?? '') ?? null) as string | null,
    name: p.attributes.name,
    pool: p.attributes.address,
    token: (p.relationships?.base_token?.data?.id ?? '').split('_').pop() ?? null,
    dex: p.relationships?.dex?.data?.id ?? null,
    createdAt: p.attributes.pool_created_at,
    liquidityUsd: Number(p.attributes.reserve_in_usd) || 0,
    volume24h: Number(p.attributes.volume_usd?.h24 ?? 0) || 0,
  }))
  // GeckoTerminal often has no logo yet for brand-new tokens: ask DexScreener for the rest (one batched call)
  const need = data.filter((d) => !d.image && d.token).map((d) => d.token!).slice(0, 30)
  if (need.length) {
    try {
      const ds = await fetch(`https://api.dexscreener.com/tokens/v1/elysium/${need.join(',')}`, { headers: { 'user-agent': 'quarn-dashboard' }, next: { revalidate: 60 }, signal: AbortSignal.timeout(6000) })
      const pairs = (await ds.json()) as { baseToken: { address: string }; info?: { imageUrl?: string } }[]
      const m = new Map((Array.isArray(pairs) ? pairs : []).filter((x) => x.info?.imageUrl).map((x) => [x.baseToken.address.toLowerCase(), x.info!.imageUrl!]))
      for (const d of data) if (!d.image && d.token) d.image = m.get(d.token.toLowerCase()) ?? null
    } catch { /* logos are optional */ }
  }
  // launchpad from the pool's dex; website / X / Telegram from DexScreener, else from Montra's token page
  const soc = await socialsOf(data.map((d) => d.token).filter(Boolean) as string[])
  return Promise.all(data.map(async (d) => {
    const s = d.token ? soc.get(d.token.toLowerCase()) : undefined
    const pad = d.dex === 'montra' || !d.token ? padOf(d.dex) : ((await launchpadOf(d.token).catch(() => null)) ?? padOf(d.dex))
    const m = d.token && (pad?.name === 'Montra' || !d.image || !(s?.website || s?.x)) ? await montraMeta(d.token) : null
    return { ...d, image: proxied(d.image ?? s?.image ?? m?.image ?? null), pad: pad ? { ...pad, icon: proxied(pad.icon) } : null,
      website: s?.website ?? m?.website ?? null, x: s?.x ?? m?.x ?? null, telegram: s?.telegram ?? m?.telegram ?? null }
  }))
}

const OPTS = { fresh: 20_000, maxStale: 10 * 60_000 }
export const newPools = () => swr('newpools', OPTS, build)
export const warmNewPools = () => warm('newpools', build)
