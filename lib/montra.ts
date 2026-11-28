import type { Know } from './launchpads'
import { montraClaims } from './montrafees'

/**
 * Token logos from Montra, the launchpad most new Elysium tokens come from. DexScreener and GeckoTerminal
 * often have no image for a fresh launch; Montra keeps the creator's image in each token page's data.
 * Cached per address: a found logo for a day, a miss for 10 minutes.
 */
type Meta = { image: string | null; website: string | null; x: string | null; telegram: string | null; onMontra?: boolean; taxPct?: number | null }
const g = globalThis as unknown as { __montra?: Map<string, { at: number; meta: Meta }> }
const cache = (g.__montra ??= new Map())
const EMPTY: Meta = { image: null, website: null, x: null, telegram: null }

/** Image and links the creator gave Montra for this token. Cached: a hit for a day, a miss for 10 minutes. */
export async function montraMeta(address: string): Promise<Meta> {
  const a = address.toLowerCase()
  const hit = cache.get(a)
  if (hit && Date.now() - hit.at < (hit.meta.image ? 86_400_000 : 600_000)) return hit.meta
  let meta: Meta = EMPTY
  try {
    const res = await fetch(`https://montramarkets.xyz/token/${a}`, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; quarn-dashboard)' }, signal: AbortSignal.timeout(8000) })
    if (res.ok) meta = parseMeta(await res.text(), a)
  } catch { /* optional */ }
  cache.set(a, { at: Date.now(), meta })
  return meta
}

/** Pure: image and links for `address` from a Montra token page. */
export function parseMeta(page: string, address: string): Meta {
  const a = address.toLowerCase()
  const html = page.replace(/\\"/g, '"')
  const rec = html.match(new RegExp(`"address":"${a}"[^{}]*?"imageUrl":"([^"]+)"`, 'i'))
  const md = html.match(/"metadata":\{([^{}]*)\}/)
  const field = (k: string) => { const m = md?.[1]?.match(new RegExp(`"${k}":"([^"]+)"`)); return m && /^https?:\/\//.test(m[1]!) ? m[1]! : null }
  // the token's own record: present only when Montra launched it; totalFeePips = buy/sell fee in its v4 hook
  const at = html.search(new RegExp(`"address":"${a}"`, 'i'))
  const win = at >= 0 ? html.slice(at, at + 6000) : ''
  const fee = win.match(/"totalFeePips":(\d+)/)
  return {
    image: rec?.[1] && /^https:\/\//.test(rec[1]) ? rec[1] : field('image'), website: field('website'), x: field('twitter') ?? field('x'), telegram: field('telegram'),
    onMontra: at >= 0 && /"graduation":\{"stage"/.test(win), taxPct: fee ? Math.round(Number(fee[1]) / 100) / 100 : null,
  }
}

export async function montraImage(address: string): Promise<string | null> {
  return (await montraMeta(address)).image
}

/** Serve a remote logo through our own cached proxy (fast, same origin, survives hotlink limits). */
export const proxied = (u: string | null | undefined) => (u ? `/api/quarn/img?u=${encodeURIComponent(u)}` : null)

export type Stage = 'new' | 'graduating' | 'graduated'
export type Launch = {
  /** bonding-curve progress in %; null on launchpads without a curve (the coin trades in its pool from block one) */
  address: string; name: string; symbol: string; image: string | null; stage: Stage; progress: number | null
  marketCapUsd: number | null; volume24hUsd: number | null; holders: number | null; launchedAt: number | null; graduatedAt: number | null
  /** fee the creator set on every buy and sell, in % (Montra's totalFeePips / 10 000) */
  taxPct: number | null
  creator: string | null
  /** true for bonding-curve launchpads (Montra): progress is the curve, migrated means graduated */
  curve?: boolean
  know?: Know[]
  /**
   * Trading fees paid out so far, in USD, and who they went to: the creator (the dev), the coin's holders, a buyback,
   * a split, or a wallet the launcher named. Only from the launchpad's own data; null when it publishes none (Boxa).
   */
  fees?: Fees | null
  /** Montra only: the pool (fee claims are read per pool), the quote asset's USD price, and who the fees go to */
  poolId?: string | null
  quoteUsd?: number | null
  feeTo?: Fees['to'] | null
}
/**
 * `usd`: what went to `to` so far. `totalUsd`: every trading fee the coin has collected, when the launchpad
 * publishes it, so a small dev take reads in context (on Ascend the creator gets about a tenth of each fee).
 */
export type Fees = { usd: number; to: 'creator' | 'holders' | 'buyback' | 'split' | 'wallet'; totalUsd?: number | null }

/** Montra's fee recipient kinds → who the fees go to */
const MONTRA_TO: Record<string, Fees['to']> = { creator: 'creator', wallet: 'wallet', holders: 'holders', splitter: 'split' }

const g2 = globalThis as unknown as { __launches?: { at: number; list: Launch[] } }

/**
 * Montra launches with their bonding stage, like BasedBot's columns: new, graduating ("stretch", close to
 * graduation) and graduated (migrated to a full pool). Read from the launchpad's own page data, cached 20 s.
 */
export async function montraLaunches(): Promise<Launch[]> {
  if (g2.__launches && Date.now() - g2.__launches.at < 20_000) return g2.__launches.list
  const res = await fetch('https://montramarkets.xyz/', { headers: { 'user-agent': 'Mozilla/5.0 (compatible; quarn-dashboard)' }, signal: AbortSignal.timeout(10_000) })
  if (!res.ok) throw new Error(`montra ${res.status}`)
  const list = parseLaunches(await res.text())
  // what creators, wallets and splitters actually received: Montra's data has no total for them, the chain does
  const claims = await montraClaims(list.map((l) => l.poolId ?? '').filter(Boolean))
  for (const l of list) l.fees = withClaims(l, claims)
  g2.__launches = { at: Date.now(), list }
  return list
}

/**
 * Montra's `rewardsReceived`, in the pair asset's smallest unit (HYPE and KNTQ both have 18 decimals) times `usd`, that
 * pair asset's USD price on the same record. It is only kept for holder rewards: on 28 Nov 2026 every "holders" token
 * had a value, while 8 of 9 "creator" tokens above $100k read 0 (Montra pays the creator on each swap and does not
 * total it here), so for creator, wallet and splitter recipients there is no figure rather than a wrong "$0".
 */
export function montraFees(raw: string | null, quoteUsd: number | null, kind: string | null): Fees | null {
  if (!raw || !/^\d+$/.test(raw) || quoteUsd === null || !Number.isFinite(quoteUsd)) return null
  if (MONTRA_TO[kind ?? ''] !== 'holders') return null
  return { usd: (Number(raw) / 1e18) * quoteUsd, to: 'holders' }
}

/** Pure: fees for one launch from the on-chain claims (claimed so far, valued at the quote's USD price on the record). */
export function withClaims(l: Launch, claims: Map<string, bigint>): Fees | null {
  if (!l.feeTo || l.feeTo === 'holders') return l.fees ?? null // holder rewards are already totalled by Montra
  const raw = l.poolId ? claims.get(l.poolId.toLowerCase()) : undefined
  if (raw === undefined || l.quoteUsd == null || !Number.isFinite(l.quoteUsd)) return l.fees ?? null
  return { usd: (Number(raw) / 1e18) * l.quoteUsd, to: l.feeTo }
}

/** Pure: every launch record (with its graduation stage) found in Montra's page data. */
export function parseLaunches(page: string): Launch[] {
  const s = page.replace(/\\"/g, '"')
  const out = new Map<string, Launch>()
  const gre = /"graduation":\{"stage":"(new|graduating|graduated)","progressBps":(\d+),"graduatedAt":(null|\d+)\}/g
  let m: RegExpExecArray | null
  while ((m = gre.exec(s))) {
    // the token record that owns this graduation block starts at the last {"address":"0x…","name":"…" before it
    let head = s.lastIndexOf('{"address":"0x', m.index)
    while (head > 0 && s.slice(head + 54, head + 63) !== '","name":') head = s.lastIndexOf('{"address":"0x', head - 1)
    if (head < 0) continue
    const rec = s.slice(head, m.index)
    const id = rec.match(/^\{"address":"(0x[0-9a-fA-F]{40})","name":"([^"]*)","symbol":"([^"]*)"/)
    if (!id || out.has(id[1]!.toLowerCase())) continue
    const num = (k: string) => { const x = rec.match(new RegExp(`"${k}":(-?[0-9.e+]+)`)); return x ? Number(x[1]) : null }
    const str = (k: string) => { const x = rec.match(new RegExp(`"${k}":"([^"]+)"`)); return x ? x[1]! : null }
    out.set(id[1]!.toLowerCase(), {
      address: id[1]!.toLowerCase(), name: id[2]!, symbol: id[3]!, image: str('imageUrl'),
      stage: m[1] as Stage, progress: Number(m[2]) / 100,
      marketCapUsd: num('marketCapUsd'), volume24hUsd: num('volume24hUsd'), holders: num('holders'),
      launchedAt: num('launchedAt'), graduatedAt: m[3] === 'null' ? null : Number(m[3]),
      creator: str('creator'),
      taxPct: num('totalFeePips') === null ? null : Math.round(num('totalFeePips')! / 100) / 100,
      curve: true,
      fees: montraFees(str('rewardsReceived'), num('usd'), str('recipientKind')),
      poolId: str('poolId')?.toLowerCase() ?? null,
      quoteUsd: num('usd'),
      feeTo: MONTRA_TO[str('recipientKind') ?? ''] ?? null,
    })
  }
  return [...out.values()]
}
