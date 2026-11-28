/**
 * Launches from the Elysium launchpads other than Montra, read from each launchpad's own public indexer:
 * Ascend (indexer.ascendlaunch.xyz), Volta (its Railway indexer) and Boxa (boxa.club/api). None of them has a
 * bonding curve: every coin trades in its own Uniswap v4 pool from the first block, so they are all "new" launches
 * with no graduation progress. Prices come in the pair asset; USD uses Ascend's own quote rates. Each source is
 * cached 20 s and fails on its own, so one launchpad being down never empties the list.
 */
import type { Fees, Launch } from './montra'
import { MIGRATE_USD, type Know } from './launchpads'

export type PadKey = 'ascend' | 'volta' | 'boxa'
export type PadLaunch = Launch & { pad: PadKey; website: string | null; x: string | null; telegram: string | null }

const UA = { 'user-agent': 'Mozilla/5.0 (compatible; quarn-dashboard)', accept: 'application/json' }
const ASCEND = 'https://indexer.ascendlaunch.xyz'
const ASCEND_DEPLOYMENT = '99901:0xe0def4221b9840a610d4e7d55812a79a6431a8ec'
const VOLTA = 'https://volta-indexer-production.up.railway.app'
const BOXA = 'https://boxa.club/api'
/** wrapped HYPE; Volta's native-HYPE pairs use the zero address */
const WHYPE = '0xba876237b0f021a6c6d852d6c26e107997cc5e81'
const ZERO = '0x0000000000000000000000000000000000000000'
/** newest launches kept per launchpad: each row also loads facts from the chain, so the list stays short */
export const PER_PAD = 25

/** ipfs://CID → a fast public gateway (ipfs.io and dweb.link now refuse server requests) */
export const ipfsUrl = (u: string | null | undefined, gateway = 'https://ipfs.filebase.io/ipfs/') =>
  !u ? null : u.startsWith('ipfs://') ? gateway + u.slice(7).replace(/^ipfs\//, '') : /^https:\/\//.test(u) ? u : null
const link = (v: string | null | undefined, base: string) =>
  !v ? null : /^https?:\/\//.test(v) ? v : /^[A-Za-z0-9_.-]{1,64}$/.test(v.replace(/^@/, '')) ? base + v.replace(/^@/, '') : null
const fin = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? n : null)
const mul = (a: number | null, b: number | null) => (a === null || b === null ? null : a * b)

/**
 * No bonding curve here, so "migrated" means past $40k market cap (Ascend's own line, where its price support
 * starts), and progress is the way to it, like Ascend's meter.
 */
export const stageByCap = (mcapUsd: number | null) => ({
  stage: (mcapUsd !== null && mcapUsd >= MIGRATE_USD ? 'graduated' : 'new') as Launch['stage'],
  progress: mcapUsd === null ? null : Math.min(100, (mcapUsd / MIGRATE_USD) * 100),
  curve: false,
})
const BUYS_BACK: Know = { key: 'buys-back', label: 'Buys back', tip: 'The creator’s share of each fee buys the coin back in its own market.' }
const PAYS_HOLDERS: Know = { key: 'pays-holders', label: 'Pays holders', tip: 'The creator’s share of each fee is paid to the wallets holding the coin.' }

const g = globalThis as unknown as { __padsLive?: Map<string, { at: number; v: unknown }>; __voltaMeta?: Map<string, string | null> }
const cache = (g.__padsLive ??= new Map())
async function cached<T>(key: string, ms: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < ms) return hit.v as T
  const v = await load()
  cache.set(key, { at: Date.now(), v })
  return v
}
async function getJson<T>(url: string, ms = 8000): Promise<T> {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(ms), cache: 'no-store' })
  if (!r.ok) throw new Error(`${new URL(url).host} ${r.status}`)
  return (await r.json()) as T
}

// ── USD rates for pair assets (Ascend publishes them for every quote it supports) ──
type Rates = Map<string, number>
export function parseRates(j: { quotes?: { quote: string; quote_usd: number | null }[] }): Rates {
  const m: Rates = new Map()
  for (const q of j.quotes ?? []) if (fin(q.quote_usd)) m.set(q.quote.toLowerCase(), q.quote_usd!)
  if (m.has(WHYPE)) m.set(ZERO, m.get(WHYPE)!)
  return m
}
export const quoteRates = () => cached('rates', 60_000, async () =>
  parseRates(await getJson(`${ASCEND}/stats/rates?deployment=${ASCEND_DEPLOYMENT}`)))

// ── Ascend ──
export type AscendPool = {
  token: string; name: string; symbol: string; image: string | null; launched_at: number; mcap: number | null; volume_24h: number | null
  quote_usd: number | null; holders: number | null; base_fee_pips: number | null; creator: string | null; launch_creator?: string | null
  website?: string | null; twitter?: string | null; telegram?: string | null
  launch_creator_sold?: number | null; dev_buy_tokens?: string | null; total_supply?: string | null; cto_receiver?: string | null
  eco_recycles?: number | null; seat_buyback_bps?: number | null; seat_holder_bps?: number | null
  /** the creator's fee share in the pair asset's smallest unit: claimed so far, and earned but not claimed yet */
  creator_quote_claimed?: string | null; creator_quote_owed?: string | null; quote_decimals?: number | null
  /** every fee the pool has collected: in the pair asset, and in the coin itself (v4 takes a sell's fee in the coin) */
  fees_quote?: string | null; fees_token?: string | null; last_price?: number | null
  creator_token_claimed?: string | number | null; creator_token_owed?: string | number | null
}
/**
 * What Ascend has paid the creator in fees (claimed + still owed) and what the pool collected in all, in USD. Fees taken
 * in the coin itself are valued at its last price. Live, 28 Nov 2026: the creator's take is about 10% of the fees
 * (Cloak: $1.64 of $16.40), the rest is Ascend's cut, KNTQ buybacks and price support.
 */
export function ascendFees(p: AscendPool): Fees | null {
  const qUsd = fin(p.quote_usd)
  if (qUsd === null) return null
  const dec = fin(p.quote_decimals) ?? 18
  const q = (v?: string | number | null) => { const n = Number(v ?? 0); return Number.isFinite(n) ? n / 10 ** dec : 0 }
  const tok = (v?: string | number | null) => { const n = Number(v ?? 0); return Number.isFinite(n) ? (n / 1e18) * (fin(p.last_price) ?? 0) : 0 }
  const seat = (q(p.creator_quote_claimed) + q(p.creator_quote_owed) + tok(p.creator_token_claimed) + tok(p.creator_token_owed)) * qUsd
  const total = (q(p.fees_quote) + tok(p.fees_token)) * qUsd
  // the creator's share follows the coin's seat setting: buybacks or holder payouts when the creator chose them
  // (Ascend's own coin page agrees: e/acc "buys the coin back $0.55" of every $100, Cloak's fee "goes to buybacks
  // and Ascend"), and the creator's own wallet only when neither is set (POCKET)
  const bb = fin(p.seat_buyback_bps) ?? 0, ho = fin(p.seat_holder_bps) ?? 0
  const to: Fees['to'] = bb > 0 || ho > 0 ? (bb >= ho ? 'buyback' : 'holders') : 'creator'
  return { usd: seat, to, totalUsd: total > 0 ? total : null }
}
/** Ascend's "Good to know", from the same pool fields its app reads */
export function ascendKnow(p: AscendPool): Know[] {
  const out: Know[] = []
  const devPct = p.dev_buy_tokens && p.total_supply && Number(p.total_supply) > 0 ? (Number(p.dev_buy_tokens) / Number(p.total_supply)) * 100 : 0
  if (p.launch_creator_sold) out.push({
    key: 'creator-sold', label: 'Creator sold', warn: devPct >= 10,
    tip: `The wallet that launched this coin has sold some of it in its own market${devPct >= 10 ? `, after buying ${devPct.toFixed(0)}% of the supply at launch` : ''}.`,
  })
  if (p.cto_receiver) out.push({ key: 'cto', label: 'Community takeover', tip: 'With Ascend’s approval, a community team runs this coin in place of its creator. Its fees are unchanged.' })
  if ((p.eco_recycles ?? 0) > 0) out.push({ key: 'price-support', label: 'Price support', tip: `Ascend’s price support has bought ${p.eco_recycles} time${p.eco_recycles === 1 ? '' : 's'}: past $40k, part of every fee places a buy just under the price. Not a guaranteed floor.` })
  if ((p.seat_buyback_bps ?? 0) > 0) out.push(BUYS_BACK)
  if ((p.seat_holder_bps ?? 0) > 0) out.push(PAYS_HOLDERS)
  return out
}
export function parseAscend(pools: AscendPool[]): PadLaunch[] {
  return pools.filter((p) => /^0x[0-9a-fA-F]{40}$/.test(p.token)).map((p) => ({
    pad: 'ascend', address: p.token.toLowerCase(), name: p.name, symbol: p.symbol, image: ipfsUrl(p.image),
    ...stageByCap(mul(fin(p.mcap), fin(p.quote_usd))), know: ascendKnow(p), fees: ascendFees(p),
    marketCapUsd: mul(fin(p.mcap), fin(p.quote_usd)), volume24hUsd: mul(fin(p.volume_24h), fin(p.quote_usd)),
    // Ascend counts holders from swaps: 0 on a coin nobody traded yet means unknown, not empty
    holders: p.holders ? p.holders : null, launchedAt: p.launched_at * 1000, graduatedAt: null,
    taxPct: fin(p.base_fee_pips) === null ? null : p.base_fee_pips! / 10_000,
    creator: (p.launch_creator ?? p.creator)?.toLowerCase() ?? null,
    website: link(p.website, ''), x: link(p.twitter, 'https://x.com/'), telegram: link(p.telegram, 'https://t.me/'),
  }))
}
/** the newest launches plus the biggest coins (by market cap), so the coins past $40k fill "migrated" */
export const ascendLaunches = () => cached('ascend', 20_000, async () => {
  const q = `deployment=${ASCEND_DEPLOYMENT}`
  const [fresh, top] = await Promise.all([
    getJson<AscendPool[]>(`${ASCEND}/pools?limit=${PER_PAD}&${q}`),
    getJson<{ top: AscendPool[] }>(`${ASCEND}/pools?top=${PER_PAD}&${q}`).then((j) => j.top).catch(() => [] as AscendPool[]),
  ])
  const seen = new Set<string>()
  const newest = parseAscend(fresh.slice(0, PER_PAD)).filter((l) => seen.add(l.address))
  // the top list only feeds "migrated": an old coin under $40k is neither new nor migrated
  return [...newest, ...parseAscend(top).filter((l) => l.stage === 'graduated' && !seen.has(l.address))]
})

// ── Volta ──
export type VoltaToken = {
  token: string; name: string; symbol: string; tokenUri: string | null; quote: string; creator: string | null; createdAt: number
  price: number | null; marketCap: number | null; volume24h: number | null; holders: number | null; swapFee: number | null
  /** where each fee goes, in bps of the fee */
  split?: { creator?: number; buyback?: number; holders?: number } | null
  /** fees paid so far per destination, in the pair asset's smallest unit */
  fees?: { creator?: string; buyback?: string; holders?: string; protocol?: string } | null
  quoteDecimals?: number | null
}
/**
 * What a Volta token's fees have paid out, in USD: the creator's share when it has one (that is the dev's take),
 * otherwise the largest of buyback / holders. `quoteUsd` is the pair asset's USD price.
 */
export function voltaFees(t: VoltaToken, quoteUsd: number | null): Fees | null {
  if (!t.fees || quoteUsd === null) return null
  const dec = fin(t.quoteDecimals) ?? 18
  const amt = (v?: string) => (v && /^\d+$/.test(v) ? (Number(v) / 10 ** dec) * quoteUsd : 0)
  // every fee paid out: creator + buyback + holders + Volta's protocol share
  const total = amt(t.fees.creator) + amt(t.fees.buyback) + amt(t.fees.holders) + amt(t.fees.protocol)
  const totalUsd = total > 0 ? total : null
  if ((t.split?.creator ?? 0) > 0) return { usd: amt(t.fees.creator), to: 'creator', totalUsd }
  const bb = amt(t.fees.buyback), ho = amt(t.fees.holders)
  if (!bb && !ho) return null
  return bb >= ho ? { usd: bb, to: 'buyback', totalUsd } : { usd: ho, to: 'holders', totalUsd }
}
/**
 * Volta prices are in the pair asset, which can itself be a Volta token (VOLTA, SENT…): USD per asset is resolved
 * through the chain of pairs, starting from Ascend's rates (HYPE, USDC, KNTQ…).
 */
export function parseVolta(tokens: VoltaToken[], rates: Rates, images: Map<string, string | null> = new Map()): PadLaunch[] {
  const usd = new Map(rates)
  for (let pass = 0; pass < 4; pass++) for (const t of tokens) {
    const q = usd.get(t.quote.toLowerCase())
    if (q !== undefined && fin(t.price) !== null && !usd.has(t.token.toLowerCase())) usd.set(t.token.toLowerCase(), t.price! * q)
  }
  const capOf = (t: VoltaToken) => mul(fin(t.marketCap), usd.get(t.quote.toLowerCase()) ?? null)
  // the newest launches, plus every token past $40k (the list holds every token traded in the last day)
  const newest = new Set([...tokens].sort((a, b) => b.createdAt - a.createdAt).slice(0, PER_PAD))
  return [...tokens].sort((a, b) => b.createdAt - a.createdAt).filter((t) => newest.has(t) || (capOf(t) ?? 0) >= MIGRATE_USD).map((t) => {
    const q = usd.get(t.quote.toLowerCase()) ?? null
    const know: Know[] = []
    if ((t.split?.buyback ?? 0) > 0) know.push({ ...BUYS_BACK, tip: 'Part of each fee buys the token back from its own pool and burns it.' })
    if ((t.split?.holders ?? 0) > 0) know.push({ ...PAYS_HOLDERS, tip: 'Part of each fee is shared among everyone holding the token.' })
    return {
      pad: 'volta', address: t.token.toLowerCase(), name: t.name, symbol: t.symbol, image: images.get(t.tokenUri ?? '') ?? null,
      ...stageByCap(capOf(t)), know, fees: voltaFees(t, q),
      marketCapUsd: mul(fin(t.marketCap), q), volume24hUsd: mul(fin(t.volume24h), q),
      holders: fin(t.holders), launchedAt: t.createdAt * 1000, graduatedAt: null,
      taxPct: fin(t.swapFee) === null ? null : t.swapFee! / 100, creator: t.creator?.toLowerCase() ?? null,
      website: null, x: null, telegram: null,
    }
  })
}
/** Volta keeps each token's image in its IPFS metadata; metadata never changes, so a found image is kept for good */
async function voltaImage(uri: string | null): Promise<string | null> {
  if (!uri?.startsWith('ipfs://')) return null
  const meta = (g.__voltaMeta ??= new Map())
  if (meta.has(uri)) return meta.get(uri)!
  for (const gw of ['https://jade-fantastic-swordfish-945.mypinata.cloud/ipfs/', 'https://ipfs.filebase.io/ipfs/']) {
    try {
      const j = await getJson<{ image?: string }>(ipfsUrl(uri, gw)!, 4000)
      // the image is pinned where its metadata is; the logo proxy still races other gateways for it
      const img = ipfsUrl(j.image, gw)
      meta.set(uri, img)
      if (meta.size > 5000) meta.delete(meta.keys().next().value!)
      return img
    } catch { /* next gateway */ }
  }
  return null // not cached: tried again on the next refresh
}
export const voltaLaunches = () => cached('volta', 20_000, async () => {
  const [j, rates] = await Promise.all([getJson<{ tokens: VoltaToken[] }>(`${VOLTA}/tokens?recent=1`), quoteRates().catch(() => new Map() as Rates)])
  // priced once without images to know which rows are shown, then images for those rows only
  const rows = parseVolta(j.tokens, rates)
  const shown = new Set(rows.map((r) => r.address))
  const images = new Map(await Promise.all(j.tokens.filter((t) => shown.has(t.token.toLowerCase())).map(async (t) => [t.tokenUri ?? '', await voltaImage(t.tokenUri)] as const)))
  // the full list is needed for pricing: a launch paired with VOLTA or SENT is priced through that token's own pair
  return parseVolta(j.tokens, rates, images)
})

// ── Boxa ──
export type BoxaToken = {
  address: string; name: string; symbol: string; launchpad: string; creator: string | null; createdAt: number; marketImage: string | null
  holders: number | null; priceHype: number | null; volume24hHype: number | null; marketCapEstimateHype: number | null
}
export function parseBoxa(tokens: BoxaToken[], hypeUsd: number | null): PadLaunch[] {
  return tokens.filter((t) => t.launchpad === 'boxa' && /^0x[0-9a-fA-F]{40}$/.test(t.address)).slice(0, PER_PAD).map((t) => ({
    pad: 'boxa', address: t.address.toLowerCase(), name: t.name, symbol: t.symbol, image: ipfsUrl(t.marketImage),
    ...stageByCap(mul(fin(t.marketCapEstimateHype), hypeUsd)),
    marketCapUsd: mul(fin(t.marketCapEstimateHype), hypeUsd), volume24hUsd: mul(fin(t.volume24hHype), hypeUsd),
    // Boxa reports 0 holders until it has indexed the token's transfers: unknown, not zero
    holders: t.holders ? t.holders : null, launchedAt: t.createdAt * 1000, graduatedAt: null, taxPct: null,
    creator: t.creator?.toLowerCase() ?? null, website: null, x: null, telegram: null,
  }))
}
export const boxaLaunches = () => cached('boxa', 20_000, async () => {
  const [j, rates] = await Promise.all([
    getJson<{ tokens: BoxaToken[] }>(`${BOXA}/chain/tokens?compact=1&limit=${PER_PAD}&mode=boxa&offset=0&search=&sort=newest`),
    quoteRates().catch(() => new Map() as Rates),
  ])
  // Ascend's rates down: Boxa's own HYPE price (Hyperliquid spot oracle)
  const hype = rates.get(WHYPE) ?? (await getJson<{ price?: number }>(`${BOXA}/prices/hype`, 5000).then((p) => fin(p.price)).catch(() => null))
  return parseBoxa(j.tokens, hype)
})
