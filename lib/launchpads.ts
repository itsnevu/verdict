/** Launchpads and DEXes on Elysium, keyed by the GeckoTerminal dex id that created the pool. */
const UNI = 'https://coin-images.coingecko.com/coins/images/12504/large/uni.jpg'
export type Pad = { name: string; short: string; color: string; icon: string | null }

const PADS: { match: RegExp; pad: Pad }[] = [
  { match: /^montra/, pad: { name: 'Montra', short: 'M', color: '#E8E2D0', icon: 'https://montramarkets.xyz/icon.svg' } },
  { match: /^ascend/, pad: { name: 'Ascend', short: 'As', color: '#F2EFE6', icon: 'https://ascendlaunch.xyz/brand/favicon-32.png' } },
  { match: /^volta/, pad: { name: 'Volta', short: 'V', color: '#7FE0C2', icon: 'https://www.volta.family/brand/medallion.webp' } },
  { match: /^boxa/, pad: { name: 'Boxa', short: 'B', color: '#F5B33F', icon: 'https://boxa.club/favicon-32.png' } },
  { match: /^eleos/, pad: { name: 'Eleos', short: 'E', color: '#C9B6FF', icon: null } },
  { match: /^kleos/, pad: { name: 'Kleos', short: 'K', color: '#C9A15B', icon: null } },
  { match: /^agora/, pad: { name: 'Agora', short: 'A', color: '#7FB2FF', icon: null } },
  { match: /^aero/, pad: { name: 'Aerodrome', short: 'Ae', color: '#3B82F6', icon: null } },
  { match: /^ramses/, pad: { name: 'Ramses', short: 'R', color: '#F5B33F', icon: null } },
  { match: /^uniswap-v4/, pad: { name: 'Uniswap v4', short: 'U4', color: '#FF007A', icon: UNI } },
  { match: /^uniswap-v3/, pad: { name: 'Uniswap v3', short: 'U3', color: '#FF007A', icon: UNI } },
  { match: /^uniswap/, pad: { name: 'Uniswap v2', short: 'U2', color: '#FF007A', icon: UNI } },
]

export function padOf(dexId: string | null | undefined): Pad | null {
  if (!dexId) return null
  const hit = PADS.find((p) => p.match.test(dexId))
  return hit ? hit.pad : { name: dexId.replace(/-elysium$/, ''), short: dexId[0]!.toUpperCase(), color: '#8A8FA0', icon: null }
}

/**
 * "Good to know" facts about a launch, only when the launchpad's own indexer states them (never guessed):
 * creator sold (warn when the creator bought 10%+ at launch), community takeover, price support that has bought,
 * and where the creator's fee share goes (buys back, pays holders).
 */
export type Know = { key: 'creator-sold' | 'cto' | 'price-support' | 'buys-back' | 'pays-holders'; label: string; tip: string; warn?: boolean }

/** market cap at which a launch without a bonding curve counts as migrated (Ascend's own $40k line) */
export const MIGRATE_USD = 40_000

export type Socials ={ website: string | null; x: string | null; telegram: string | null }

/** Website / X / Telegram for up to 30 Elysium tokens in one DexScreener call. */
export async function socialsOf(tokens: string[]): Promise<Map<string, Socials & { image: string | null }>> {
  const out = new Map<string, Socials & { image: string | null }>()
  const list = [...new Set(tokens.map((t) => t.toLowerCase()))].slice(0, 30)
  if (!list.length) return out
  try {
    const r = await fetch(`https://api.dexscreener.com/tokens/v1/elysium/${list.join(',')}`, { headers: { 'user-agent': 'quarn-dashboard' }, next: { revalidate: 60 }, signal: AbortSignal.timeout(8000) })
    const pairs = (await r.json()) as { baseToken: { address: string }; info?: { imageUrl?: string; websites?: { url: string }[]; socials?: { type: string; url: string }[] } }[]
    for (const p of Array.isArray(pairs) ? pairs : []) {
      const a = p.baseToken.address.toLowerCase()
      const prev = out.get(a)
      const s = p.info?.socials ?? []
      out.set(a, {
        website: prev?.website ?? p.info?.websites?.[0]?.url ?? null,
        x: prev?.x ?? s.find((x) => x.type === 'twitter' || x.type === 'x')?.url ?? null,
        telegram: prev?.telegram ?? s.find((x) => x.type === 'telegram')?.url ?? null,
        image: prev?.image ?? p.info?.imageUrl ?? null,
      })
    }
  } catch { /* links are optional */ }
  return out
}
