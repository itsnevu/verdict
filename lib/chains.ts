export type ChainKey = string

export type Slugs = {
  gt?: string
  dexpaprika?: string
  dexscreener?: string
  goldrush?: string
  explorer?: string
}

// an empty slug skips that source for this chain only; it is not switched off globally
export const CHAINS: Record<ChainKey, Slugs> = {
  elysium: { gt: 'elysium', dexscreener: 'elysium', explorer: 'https://elysiumscan.com/api' },
  hyperevm: { gt: 'hyperevm', dexscreener: 'hyperevm' },
  // example of adding a chain: fill in the slug once a probe succeeds
  // ethereum: { gt: 'eth', dexscreener: 'ethereum', dexpaprika: 'ethereum', goldrush: 'eth-mainnet' },
  // base: { gt: 'base', dexscreener: 'base', dexpaprika: 'base', goldrush: 'base-mainnet' },
}

export function slugsOf(chain: ChainKey): Slugs | null {
  return CHAINS[chain] ?? null
}
