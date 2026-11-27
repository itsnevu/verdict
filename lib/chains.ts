export type ChainKey = string

export type Slugs = {
  gt?: string
  dexpaprika?: string
  dexscreener?: string
  goldrush?: string
  explorer?: string
}

// slug kosong = sumber itu dilewati untuk chain ini, bukan dimatikan global
export const CHAINS: Record<ChainKey, Slugs> = {
  elysium: { gt: 'elysium', dexscreener: 'elysium', explorer: 'https://elysiumscan.com/api' },
  hyperevm: { gt: 'hyperevm', dexscreener: 'hyperevm' },
  // contoh penambahan, isi slug setelah probe berhasil:
  // ethereum: { gt: 'eth', dexscreener: 'ethereum', dexpaprika: 'ethereum', goldrush: 'eth-mainnet' },
  // base: { gt: 'base', dexscreener: 'base', dexpaprika: 'base', goldrush: 'base-mainnet' },
}

export function slugsOf(chain: ChainKey): Slugs | null {
  return CHAINS[chain] ?? null
}
