import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { bestPrices, type DsPair } from '../lib/tokprices'

// a real DexScreener answer for WHYPE, VOLTA, KNTQ and USDC on Elysium, recorded 28 Nov 2026
const pairs = JSON.parse(readFileSync(new URL('./fixtures/dexscreener-elysium-2026-11-28.json', import.meta.url), 'utf8')) as DsPair[]
const WHYPE = '0xba876237b0f021a6c6d852d6c26e107997cc5e81'
const KNTQ = '0xe45a355d9e9cad2ad85f2d03e3ee3102a036acf0'

describe('bestPrices', () => {
  it('prices a token that only appears as the quote (WHYPE) from its deepest pair', () => {
    const p = bestPrices(pairs, new Set([WHYPE]))
    expect(Object.keys(p)).toEqual([WHYPE]) // the base tokens of those pairs were not asked for, so they are not priced
    expect(p[WHYPE]!.priceUsd).toBeGreaterThan(40)
    expect(p[WHYPE]!.priceUsd).toBeLessThan(120) // HYPE was ≈ $64 that day
    expect(p[WHYPE]!.image).toBeNull() // a quote never borrows the base token's logo
  })
  it('prices a base token straight from priceUsd, keeping the deepest pool', () => {
    const p = bestPrices(pairs, new Set([KNTQ]))
    const deepest = pairs.filter((x) => x.baseToken.address.toLowerCase() === KNTQ).sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0]!
    expect(p[KNTQ]).toMatchObject({ priceUsd: Number(deepest.priceUsd), liquidityUsd: deepest.liquidity!.usd })
  })
  it('skips pairs with no usable price', () => {
    const bad: DsPair[] = [{ baseToken: { address: KNTQ }, priceUsd: '0' }, { baseToken: { address: '0x' + '1'.repeat(40) }, quoteToken: { address: WHYPE }, priceUsd: '1', priceNative: '0' }]
    expect(bestPrices(bad, new Set([KNTQ, WHYPE]))).toEqual({})
  })
})
