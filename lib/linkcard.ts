import net from 'node:net'
/**
 * Preview cards for the links on launch rows: an X profile, a single post on X, or a GitHub repo / user.
 * X: the official API when X_BEARER_TOKEN is set (profiles only), otherwise FxTwitter's public API (api.fxtwitter.com,
 * open source, no key), then vxtwitter (api.vxtwitter.com) when FxTwitter has nothing. GitHub: the public REST API
 * (60 calls an hour per server IP, so results are cached).
 * Cached 6 h per link (misses 2 min); identical lookups in flight share one request.
 */
export type XProfile = { kind: 'x-profile'; url: string; handle: string; name: string; avatar: string | null; banner: string | null; bio: string | null; followers: number | null; following: number | null; joined: string | null; verified: boolean; website: string | null }
export type XPost = { kind: 'x-post'; url: string; author: { handle: string; name: string; avatar: string | null; verified: boolean; followers: number | null }; text: string; image: string | null; at: string | null; likes: number | null; reposts: number | null; replies: number | null; views: number | null; bookmarks: number | null }
export type GhRepo = { kind: 'gh-repo'; url: string; name: string; owner: string; avatar: string | null; description: string | null; stars: number; forks: number; language: string | null; pushedAt: string | null }
export type GhUser = { kind: 'gh-user'; url: string; login: string; name: string | null; avatar: string | null; bio: string | null; repos: number; followers: number; createdAt: string | null; org: boolean }
/** A plain website: how old its domain is, from the registry's RDAP record (a domain bought last week is a warning sign). */
export type Site = { kind: 'site'; url: string; domain: string; registered: string | null; ageDays: number | null; registrar: string | null; expires: string | null }
export type LinkCard = XProfile | XPost | GhRepo | GhUser | Site

export type Parsed = { kind: 'x-profile'; handle: string } | { kind: 'x-post'; handle: string; id: string } | { kind: 'gh-repo'; owner: string; repo: string } | { kind: 'gh-user'; login: string }

const X_RESERVED = /^(i|home|search|intent|share|hashtag|explore|settings|messages|notifications|compose)$/i
const GH_RESERVED = /^(orgs|topics|collections|marketplace|sponsors|settings|login|signup|about|features|pricing|explore|search|notifications|apps|site)$/i

/** What a link points at, or null when it is not one we preview. */
export function parseLink(link: string | null | undefined): Parsed | null {
  if (!link) return null
  const s = link.trim().replace(/\\u0026/g, '&')
  const at = s.match(/^@([A-Za-z0-9_]{1,15})$/)
  if (at) return { kind: 'x-profile', handle: at[1]! }
  let u: URL
  try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`) } catch { return null }
  const host = u.hostname.toLowerCase().replace(/^(www|mobile)\./, '')
  const parts = u.pathname.split('/').filter(Boolean)
  if (host === 'x.com' || host === 'twitter.com') {
    const h = parts[0]
    if (!h || !/^[A-Za-z0-9_]{1,15}$/.test(h)) return null
    if (parts[1] === 'status' && /^\d{5,25}$/.test(parts[2] ?? '')) return h.toLowerCase() === 'i' ? null : { kind: 'x-post', handle: h, id: parts[2]! }
    return X_RESERVED.test(h) ? null : { kind: 'x-profile', handle: h }
  }
  if (host === 'github.com') {
    const [o, r] = parts
    if (!o || GH_RESERVED.test(o) || !/^[A-Za-z0-9-]{1,39}$/.test(o)) return null
    if (r && /^[A-Za-z0-9._-]{1,100}$/.test(r)) return { kind: 'gh-repo', owner: o, repo: r.replace(/\.git$/, '') }
    return { kind: 'gh-user', login: o }
  }
  return null
}

/** A plain https website (not X or GitHub): its domain, for the domain-age card. */
export function parseSite(link: string | null | undefined): { kind: 'site'; domain: string; url: string } | null {
  if (!link) return null
  let u: URL
  try { u = new URL(/^https?:\/\//i.test(link.trim()) ? link.trim() : `https://${link.trim()}`) } catch { return null }
  const host = u.hostname.toLowerCase().replace(/^www\./, '')
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) || /(^|\.)(x|twitter|github|t)\.(com|me)$/.test(host)) return null
  return { kind: 'site', domain: host, url: u.toString() }
}

const keyOf = (p: Parsed) => (p.kind === 'x-profile' ? `xp:${p.handle}` : p.kind === 'x-post' ? `xt:${p.id}` : p.kind === 'gh-repo' ? `gr:${p.owner}/${p.repo}` : `gu:${p.login}`).toLowerCase()
// _normal avatars are 48 px; cards show them bigger
const bigger = (u: string | null | undefined) => (u ? u.replace(/_normal(\.\w+)$/, '_200x200$1') : null)
const iso = (v: string | number | null | undefined) => { if (v === null || v === undefined || v === '') return null; const d = typeof v === 'number' ? new Date(v * 1000) : new Date(v); return Number.isFinite(d.getTime()) ? d.toISOString() : null }
const get = async <T>(url: string, headers: Record<string, string> = {}): Promise<T | null> => {
  // 4 s each: a card waits for at most two of them (main source, then backup)
  const r = await fetch(url, { headers: { 'user-agent': 'quarn-dashboard', accept: 'application/json', ...headers }, signal: AbortSignal.timeout(4000) })
  return r.ok ? ((await r.json()) as T) : null
}

type FxUser = { name: string; screen_name: string; avatar_url?: string; banner_url?: string; description?: string; followers?: number; following?: number; joined?: string; verification?: { verified?: boolean }; website?: { url?: string } | null }

async function xProfile(handle: string): Promise<XProfile | null> {
  const bearer = process.env.X_BEARER_TOKEN
  if (bearer) {
    const j = await get<{ data?: { name: string; username: string; description?: string; profile_image_url?: string; profile_banner_url?: string; created_at?: string; verified?: boolean; url?: string; public_metrics?: { followers_count?: number; following_count?: number } } }>(
      `https://api.x.com/2/users/by/username/${handle}?user.fields=description,profile_image_url,public_metrics,created_at,verified,url,profile_banner_url`, { authorization: `Bearer ${bearer}` }).catch(() => null)
    const u = j?.data
    if (u) return { kind: 'x-profile', url: `https://x.com/${u.username}`, handle: u.username, name: u.name, avatar: bigger(u.profile_image_url), banner: u.profile_banner_url ?? null, bio: u.description || null, followers: u.public_metrics?.followers_count ?? null, following: u.public_metrics?.following_count ?? null, joined: iso(u.created_at), verified: Boolean(u.verified), website: u.url ?? null }
  }
  // FxTwitter moved profiles to /2/profile (late Nov 2026 the old /{handle} answers "User not found" for everyone)
  const u = (await get<{ code?: number; user?: FxUser }>(`https://api.fxtwitter.com/2/profile/${handle}`).catch(() => null))?.user
  if (u) return { kind: 'x-profile', url: `https://x.com/${u.screen_name}`, handle: u.screen_name, name: u.name, avatar: bigger(u.avatar_url), banner: u.banner_url ?? null, bio: u.description || null, followers: u.followers ?? null, following: u.following ?? null, joined: iso(u.joined), verified: Boolean(u.verification?.verified), website: u.website?.url ?? null }
  // backup: vxtwitter (no banner, no verified flag)
  const v = await get<VxUser>(`https://api.vxtwitter.com/${handle}`).catch(() => null)
  if (!v?.screen_name) return null
  return { kind: 'x-profile', url: `https://x.com/${v.screen_name}`, handle: v.screen_name, name: v.name ?? v.screen_name, avatar: bigger(v.profile_image_url), banner: null, bio: v.description || null, followers: v.followers_count ?? null, following: v.following_count ?? null, joined: iso(v.created_at), verified: false, website: null }
}
type VxUser = { screen_name?: string; name?: string; description?: string; profile_image_url?: string; followers_count?: number; following_count?: number; created_at?: string }
type VxPost = { text?: string; date_epoch?: number; likes?: number; retweets?: number; replies?: number; user_name?: string; user_screen_name?: string; user_profile_image_url?: string; media_extended?: { type?: string; url?: string; thumbnail_url?: string }[]; tweetURL?: string }

async function xPost(handle: string, id: string): Promise<XPost | null> {
  const t = (await get<{ code?: number; tweet?: { url: string; text: string; created_timestamp?: number; likes?: number; retweets?: number; replies?: number; views?: number | null; bookmarks?: number; author?: FxUser; media?: { photos?: { url: string }[]; videos?: { thumbnail_url?: string }[] } } }>(`https://api.fxtwitter.com/${handle}/status/${id}`).catch(() => null))?.tweet
  if (!t) {
    // backup: vxtwitter (no views, no bookmarks, no follower count)
    const v = await get<VxPost>(`https://api.vxtwitter.com/${handle}/status/${id}`).catch(() => null)
    if (!v?.text && !v?.user_screen_name) return null
    const m = v.media_extended?.[0]
    return {
      kind: 'x-post', url: `https://x.com/${v.user_screen_name ?? handle}/status/${id}`,
      author: { handle: v.user_screen_name ?? handle, name: v.user_name ?? handle, avatar: bigger(v.user_profile_image_url), verified: false, followers: null },
      text: (v.text ?? '').slice(0, 600), image: m ? (m.type === 'image' ? m.url ?? null : m.thumbnail_url ?? null) : null, at: iso(v.date_epoch ?? null),
      likes: v.likes ?? null, reposts: v.retweets ?? null, replies: v.replies ?? null, views: null, bookmarks: null,
    }
  }
  const a = t.author
  const image = t.media?.photos?.[0]?.url ?? t.media?.videos?.[0]?.thumbnail_url ?? null
  return {
    kind: 'x-post', url: t.url,
    author: { handle: a?.screen_name ?? handle, name: a?.name ?? handle, avatar: bigger(a?.avatar_url), verified: Boolean(a?.verification?.verified), followers: a?.followers ?? null },
    text: (t.text ?? '').slice(0, 600), image, at: iso(t.created_timestamp ?? null),
    likes: t.likes ?? null, reposts: t.retweets ?? null, replies: t.replies ?? null, views: t.views ?? null, bookmarks: t.bookmarks ?? null,
  }
}

async function ghRepo(owner: string, repo: string): Promise<GhRepo | null> {
  const d = await get<{ full_name: string; html_url: string; description: string | null; stargazers_count: number; forks_count: number; language: string | null; pushed_at: string | null; owner?: { login: string; avatar_url?: string } }>(`https://api.github.com/repos/${owner}/${repo}`)
  if (!d) return null
  return { kind: 'gh-repo', url: d.html_url, name: d.full_name, owner: d.owner?.login ?? owner, avatar: d.owner?.avatar_url ?? null, description: d.description, stars: d.stargazers_count, forks: d.forks_count, language: d.language, pushedAt: d.pushed_at }
}

async function ghUser(login: string): Promise<GhUser | null> {
  const d = await get<{ login: string; html_url: string; name: string | null; type: string; bio: string | null; public_repos: number; followers: number; created_at: string | null; avatar_url?: string }>(`https://api.github.com/users/${login}`)
  if (!d) return null
  return { kind: 'gh-user', url: d.html_url, login: d.login, name: d.name, avatar: d.avatar_url ?? null, bio: d.bio, repos: d.public_repos, followers: d.followers, createdAt: d.created_at, org: d.type === 'Organization' }
}

type Rdap = { events?: { eventAction?: string; eventDate?: string }[]; entities?: { roles?: string[]; vcardArray?: [string, [string, unknown, string, unknown][]] }[] }

/** RDAP via rdap.org (it redirects to the registry). A subdomain falls back to its registered domain. */
async function site(domain: string, url: string): Promise<Site> {
  const labels = domain.split('.')
  const tries = labels.length > 2 ? [domain, labels.slice(-2).join('.')] : [domain]
  for (const d of tries) {
    const r = await fetch(`https://rdap.org/domain/${d}`, { headers: { accept: 'application/rdap+json, application/json', 'user-agent': 'quarn-dashboard' }, signal: AbortSignal.timeout(6000), redirect: 'follow' }).catch(() => null)
    if (!r?.ok) continue
    const j = (await r.json().catch(() => null)) as Rdap | null
    if (!j) continue
    const ev = (a: string) => j.events?.find((e) => e.eventAction === a)?.eventDate ?? null
    const registered = iso(ev('registration'))
    const reg = j.entities?.find((e) => e.roles?.includes('registrar'))
    const fn = reg?.vcardArray?.[1]?.find((x) => x[0] === 'fn')?.[3]
    return { kind: 'site', url, domain: d, registered, ageDays: registered ? Math.floor((Date.now() - Date.parse(registered)) / 86_400_000) : null, registrar: typeof fn === 'string' ? fn.replace(/,? Inc\.?$/, '') : null, expires: iso(ev('expiration')) }
  }
  // no RDAP service for some TLDs (.co, .io, ...): ask the registry's WHOIS server instead
  for (const d of tries) {
    const w = await whoisSite(d).catch(() => null)
    if (w?.registered) return { kind: 'site', url, domain: d, registered: w.registered, ageDays: Math.floor((Date.now() - Date.parse(w.registered)) / 86_400_000), registrar: w.registrar, expires: w.expires }
  }
  // nothing published a date: the card says the age is unknown rather than guessing
  return { kind: 'site', url, domain, registered: null, ageDays: null, registrar: null, expires: null }
}

/** One WHOIS query (TCP 43), answer capped at 64 KB and 6 s. */
function whois(host: string, query: string): Promise<string> {
  return new Promise((resolve, reject) => {
    let buf = ''
    const c = net.connect(43, host, () => c.write(`${query}\r\n`))
    c.setTimeout(6000, () => { c.destroy(); reject(new Error('whois timeout')) })
    c.on('data', (d) => { buf += d; if (buf.length > 65_536) c.destroy() })
    c.on('close', () => resolve(buf))
    c.on('error', reject)
  })
}

const gw = globalThis as unknown as { __whoisSrv?: Map<string, string | null> }
const whoisSrv = (gw.__whoisSrv ??= new Map())

/** Registration date, registrar and expiry from the TLD's WHOIS server (found through whois.iana.org, cached). */
async function whoisSite(domain: string): Promise<{ registered: string | null; registrar: string | null; expires: string | null } | null> {
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(domain)) return null
  const tld = domain.split('.').pop()!.toLowerCase()
  if (!whoisSrv.has(tld)) whoisSrv.set(tld, (await whois('whois.iana.org', tld)).match(/^(?:whois|refer):\s*(\S+)/m)?.[1] ?? null)
  const srv = whoisSrv.get(tld)
  if (!srv) return null
  const txt = await whois(srv, domain.toLowerCase())
  const field = (re: RegExp) => txt.match(re)?.[1]?.trim() ?? null
  const registered = iso(field(/^\s*(?:Creation Date|Created On|Created|Registered on|Registration Time|Domain Registration Date):\s*(.+)$/im))
  const registrar = field(/^\s*(?:Registrar|Sponsoring Registrar):\s*(.+)$/im)
  return { registered, registrar: registrar ? registrar.replace(/,? Inc\.?$/, '') : null, expires: iso(field(/^\s*(?:Registry Expiry Date|Expiry Date|Expiration Date|Registrar Registration Expiration Date):\s*(.+)$/im)) }
}

/** Domain age card, cached 24 h per domain. */
export async function siteCard(domain: string, url: string): Promise<Site> {
  const key = `site:${domain}`
  const hit = cache.get(key)
  if (hit && hit.v && Date.now() - hit.at < ((hit.v as Site).registered ? 24 * 3_600_000 : 10 * 60_000)) return hit.v as Site
  const v = await site(domain, url)
  cache.set(key, { at: Date.now(), v })
  return v
}

const g = globalThis as unknown as { __lc?: Map<string, { at: number; v: LinkCard | null }>; __lcJobs?: Map<string, Promise<LinkCard | null>> }
const cache = (g.__lc ??= new Map())
const jobs = (g.__lcJobs ??= new Map())
// a miss is kept briefly: an upstream hiccup should not hide a card for long
const HIT = 6 * 3_600_000, MISS = 2 * 60_000

export async function linkCard(p: Parsed): Promise<LinkCard | null> {
  const key = keyOf(p)
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < (hit.v ? HIT : MISS)) return hit.v
  let job = jobs.get(key)
  if (!job) {
    job = (async () => {
      const v = await (p.kind === 'x-profile' ? xProfile(p.handle) : p.kind === 'x-post' ? xPost(p.handle, p.id) : p.kind === 'gh-repo' ? ghRepo(p.owner, p.repo) : ghUser(p.login)).catch(() => null)
      cache.set(key, { at: Date.now(), v })
      if (cache.size > 5000) cache.delete(cache.keys().next().value!)
      return v
    })().finally(() => jobs.delete(key))
    jobs.set(key, job)
  }
  return job
}
