import { describe, expect, it } from 'vitest'
import { ascendFees, ipfsUrl, parseAscend, parseBoxa, parseRates, parseVolta, voltaFees, type AscendPool, type BoxaToken, type VoltaToken } from '../lib/pads-live'
import { montraFees } from '../lib/montra'
import { knownFactory } from '../lib/padchain'
import { padOf } from '../lib/launchpads'

// records copied from each launchpad's live indexer on 27 Nov 2026 (only the fields the parsers read)
const rates = parseRates({ quotes: [
  { quote: '0xba876237b0f021a6c6d852d6c26e107997cc5e81', quote_usd: 63.754 }, // WHYPE
  { quote: '0xe45a355d9e9cad2ad85f2d03e3ee3102a036acf0', quote_usd: 0.19386 }, // KNTQ
  { quote: '0xc03449cd7633b2fbe33c3b9ab49e7420f32b0b83', quote_usd: null },
] })

const cloak: AscendPool = {
  token: '0xd6e62b3522ffbf421d55ccab7ca0bd416a3c0281', name: 'Cloak', symbol: 'Cloak', image: 'ipfs://bafkreie46zm7qvml6jprsght5pz6qurqfgmeohc35qpqtcavkfbhezzxzm',
  launched_at: 1795804969, mcap: 47.88006168775826, volume_24h: 29.968450612942984, quote_usd: 63.9035, holders: 2, base_fee_pips: 10000,
  creator: '0x5cb7d63422bd20453d57997993a3b9ad38061dec', launch_creator: '0x5cb7d63422bd20453d57997993a3b9ad38061dec',
  website: null, twitter: 'eacc_coin', telegram: null,
}
const volta = (o: Partial<VoltaToken>): VoltaToken => ({
  token: '0x0f79931689af199e7cf868ed1107bba2c83c68f7', name: 'Volta', symbol: 'VOLTA', tokenUri: 'ipfs://QmajjvuboTSHAxinPVLPBHze3E3xqPG4FiRMxvykDy1pgL',
  quote: '0x0000000000000000000000000000000000000000', creator: null, createdAt: 1793700041, price: 0.000008391589546570402,
  marketCap: 8391.589546570402, volume24h: 2207.5205110381403, holders: 2982, swapFee: 200, ...o,
})
const stack = volta({ token: '0xeb20621df46af1e7a5ce97a1873505ae0ada5d3a', name: 'SafeStackAI', symbol: 'STACK', tokenUri: 'ipfs://QmQN3FYwyzzrNT5pEL1oCsNKrhHDexHKpcocB8JMSo2GpB', createdAt: 1795804938, creator: '0x0fd5c6c9b4c4c2e13dd83a3173668b0269727f26', swapFee: 300, holders: 2, marketCap: 40.04955170909381, price: 4.004955170909381e-8 })
const sent = volta({ token: '0xa713a15b85cab304f9e2fbc649440b5e3ab8a8d4', name: 'Sent.family', symbol: 'SENT', quote: '0x0f79931689af199e7cf868ed1107bba2c83c68f7', createdAt: 1794500000, marketCap: 103028976.43, price: 0.103, holders: 254 })

describe('Ascend', () => {
  it('turns a pool into a launch priced in USD through its pair asset', () => {
    const [l] = parseAscend([cloak])
    expect(l).toMatchObject({ pad: 'ascend', address: cloak.token, symbol: 'Cloak', stage: 'new', curve: false, know: [], holders: 2, taxPct: 1, launchedAt: 1795804969000, x: 'https://x.com/eacc_coin', website: null })
    expect(l!.marketCapUsd).toBeCloseTo(47.88 * 63.9035, 1)
    expect(l!.image).toBe('https://ipfs.filebase.io/ipfs/bafkreie46zm7qvml6jprsght5pz6qurqfgmeohc35qpqtcavkfbhezzxzm')
  })
  it('reads "Good to know" from the same fields as Ascend (e/acc and PNTH records, 27 Nov 2026)', () => {
    // e/acc: creator sold after a 7.7% first buy, price support bought 172 times, creator fee buys back
    const eacc = { ...cloak, symbol: 'e/acc', mcap: 42805.07747586009, quote_usd: 63.9035, launch_creator_sold: 1, dev_buy_tokens: '77428453021789986839243191', total_supply: '1000000000000000000000000000', eco_recycles: 172, seat_buyback_bps: 10000, seat_holder_bps: 0, cto_receiver: null }
    const [l] = parseAscend([eacc])
    expect(l!.know!.map((k) => k.label)).toEqual(['Creator sold', 'Price support', 'Buys back'])
    expect(l!.know![0]!.warn).toBe(false)
    expect(l).toMatchObject({ stage: 'graduated', progress: 100 }) // ≈ $2.7M market cap: migrated
    // PNTH: the creator bought 33% at launch and sold, so the pill turns red; a takeover shows when Ascend records one
    const [p] = parseAscend([{ ...cloak, launch_creator_sold: 1, dev_buy_tokens: '333000000000000000000000000', total_supply: '1000000000000000000000000000', cto_receiver: '0x' + '22'.repeat(20), seat_holder_bps: 20000 }])
    expect(p!.know!.map((k) => [k.label, !!k.warn])).toEqual([['Creator sold', true], ['Community takeover', false], ['Pays holders', false]])
    expect(p!.know![0]!.tip).toMatch(/33% of the supply/)
  })
  it('counts as migrated only from $40k market cap, with progress toward it', () => {
    const at = (usd: number) => parseAscend([{ ...cloak, mcap: usd / 50, quote_usd: 50 }])[0]!
    expect(at(39_999)).toMatchObject({ stage: 'new' })
    expect(at(39_999).progress).toBeCloseTo(99.9975, 3)
    expect(at(40_000)).toMatchObject({ stage: 'graduated', progress: 100 })
    expect(parseAscend([{ ...cloak, quote_usd: null }])[0]).toMatchObject({ stage: 'new', progress: null, marketCapUsd: null })
  })
  it('drops bad addresses and unsafe links', () => {
    expect(parseAscend([{ ...cloak, token: 'nope' }])).toEqual([])
    expect(parseAscend([{ ...cloak, twitter: 'javascript:alert(1)', website: 'javascript:x' }])[0]).toMatchObject({ x: null, website: null })
  })
})

describe('Volta', () => {
  it('prices a HYPE pair and a pair quoted in another Volta token, newest first', () => {
    const list = parseVolta([sent, volta({}), stack], rates)
    expect(list.map((l) => l.symbol)).toEqual(['STACK', 'SENT', 'VOLTA'])
    const by = Object.fromEntries(list.map((l) => [l.symbol, l]))
    expect(by.STACK).toMatchObject({ pad: 'volta', taxPct: 3, holders: 2, stage: 'new', launchedAt: 1795804938000 })
    expect(by.VOLTA).toMatchObject({ stage: 'graduated', progress: 100, curve: false }) // past $40k: migrated
    expect(by.VOLTA!.marketCapUsd).toBeCloseTo(8391.59 * 63.754, 0) // ≈ $535K, what volta.family shows
    // SENT is paired with VOLTA: USD = cap in VOLTA × VOLTA price in HYPE × HYPE in USD
    expect(by.SENT!.marketCapUsd).toBeCloseTo(103028976.43 * 0.000008391589546570402 * 63.754, -2)
  })
  it('keeps older tokens only when they are past $40k, and shows where fees go', () => {
    const old = (sym: string, cap: number) => volta({ token: '0x' + sym.charCodeAt(0).toString(16).padStart(40, '0'), symbol: sym, createdAt: 1700000000, marketCap: cap / 63.754, split: { creator: 0, buyback: 10000, holders: 0 } })
    const fresh = Array.from({ length: 25 }, (_, i) => volta({ token: '0x' + (i + 1).toString(16).padStart(40, 'f'), symbol: `N${i}`, createdAt: 1795800000 + i, marketCap: 1 }))
    const list = parseVolta([...fresh, old('B', 50_000), old('S', 10_000)], rates)
    expect(list).toHaveLength(26) // 25 newest + B; S is old and small
    expect(list.find((l) => l.symbol === 'B')).toMatchObject({ stage: 'graduated', know: [{ key: 'buys-back' }] })
  })
  it('leaves USD empty when the pair asset has no price', () => {
    expect(parseVolta([volta({ quote: '0x1111111111111111111111111111111111111111' })], rates)[0]!.marketCapUsd).toBeNull()
  })
})

describe('Boxa', () => {
  const pepe: BoxaToken = { address: '0xe3fb268f3d053e881a94a2eb383aac140f38ee16', name: 'Pepe', symbol: 'PEPE', launchpad: 'boxa', creator: '0xd63558466279a4a0a503400032a251053a6c28e6', createdAt: 1795795853, marketImage: 'https://stokx.b-cdn.net/tokens/afef13df-0629-499e-989e-27a65ab3f1ac.jpg', holders: 0, priceHype: 3.00882e-8, volume24hHype: 0.0792, marketCapEstimateHype: 30.0882 }
  it('keeps only Boxa launches and treats 0 holders as not indexed yet', () => {
    const list = parseBoxa([pepe, { ...pepe, address: '0x' + '12'.repeat(20), launchpad: 'montra' }], 63.9)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ pad: 'boxa', symbol: 'PEPE', holders: null, image: pepe.marketImage, stage: 'new' })
    expect(list[0]!.marketCapUsd).toBeCloseTo(30.0882 * 63.9, 3)
  })
})

describe('launchpad labels from the chain', () => {
  it('names the factories each launch transaction calls', () => {
    expect(knownFactory('0x3AB88DDC3CF2A012AF88B60828EDB4553697E5DC')?.name).toBe('Volta') // was mislabeled Uniswap v4
    expect(knownFactory('0x63f6a8a8d0257c0363251a50cde8a8b1046e4d19')?.name).toBe('Ascend')
    expect(knownFactory('0xbdb8d64452191041c4daa3ad0f64be4380fea0b1')?.name).toBe('Ascend')
    expect(knownFactory('0xf3bae49a2019ab9dcfd43fe7b11c6f01340209c5')?.name).toBe('Boxa')
    expect(knownFactory('0x38d3ef3a06d18fa3286fb5deafe611be725fcd15')?.name).toBe('Montra')
    expect(knownFactory('0x' + '00'.repeat(20))).toBeNull()
    for (const k of ['ascend', 'volta', 'boxa', 'eleos']) expect(padOf(k)?.name.toLowerCase()).toBe(k)
  })
  it('maps ipfs uris and refuses anything but https', () => {
    expect(ipfsUrl('ipfs://ipfs/Qm1')).toBe('https://ipfs.filebase.io/ipfs/Qm1')
    expect(ipfsUrl('http://x.io/a.png')).toBeNull()
    expect(ipfsUrl(null)).toBeNull()
  })
})

// values read from each launchpad's live data on 28 Nov 2026
describe('fees paid out so far', () => {
  it('Ascend: the creator gets claimed + still owed, priced in the pair asset (e/acc: 667.8 HYPE)', () => {
    const f = ascendFees({ creator_quote_claimed: '667800000000000000000', creator_quote_owed: '0', quote_decimals: 18, quote_usd: 64.0185 } as AscendPool)
    expect(f).toMatchObject({ to: 'creator' })
    expect(f!.usd).toBeCloseTo(667.8 * 64.0185, 2)
    expect(ascendFees({ creator_quote_claimed: '1', quote_usd: null } as AscendPool)).toBeNull()
  })
  it('Ascend: the seat setting decides who the creator share went to; checked against Ascend\'s own coin pages', () => {
    // POCKET (no buyback / holder seat): Ascend's page says "Paid to the creator 801.94 HYPE"
    const pocket = ascendFees({ creator_quote_claimed: '801940000000000000000', creator_quote_owed: '9140000000000000000', fees_quote: '1076420000000000000000', quote_decimals: 18, quote_usd: 62.4465, seat_buyback_bps: null, seat_holder_bps: null } as AscendPool)!
    expect(pocket.to).toBe('creator')
    expect(pocket.usd).toBeCloseTo((801.94 + 9.14) * 62.4465, 1)
    // Cloak 0xd6e6…0281 (seat: buybacks): Ascend's page says its fee "goes to buybacks and Ascend", so not the dev
    const f = ascendFees({ fees_quote: '262300000000000000', fees_token: '0', creator_quote_claimed: '26200000000000000', creator_quote_owed: '0', quote_decimals: 18, quote_usd: 62.4465, last_price: 4.7e-8, seat_buyback_bps: 10000, seat_holder_bps: 0 } as AscendPool)!
    expect(f.to).toBe('buyback')
    expect(f.usd).toBeCloseTo(0.0262 * 62.4465, 3)
    expect(f.totalUsd!).toBeCloseTo(0.2623 * 62.4465, 3)
    // AGARTHA splits its seat 34% buybacks / 66% holders: the bigger share names it
    expect(ascendFees({ quote_usd: 60, seat_buyback_bps: 3400, seat_holder_bps: 6600 } as AscendPool)!.to).toBe('holders')
    // a fee taken in the coin itself (a sell on v4) counts at the coin's last price
    const withTok = ascendFees({ fees_quote: '0', fees_token: '1000000000000000000000', quote_decimals: 18, quote_usd: 50, last_price: 0.001 } as AscendPool)!
    expect(withTok.totalUsd!).toBeCloseTo(1000 * 0.001 * 50, 6)
    // nothing collected yet: no total to show
    expect(ascendFees({ fees_quote: '0', quote_decimals: 18, quote_usd: 50 } as AscendPool)!.totalUsd).toBeNull()
  })
  it('Volta: the creator share when it has one, else the bigger of buyback / holders', () => {
    const base = { fees: { creator: '594000000000000000', buyback: '0', holders: '0', protocol: '255000000000000000' }, quoteDecimals: 18 }
    // LFDI: creator 0.594 HYPE, Volta's protocol share 0.255 HYPE → total 0.849 HYPE
    const lfdi = voltaFees({ ...base, split: { creator: 10000, buyback: 0, holders: 0 } } as VoltaToken, 64)!
    expect(lfdi).toMatchObject({ to: 'creator' })
    expect(lfdi.usd).toBeCloseTo(0.594 * 64, 6)
    expect(lfdi.totalUsd!).toBeCloseTo((0.594 + 0.255) * 64, 6)
    const bb = voltaFees({ fees: { creator: '0', buyback: '1419780027653671161125', holders: '0' }, quoteDecimals: 18, split: { creator: 0, buyback: 10000, holders: 0 } } as VoltaToken, 64)
    expect(bb!.to).toBe('buyback')
    expect(bb!.usd).toBeCloseTo(1419.78 * 64, 0)
    expect(voltaFees({ ...base, split: { creator: 10000 } } as VoltaToken, null)).toBeNull()
  })
  it('Montra: only holder rewards are a real total; creator payouts are not tracked there, so no figure instead of "$0"', () => {
    const eaccat = montraFees('247375205538099844637', 64.0505, 'holders')
    expect(eaccat!.to).toBe('holders')
    expect(eaccat!.usd).toBeCloseTo(247.375 * 64.0505, 0)
    // LiquidV ($3.6M cap, fees to its creator) reads rewardsReceived "0": that is not "the dev earned nothing"
    expect(montraFees('0', 64, 'creator')).toBeNull()
    expect(montraFees('1000000000000000000', 64, 'wallet')).toBeNull()
    expect(montraFees('1000000000000000000', 64, 'splitter')).toBeNull()
    expect(montraFees('garbage', 64, 'holders')).toBeNull()
  })
})
