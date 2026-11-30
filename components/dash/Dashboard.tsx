'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { BarChart3, Bell, BellOff, Search, Settings, BookOpen, Check, ChevronDown, Copy, ExternalLink, Gauge, KeyRound, Layers, Loader2, LogOut, Plus, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { Mark } from '../Logo';
import Badge, { labelTone } from '../ui/Badge';
import BrandLogo from '../BrandLogos';
import BubbleMap, { type HNode, type HLink, type BundleInfo } from './BubbleMap';
import TokenPanel, { type MarketFull } from './TokenPanel';
import { type Candle } from './PriceChart';
import ProChart from './ProChart';
import TokenInfoPanel from './TokenInfoPanel';
import Leaders from './Leaders';
import { padTokenUrl } from '@/lib/padlinks';
import Resizer from './Resizer';
import DeepChecks from './DeepChecks';
import LaunchRow, { type Pad, type Facts } from './LaunchRow';
import ChainPicker, { LIVE_CHAINS } from './ChainPicker';
import PhoneSignIn from './PhoneSignIn';
import ScoreChart, { type Point } from './ScoreChart';
import { ago, q, readLocal, signOut, tool, untilReset, usd, writeLocal } from './api';
import { EXPLORER, sendPrepared, short } from '@/lib/wallet';
import { brand, docsHref, socials } from '@/lib/site-data';

type Row = { signal: string; raw: number | null; score: number | null; weight: number; contribution: number; status: 'ok' | 'unavailable' };
type Rating = { address: string; symbol: string | null; score: number | null; label: string | null; confidence: number; flags: string[]; breakdown: Row[]; missingSignals: string[]; evaluatedAt: string };
type Market = { symbol: string; name: string; priceUsd: number | null; liquidityUsd: number | null; volume24h: number | null; change24h: number | null; marketCap: number | null; quote: string; dex: string; pair: string; image: string | null };
type Approval = { token: string; symbol: string | null; spender: string; spenderLabel: string | null; allowance: string; unlimited: boolean; risk: 'high' | 'medium' | 'low'; reasons: string[] };
type Hold = { token: string; symbol: string | null; amount: number | null; priceUsd?: number | null; valueUsd?: number | null; change24h?: number | null; image?: string | null; score?: number | null; label?: string | null };
/** a position worth less than a cent (or with no market at all) is folded away: airdropped spam lands here */
const isDust = (h: Hold) => h.valueUsd == null || h.valueUsd < 0.01;
/** native HYPE row key, and wrapped HYPE whose market price values it */
const NATIVE = 'native';
const WHYPE = '0xba876237b0f021a6c6d852d6c26e107997cc5e81';
type Tx = { chainId: number; from: string; to: string; data: string; value: string; description: string; simulation: { ok: boolean; error?: string } };
type GateItem = Tx & { id: string; state: 'waiting' | 'signing' | 'sent' | 'declined' | 'failed'; hash?: string; note?: string };
type Tax = { buyTax: number | null; sellTax: number | null; samples: { taxedBuys: number; taxedSells: number; untaxedBuys: number; untaxedSells: number } };
type Tok = { market?: Market | null; rating?: Rating | null; tax?: Tax | null; loading?: boolean; error?: string };
// effective tax = fee declared by the launchpad (Montra charges it inside the v4 hook, invisible to transfers)
// + any transfer tax we observe on real swaps
const effTax = (t?: Tax | null, fee?: number | null) => {
  if (!t && fee == null) return null;
  const f = fee ?? 0;
  return { buy: t?.buyTax == null ? (fee == null ? null : f) : +(t.buyTax + f).toFixed(2), sell: t?.sellTax == null ? (fee == null ? null : f) : +(t.sellTax + f).toFixed(2) };
};
const taxTxt = (t?: Tax | null, fee?: number | null) => { const e = effTax(t, fee); return !e ? '…' : `${e.buy === null ? '–' : `${e.buy}%`} / ${e.sell === null ? '–' : `${e.sell}%`}`; };

const DEFAULT_WATCH = [
  '0xe45a355d9e9cad2ad85f2d03e3ee3102a036acf0', // KNTQ
  '0x8df4f39d592de2aaee15838b265c2392d19a4128', // e/acc
  '0x063f7cc5339f92a5fd7baf3d22233044fda1f327', // MONTRA
];
const DEFAULT_RULES = ['never buy below score 55', 'max $100 per swap', 'no unlimited approvals', 'skip tokens younger than 24 hours'].join('\n');
const TF = [{ k: '1H', h: 1 }, { k: '24H', h: 24 }, { k: '7D', h: 168 }, { k: '30D', h: 720 }];
type Trade = { ts: string; tx: string; wallet: string; kind: 'buy' | 'sell'; usd: number; amount: number; quoteAmount: number; price: number };
type NewPool = { pad: Pad | null; website: string | null; x: string | null; telegram: string | null; image: string | null; name: string; pool: string; token: string | null; dex: string | null; createdAt: string; liquidityUsd: number; volume24h: number };
const num = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : n.toFixed(n < 10 ? 2 : 0));
const ADDR = /^0x[0-9a-fA-F]{40}$/;
/** Stable two-colour gradient per address, for tokens that have no logo anywhere yet. */
const gradOf = (a: string) => { let h = 0; for (const ch of a) h = (h * 31 + ch.charCodeAt(0)) >>> 0; const x = h % 360, y = (x + 40 + (h >> 9) % 80) % 360; return `linear-gradient(135deg, hsl(${x} 70% 55%), hsl(${y} 75% 40%))`; };
/** Local logos for tokens DexScreener has no image for. */
const LOGOS: Record<string, string> = {
  '0xe45a355d9e9cad2ad85f2d03e3ee3102a036acf0': '/tokens/kntq.png',
  '0x8df4f39d592de2aaee15838b265c2392d19a4128': '/tokens/eacc.png',
  '0x063f7cc5339f92a5fd7baf3d22233044fda1f327': '/tokens/montra.png',
};

const fmtRaw = (n: number | null) => (n === null ? '—' : Math.abs(n) < 10 ? n.toFixed(2) : Math.round(n).toLocaleString('en-US'));

/** Logos the launchpads and new-pool feeds gave us, by token: DexScreener often has none for a fresh launch. */
const FEED_IMG = new Map<string, string>();
const rememberImages = (rows: { address?: string | null; token?: string | null; image: string | null }[] | null | undefined) => {
  for (const r of rows ?? []) { const a = (r.address ?? r.token)?.toLowerCase(); if (a && r.image) FEED_IMG.set(a, r.image); }
};

function Avatar({ m, addr, size = 22, pad, linkPad = false }: { m?: Market | null; addr: string; size?: number; pad?: Pad | null; linkPad?: boolean }) {
  // DexScreener first, then our own logos, then the launchpad's; a source that fails to load moves to the next
  const srcs = [m?.image, LOGOS[addr], FEED_IMG.get(addr.toLowerCase())].filter((x, i, a): x is string => !!x && a.indexOf(x) === i);
  const [failed, setFailed] = useState(0);
  const src = srcs[failed];
  const broken = !src;
  const setBroken = (_: boolean) => setFailed((n) => n + 1);
  // eslint-disable-next-line @next/next/no-img-element
  // only where the avatar is not inside another button (the token header); a link inside a button is invalid
  const padHref = pad && linkPad ? padTokenUrl(pad.name, addr) : null;
  const badgeInner = pad ? (pad.icon ? <img src={pad.icon} alt="" /> : pad.short) : null;
  const badgeStyle = pad ? { background: pad.icon ? '#0E0F14' : pad.color } : undefined;
  // the launchpad badge opens this token's page on that launchpad
  const badge = !pad ? null : padHref
    ? <a className="av-pad av-pad-link" href={padHref} target="_blank" rel="noreferrer" style={badgeStyle} title={`Open on ${pad.name}`} aria-label={`Open this token on ${pad.name}`} onClick={(e) => e.stopPropagation()}>{badgeInner}</a>
    : <span className="av-pad" title={`Launched on ${pad.name}`} style={badgeStyle}>{badgeInner}</span>;
  if (src && !broken) return <span className="av-wrap" style={{ width: size, height: size }}><img src={src} alt="" width={size} height={size} className="cm-av cm-av-img" style={{ width: size, height: size }} onError={() => setBroken(true)} />{badge}</span>;
  return <span className="av-wrap" style={{ width: size, height: size }}><span className="cm-av" style={{ width: size, height: size, background: gradOf(addr), color: '#fff', borderColor: 'transparent' }}>{(m?.symbol ?? '?').slice(0, 2)}</span>{badge}</span>;
}

export default function Dashboard() {
  const [me, setMe] = useState<string | null>(null);
  const [apiUp, setApiUp] = useState<boolean | null>(null);
  // the Usage link shows only for owner wallets (the server decides)
  const [owner, setOwner] = useState(false);
  useEffect(() => { q<{ owner: boolean }>('/usage?probe=1').then((r) => setOwner(Boolean(r.data?.owner))); }, []);
  const [watch, setWatch] = useState<string[]>(DEFAULT_WATCH);
  const [sel, setSel] = useState(DEFAULT_WATCH[0]);
  const [toks, setToks] = useState<Record<string, Tok>>({});
  const [hours, setHours] = useState(24);
  const [hist, setHist] = useState<Point[] | null>(null);
  const [add, setAdd] = useState('');
  const [addErr, setAddErr] = useState<string | null>(null);
  const [tab, setTab] = useState<'trades' | 'traders' | 'signals' | 'flags' | 'checks'>('trades');
  const [appr, setAppr] = useState<{ rows?: Approval[]; complete?: boolean; checked?: number; loading?: boolean; retry?: boolean; error?: string }>({});
  // the signed-in wallet: what it holds (valued, the largest ones scored) and the approvals it has given
  const [hold, setHold] = useState<{ rows?: Hold[]; complete?: boolean; loading?: boolean; error?: string }>({});
  const [wtab, setWtab] = useState<'holdings' | 'approvals' | 'leaders'>('holdings');
  // chains picked in the sidebar or header picker (they share this); only live chains can be picked
  const [chains, setChains] = useState<string[]>(LIVE_CHAINS);
  const [showDust, setShowDust] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [gate, setGate] = useState<GateItem[]>([]);
  const [rules, setRules] = useState(DEFAULT_RULES);
  const [policy, setPolicy] = useState<{ allowed?: boolean; violations?: string[]; loading?: boolean; error?: string }>({});
  const [block, setBlock] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<'price' | 'score' | 'map'>('price');
  // chain picked in the sidebar; only Elysium is live today, the rest show as Soon
  const [chainKey] = useState('elysium');
  // BTC, ETH, SOL, BNB and HYPE for the status bar, refreshed every minute
  const [prices, setPrices] = useState<{ symbol: string; price: number; change24h: number | null; image: string | null }[]>([]);
  useEffect(() => {
    const tick = () => { if (!document.hidden) fetch('/api/quarn/prices').then((r) => r.json()).then((j) => { if (j.data?.length) setPrices(j.data); }).catch(() => {}); };
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, []);
  // launchpad that minted each watched token (traced onchain, cached server-side)
  const [pads, setPads] = useState<Record<string, (Pad & { taxPct?: number | null }) | null>>({});
  const padFee = (a: string) => pads[a]?.taxPct ?? null;
  useEffect(() => {
    for (const a of watch) if (!(a in pads)) {
      setPads((p) => ({ ...p, [a]: null }));
      q<(Pad & { taxPct?: number | null }) | null>(`/pad/${a}?v=2`).then((r) => setPads((p) => ({ ...p, [a]: r.data ?? null })));
    }
  }, [watch, pads]);
  const [live, setLive] = useState<{ addr?: string; candles?: Candle[]; trades?: Trade[]; quote?: string; pool?: string; error?: string; at?: number }>({});
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [pools, setPools] = useState<NewPool[] | null>(null);
  type Launch = { pad: Pad | null; website: string | null; x: string | null; telegram: string | null; address: string; name: string; symbol: string; image: string | null; stage: string; progress: number | null; marketCapUsd: number | null; volume24hUsd: number | null; holders: number | null; launchedAt: number | null; graduatedAt: number | null; taxPct: number | null; creator: string | null; curve?: boolean; know?: { key: string; label: string; tip: string; warn?: boolean }[]; fees?: { usd: number; to: 'creator' | 'holders' | 'buyback' | 'split' | 'wallet' } | null };
  /** the launch feed: "top" (migrated past $1M) is optional so an older server or an older copy in this browser still works */
  type Feed = { new: Launch[]; stretch: Launch[]; migrated: Launch[]; top?: Launch[] };
  const [launches, setLaunches] = useState<Feed | null>(null);
  const [ltab, setLtab] = useState<'new' | 'stretch' | 'migrated' | 'top' | 'pairs'>('new');
  const [launchErr, setLaunchErr] = useState<string | null>(null);
  // BasedBot-style filters for the launch lists; facts arrive per row
  // pads: the launchpads to show (empty = all); several can be picked at once and the choice is remembered here
  const [lf, setLf] = useState<{ maxTax: number | null; minHolders: number; paid: boolean; safe: boolean; pads: string[] }>({ maxTax: null, minHolders: 0, paid: false, safe: false, pads: [] });
  useEffect(() => { const saved = readLocal<string[]>('quarn.pads', []); if (Array.isArray(saved) && saved.length) setLf((x) => ({ ...x, pads: saved.filter((n) => typeof n === 'string').slice(0, 20) })); }, []);
  useEffect(() => { writeLocal('quarn.pads', lf.pads); }, [lf.pads]);
  const [lfOpen, setLfOpen] = useState(false);
  // launchpad picker: a dropdown, closed by a click outside it or Escape
  const [padOpen, setPadOpen] = useState(false);
  const padRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!padOpen) return;
    const out = (e: MouseEvent) => { if (!padRef.current?.contains(e.target as Node)) setPadOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setPadOpen(false); };
    document.addEventListener('mousedown', out); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc); };
  }, [padOpen]);
  const rootRef = useRef<HTMLDivElement>(null);
  const facts = useRef<Record<string, Facts>>({});
  const [, factsTick] = useState(0);
  // DEX Paid status for the fresh launches, polled every 30 s (shared server cache)
  const [paidMap, setPaidMap] = useState<Record<string, boolean>>({});
  const [toasts, setToasts] = useState<{ id: string; token: string; symbol: string; image: string | null }[]>([]);
  // unnamed factories group under Other instead of showing a raw address
  const padName = (p: Pad | null | undefined) => (!p || /^Factory 0x/.test(p.name) ? 'Other' : p.name);
  const keep = (token: string, tax: number | null | undefined, holders: number | null | undefined, pad?: Pad | null) => {
    if (lf.pads.length && !lf.pads.includes(padName(pad))) return false;
    if (lf.paid && !(paidMap[token] ?? facts.current[token]?.paid)) return false;
    if (lf.maxTax !== null && tax != null && tax > lf.maxTax) return false;
    if (lf.minHolders && (holders ?? 0) < lf.minHolders) return false;
    const f = facts.current[token];
    if (lf.safe && f && ((f.top10 ?? 0) >= 30 || (f.dev ?? 0) >= 5 || (f.snipers ?? 0) >= 5)) return false;
    return true;
  };
  const onFacts = (token: string) => (f: Facts) => { facts.current[token] = f; factsTick((n) => n + 1); };
  // ── browser alerts: watched tokens getting worse, launches reaching stretch or migrating ──
  const [alertsOn, setAlertsOn] = useState(false);
  useEffect(() => { setAlertsOn(readLocal('quarn.alerts', false) && typeof Notification !== 'undefined' && Notification.permission === 'granted'); }, []);
  const toggleAlerts = async () => {
    if (typeof Notification === 'undefined') return;
    if (alertsOn) { setAlertsOn(false); writeLocal('quarn.alerts', false); return; }
    const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    const on = p === 'granted';
    setAlertsOn(on); writeLocal('quarn.alerts', on);
    if (on) new Notification('Quarn alerts on', { body: 'You will be told when a watched token gets worse or a launch reaches stretch or migrates.' });
  };
  const notify = (title: string, body: string, tag: string) => { if (alertsOn && typeof Notification !== 'undefined' && Notification.permission === 'granted') new Notification(title, { body, tag, icon: '/icon.png' }); };
  const LABEL_RANK: Record<string, number> = { HEALTHY: 4, WATCH: 3, DECAYING: 2, COLLAPSING: 1, DEAD: 0 };
  const seenRating = useRef<Record<string, { score: number | null; label: string | null }>>({});
  useEffect(() => {
    for (const [a, t] of Object.entries(toks)) {
      const r = t.rating; if (!r) continue;
      const prev = seenRating.current[a];
      seenRating.current[a] = { score: r.score, label: r.label };
      if (!prev || prev.score == null || r.score == null) continue;
      const name = t.market?.symbol ?? r.symbol ?? short(a);
      if (prev.score - r.score >= 10) notify(`${name}: score ${prev.score} → ${r.score}`, `Dropped ${prev.score - r.score} points (${r.label}).`, `score-${a}`);
      else if (prev.label && r.label && (LABEL_RANK[r.label] ?? 9) < (LABEL_RANK[prev.label] ?? 9)) notify(`${name} is now ${r.label}`, `Was ${prev.label}, score ${r.score}.`, `label-${a}`);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toks]);
  const seenStage = useRef<{ stretch: Set<string>; migrated: Set<string> } | null>(null);
  useEffect(() => {
    if (!launches) return;
    const now = { stretch: new Set(launches.stretch.map((l) => l.address)), migrated: new Set(launches.migrated.map((l) => l.address)) };
    const prev = seenStage.current;
    seenStage.current = now;
    if (!prev) return;
    for (const l of launches.stretch) if (!prev.stretch.has(l.address)) notify(`${l.symbol} is in stretch`, `${(l.progress ?? 0).toFixed(0)}% to graduation · mc $${num(l.marketCapUsd ?? 0)} on ${brand.chain}`, `stretch-${l.address}`);
    for (const l of launches.migrated) if (!prev.migrated.has(l.address)) notify(`${l.symbol} migrated`, l.curve === false ? `Passed a $40K market cap on ${l.pad?.name ?? brand.chain}.` : `Graduated to a full pool on ${brand.chain}.`, `migrated-${l.address}`);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [launches]);

  const lfCount = (lf.pads.length ? 1 : 0) + (lf.maxTax !== null ? 1 : 0) + (lf.minHolders ? 1 : 0) + (lf.paid ? 1 : 0) + (lf.safe ? 1 : 0);
  const [map, setMap] = useState<{ addr?: string; nodes?: HNode[]; links?: HLink[]; top10?: number; bundle?: BundleInfo; loading?: boolean; error?: string }>({});

  // ── boot: session, saved watchlist and rules ──
  useEffect(() => {
    const w = readLocal<string[]>('quarn.watch', DEFAULT_WATCH).filter((a) => ADDR.test(a));
    const list = w.length ? w : DEFAULT_WATCH;
    const s = readLocal('quarn.sel', list[0]);
    setWatch(list); setSel(list.includes(s) ? s : list[0]);
    setRules(readLocal('quarn.rules', DEFAULT_RULES));
    setReady(true);
    q<{ address: string }>('/me').then((r) => { setApiUp(!r.error || r.error.code === 'SIGNED_OUT'); if (r.data) setMe(r.data.address); });
  }, []);
  useEffect(() => { if (ready) writeLocal('quarn.watch', watch); }, [ready, watch]);
  useEffect(() => { if (ready) writeLocal('quarn.sel', sel); }, [ready, sel]);
  useEffect(() => { if (!ready) return; const id = setTimeout(() => writeLocal('quarn.rules', rules), 400); return () => clearTimeout(id); }, [ready, rules]);

  // ── block height ──
  useEffect(() => {
    let live = true;
    const tick = () => { if (!document.hidden) fetch('/api/quarn/block').then((r) => r.json()).then((j: { block: number | null }) => { if (live && j.block) setBlock(j.block); }).catch(() => {}); };
    tick();
    const id = setInterval(tick, 8000);
    return () => { live = false; clearInterval(id); };
  }, []);

  // ── per-token market + rating ──
  const load = useCallback(async (addr: string) => {
    setToks((t) => ({ ...t, [addr]: { ...t[addr], loading: true, error: undefined } }));
    const [m, r] = await Promise.all([q<Market | null>(`/market/${addr}`), tool<Rating>('quarn_scan_token', { address: addr })]);
    setToks((t) => ({ ...t, [addr]: { ...t[addr], market: m.data ?? t[addr]?.market ?? null, rating: r.data ?? t[addr]?.rating ?? null, loading: false, error: r.error?.message } }));
    // observed buy / sell tax, read from recent swaps onchain

    return r;
  }, []);
  useEffect(() => { if (ready) for (const a of watch) if (!toks[a]) load(a); }, [ready, watch, toks, load]);
  // a scan that failed (API restart, busy RPC) is retried every 20 s, up to 6 times, instead of showing "—" until a manual rescan
  const toksRef = useRef(toks); toksRef.current = toks;
  const retries = useRef<Record<string, number>>({});
  useEffect(() => {
    if (!ready) return;
    const id = setInterval(() => {
      for (const a of watch) {
        const t = toksRef.current[a];
        if (!t || t.loading || t.rating || !t.error) continue;
        const n = retries.current[a] ?? 0;
        if (n < 6) { retries.current[a] = n + 1; void load(a); }
      }
    }, 20_000);
    return () => clearInterval(id);
  }, [ready, watch, load]);

  // ── history for the selected token ──
  const loadHist = useCallback(async () => {
    const r = await q<Point[]>(`/history/${sel}?hours=${hours}`);
    setHist(r.data ?? []);
  }, [sel, hours]);
  useEffect(() => { if (!ready) return; setHist(null); loadHist(); }, [ready, loadHist]);

  // ── approvals for the signed-in wallet ──
  const loadApprovals = useCallback(async () => {
    if (!me) return;
    setAppr({ loading: true }); setPicked(new Set());
    // the public Elysium RPC rate-limits now and then: retry twice before showing an error
    type Scan = { approvals: Approval[]; complete?: boolean; pairsChecked?: number };
    let r = await tool<Scan>('quarn_wallet_approvals', { wallet: me });
    for (let i = 1; i <= 2 && !r.data && /RPC|rate|busy|limit|UNAVAILABLE|reachable|TIMEOUT/i.test(`${r.error?.code} ${r.error?.message}`); i++) {
      setAppr({ loading: true, retry: true });
      await new Promise((s) => setTimeout(s, 3000 * i));
      r = await tool<Scan>('quarn_wallet_approvals', { wallet: me });
    }
    setAppr(r.data ? { rows: r.data.approvals, complete: r.data.complete, checked: r.data.pairsChecked } : { error: r.error?.message ?? 'Could not read approvals' });
  }, [me]);
  useEffect(() => { loadApprovals(); }, [loadApprovals]);

  // this user's daily quota (quarn_budget costs nothing): shown in the Signed in box, refreshed every minute
  const [budget, setBudget] = useState<{ quotaUnits: number; usedUnits: number; remainingUnits: number } | null>(null);
  const loadBudget = useCallback(async () => {
    if (!me) return;
    const r = await tool<{ quotaUnits: number; usedUnits: number; remainingUnits: number }>('quarn_budget', {});
    if (r.data) setBudget(r.data);
  }, [me]);
  useEffect(() => {
    loadBudget();
    const id = setInterval(() => { if (!document.hidden) loadBudget(); }, 60_000);
    // any call that ran out of quota refreshes the box at once (api.ts dispatches this)
    const onSpent = () => loadBudget();
    window.addEventListener('quarn:quota', onSpent);
    return () => { clearInterval(id); window.removeEventListener('quarn:quota', onSpent); };
  }, [loadBudget]);

  const loadHoldings = useCallback(async () => {
    if (!me) return;
    setHold({ loading: true }); setShowDust(false);
    const r = await tool<{ holdings: { token: string; symbol: string | null; amount: number | null }[]; complete?: boolean }>('quarn_wallet_holdings', { wallet: me });
    if (!r.data) { setHold({ error: r.error?.message ?? 'Could not read holdings' }); return; }
    let rows: Hold[] = r.data.holdings.map((h) => ({ token: h.token, symbol: h.symbol, amount: h.amount }));
    // native HYPE (the gas coin) has no Transfer logs: read its balance and price it as WHYPE
    const nat = await q<{ amount: number }>(`/native?address=${me}`);
    if (nat.data && nat.data.amount > 0) rows.unshift({ token: NATIVE, symbol: 'HYPE', amount: nat.data.amount });
    const priced = [...new Set([WHYPE, ...rows.filter((x) => x.token !== NATIVE).map((x) => x.token)])].slice(0, 90);
    const p = await q<Record<string, { priceUsd: number | null; change24h: number | null; image: string | null }>>(`/tokprices?tokens=${priced.join(',')}`);
    rows = rows.map((x) => {
      const pr = p.data?.[x.token === NATIVE ? WHYPE : x.token];
      return { ...x, priceUsd: pr?.priceUsd ?? null, change24h: pr?.change24h ?? null, image: pr?.image ?? LOGOS[x.token] ?? null, valueUsd: pr?.priceUsd != null && x.amount != null ? pr.priceUsd * x.amount : null };
    }).sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1));
    setHold({ rows, complete: r.data.complete });
    // Quarn score for the five largest positions, all at once (each is cached on the server); each badge appears as it lands
    await Promise.all(rows.filter((y) => !isDust(y) && y.token !== NATIVE).slice(0, 5).map(async (x) => {
      const s = await tool<Rating>('quarn_scan_token', { address: x.token });
      if (s.data) setHold((h) => ({ ...h, rows: h.rows?.map((y) => (y.token === x.token ? { ...y, score: s.data!.score, label: s.data!.label } : y)) }));
    }));
  }, [me]);
  useEffect(() => { loadHoldings(); }, [loadHoldings]);

  const cur = toks[sel];
  const rating = cur?.rating ?? null;
  const market = cur?.market ?? null;
  const sym = market?.symbol ?? rating?.symbol ?? short(sel);
  const ok = rating?.breakdown.filter((b) => b.status === 'ok') ?? [];

  // live market: candles + trades every 10s, new pairs every 30s, header price every 30s, rating every 2 min
  const loadLive = useCallback(async () => {
    const tfq = hours <= 1 ? '1h' : hours <= 24 ? '24h' : hours <= 168 ? '7d' : '30d';
    const r = await q<{ pool: string; quote: string; candles: Candle[]; trades: Trade[] } | null>(`/live/${sel}?tf=${tfq}`);
    setLive((prev) => {
      if (!r.data) return prev.addr === sel && prev.trades ? prev : { addr: sel, error: r.error ? 'Loading market data… retrying' : 'No pool found for this token.', at: Date.now() };
      if (prev.addr === sel && prev.trades) {
        const old = new Set(prev.trades.map((x) => x.tx + x.usd));
        const neu = r.data.trades.filter((x) => !old.has(x.tx + x.usd)).map((x) => x.tx + x.usd);
        if (neu.length) { setFresh(new Set(neu)); setTimeout(() => setFresh(new Set()), 1600); }
      }
      return { addr: sel, candles: r.data.candles, trades: r.data.trades, quote: r.data.quote, pool: r.data.pool, at: Date.now() };
    });
  }, [sel, hours]);
  useEffect(() => {
    if (!ready) return;
    loadLive();
    const id = setInterval(() => { if (!document.hidden) loadLive(); }, 10_000);
    return () => clearInterval(id);
  }, [ready, loadLive]);
  // the feed and the pairs paint at once from this browser's last copy, then refresh (and keep refreshing) from the server
  useEffect(() => {
    const feed = readLocal<Feed | null>('quarn.feed', null);
    const pairs = readLocal<NewPool[] | null>('quarn.pairs', null);
    if (feed?.new) { rememberImages([...feed.new, ...feed.stretch, ...feed.migrated, ...(feed.top ?? [])]); setLaunches((cur) => cur ?? feed); }
    if (Array.isArray(pairs)) setPools((cur) => cur ?? pairs);
  }, []);
  useEffect(() => {
    if (!ready) return;
    const tick = () => {
      if (document.hidden) return;
      q<NewPool[]>('/newpools').then((r) => { if (r.data) { rememberImages(r.data); setPools(r.data); writeLocal('quarn.pairs', r.data); } });
      q<Feed>('/launches').then((r) => { if (r.data) { rememberImages([...r.data.new, ...r.data.stretch, ...r.data.migrated, ...(r.data.top ?? [])]); setLaunches(r.data); setLaunchErr(null); writeLocal('quarn.feed', r.data); } else if (r.error) setLaunchErr(r.error.message); });
    };
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, [ready]);
  useEffect(() => {
    if (!ready) return;
    const m = setInterval(() => { if (!document.hidden) q<Market | null>(`/market/${sel}`).then((r) => { if (r.data) setToks((t) => ({ ...t, [sel]: { ...t[sel], market: r.data } })); }); }, 30_000);
    const s = setInterval(() => { if (!document.hidden) tool<Rating>('quarn_scan_token', { address: sel }).then((r) => { if (r.data) setToks((t) => ({ ...t, [sel]: { ...t[sel], rating: r.data } })); }); }, 120_000);
    return () => { clearInterval(m); clearInterval(s); };
  }, [ready, sel]);
  // top traders, from the latest swaps we hold (GeckoTerminal returns up to 300)
  const traders = useMemo(() => {
    if (live.addr !== sel || !live.trades) return [];
    const m = new Map<string, { wallet: string; bought: number; sold: number; boughtAmt: number; soldAmt: number; buys: number; sells: number }>();
    for (const x of live.trades) {
      const r = m.get(x.wallet) ?? { wallet: x.wallet, bought: 0, sold: 0, boughtAmt: 0, soldAmt: 0, buys: 0, sells: 0 };
      if (x.kind === 'buy') { r.bought += x.usd; r.boughtAmt += x.amount; r.buys++; } else { r.sold += x.usd; r.soldAmt += x.amount; r.sells++; }
      m.set(x.wallet, r);
    }
    // realised PnL only for wallets that both bought and sold in this window; the rest rank by volume
    return [...m.values()].map((r) => ({ ...r, pnl: r.buys && r.sells ? r.sold - r.bought : null as number | null }))
      .sort((a, b) => (a.pnl === null ? 1 : 0) - (b.pnl === null ? 1 : 0) || (b.pnl ?? 0) - (a.pnl ?? 0) || (b.bought + b.sold) - (a.bought + a.sold)).slice(0, 30);
  }, [live, sel]);
  const [, force] = useState(0);
  useEffect(() => { const id = setInterval(() => force((n) => n + 1), 1000); return () => clearInterval(id); }, []);

  // observed tax for the open token only; cached 30 min in this browser to spare the RPC
  useEffect(() => {
    if (!ready) return;
    const key = `quarn.tax.${sel}`;
    const c = readLocal<{ at: number; v: Tax } | null>(key, null);
    if (c && Date.now() - c.at < 30 * 60_000) { setToks((t) => ({ ...t, [sel]: { ...t[sel], tax: c.v } })); return; }
    tool<Tax>('quarn_token_tax', { address: sel }).then((x) => {
      if (x.data) writeLocal(key, { at: Date.now(), v: x.data });
      setToks((t) => ({ ...t, [sel]: { ...t[sel], tax: x.data ?? null } }));
    });
  }, [ready, sel]);
  useEffect(() => {
    if (!ready) return;
    for (const a of watch) { const c = readLocal<{ at: number; v: Tax } | null>(`quarn.tax.${a}`, null); if (c) setToks((t) => ({ ...t, [a]: { ...t[a], tax: c.v } })); }
  }, [ready, watch]);

  async function rescan() { await load(sel); if (view === 'map') loadMap(true); }
  const loadMap = useCallback(async (force = false) => {
    if (!force && map.addr === sel && (map.nodes || map.loading)) return;
    setMap({ addr: sel, loading: true });
    const r = await tool<{ nodes: HNode[]; links: HLink[]; top10Share: number; bundle: BundleInfo }>('quarn_holder_map', { address: sel });
    setMap(r.data ? { addr: sel, nodes: r.data.nodes, links: r.data.links, top10: r.data.top10Share, bundle: r.data.bundle ?? null } : { addr: sel, error: r.error?.message ?? 'Could not map holders' });
  }, [sel, map.addr, map.nodes, map.loading]);
  useEffect(() => { if (ready && view === 'map') loadMap(); }, [ready, view, loadMap]);
  // warm the bubble map in the background right after a token opens, so the tab is instant when clicked
  useEffect(() => { if (!ready) return; const id = setTimeout(() => loadMap(), 1200); return () => clearTimeout(id); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, sel]);
  // every new rating is a new stored point: refresh the timeline when one lands
  const stamp = rating?.evaluatedAt;
  useEffect(() => { if (ready && stamp) loadHist(); }, [ready, stamp, loadHist]);

  function addToken(e: React.FormEvent) {
    e.preventDefault();
    const a = add.trim().toLowerCase();
    if (!ADDR.test(a)) { setAddErr('Paste a token address: 0x + 40 hex'); return; }
    setAddErr(null); setAdd('');
    if (!watch.includes(a)) setWatch((w) => [a, ...w].slice(0, 20));
    setSel(a);
  }
  function removeToken(a: string) {
    const next = watch.filter((x) => x !== a);
    setWatch(next.length ? next : DEFAULT_WATCH);
    if (sel === a) setSel((next.length ? next : DEFAULT_WATCH)[0]);
  }

  async function checkPolicy() {
    setPolicy({ loading: true });
    const r = await tool<{ allowed: boolean; violations: string[] }>('quarn_check_policy', { rules, action: { kind: 'swap', token: sel, amountUsd: 100, venue: market?.dex } });
    setPolicy(r.data ? { allowed: r.data.allowed, violations: r.data.violations } : { error: r.error?.message ?? 'Check failed' });
  }

  async function prepareRevoke() {
    if (!me || !appr.rows) return;
    const pairs = appr.rows.filter((a) => picked.has(`${a.token}:${a.spender}`)).map((a) => ({ token: a.token, spender: a.spender }));
    if (!pairs.length) return;
    const r = await tool<{ transactions: Tx[] }>('quarn_prepare_revoke', { wallet: me, pairs });
    if (r.data) setGate((g) => [...r.data!.transactions.map((t, i) => ({ ...t, id: `${Date.now()}-${i}`, state: 'waiting' as const })), ...g]);
    else setAppr((a) => ({ ...a, error: r.error?.message }));
    setPicked(new Set());
  }

  async function sign(item: GateItem) {
    const set = (p: Partial<GateItem>) => setGate((g) => g.map((x) => (x.id === item.id ? { ...x, ...p } : x)));
    set({ state: 'signing', note: undefined });
    try { const hash = await sendPrepared(item); set({ state: 'sent', hash }); }
    catch (e) { const c = (e as { code?: number }).code; set(c === 4001 ? { state: 'declined', note: 'Declined in your wallet' } : { state: 'failed', note: (e as Error).message?.split('\n')[0] || 'Wallet error' }); }
  }

  const waiting = gate.filter((g) => g.state === 'waiting' || g.state === 'signing').length;
  const stats = useMemo(() => [
    { k: 'Score', v: rating?.score ?? '—' },
    { k: 'Confidence', v: rating ? rating.confidence.toFixed(2) : '—' },
    { k: 'Liquidity', v: usd(market?.liquidityUsd) },
    { k: 'Price', v: usd(market?.priceUsd) },
    { k: 'Tax B/S', v: taxTxt(cur?.tax, padFee(sel)) },
    { k: '24h', v: market?.change24h === null || market?.change24h === undefined ? '—' : `${market.change24h > 0 ? '+' : ''}${market.change24h.toFixed(1)}%` },
  ], [rating, market, cur?.tax, pads, sel]);

  // launchpads that have rows in the launch feed (the rest only appear under Pairs)
  const feedPads = useMemo(() => [...new Set([...(launches?.new ?? []), ...(launches?.stretch ?? []), ...(launches?.migrated ?? []), ...(launches?.top ?? [])].map((l) => padName(l.pad)))],
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [launches]);
  // every launchpad present in the data gets a chip, unknown ones included, so no runner is filtered out by default
  const padsSeen = useMemo(() => {
    const m = new Map<string, [string, Pad | null, number]>();
    const add = (p: Pad | null | undefined) => { const n = padName(p); const x = m.get(n); m.set(n, [n, p ?? null, (x?.[2] ?? 0) + 1]); };
    for (const l of [...(launches?.new ?? []), ...(launches?.stretch ?? []), ...(launches?.migrated ?? []), ...(launches?.top ?? [])]) add(l.pad);
    for (const p of pools ?? []) if (p.token) add(p.pad);
    return [...m.values()].sort((a, b) => (a[0] === 'Other' ? 1 : b[0] === 'Other' ? -1 : b[2] - a[2]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [launches, pools]);

  // poll DEX Paid for New + Stretch; a flip from unpaid to paid shows a toast for 30 s (and a browser alert when on)
  const paidSeen = useRef<Record<string, boolean> | null>(null);
  useEffect(() => {
    if (!launches) return;
    const list = [...launches.new, ...launches.stretch].slice(0, 20);
    if (!list.length) return;
    let live = true;
    const run = () => {
      if (document.hidden) return;
      fetch(`/api/quarn/paid?tokens=${list.map((l) => l.address).join(',')}`).then((r) => r.json()).then((j: { data?: Record<string, { paid: boolean }> }) => {
        if (!live || !j.data) return;
        const now: Record<string, boolean> = {};
        for (const [a, v] of Object.entries(j.data)) now[a] = v.paid;
        const prev = paidSeen.current;
        for (const l of list) {
          if (!now[l.address] || !prev || prev[l.address] !== false) continue;
          const id = `${l.address}-${Date.now()}`;
          setToasts((t) => [...t, { id, token: l.address, symbol: l.symbol, image: l.image }].slice(-4));
          setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 30_000);
          notify(`${l.symbol} paid DexScreener`, 'Paid DexScreener profile just went live.', `paid-${l.address}`);
        }
        paidSeen.current = { ...(prev ?? {}), ...now };
        setPaidMap((m) => ({ ...m, ...now }));
      }).catch(() => {});
    };
    run();
    const id = setInterval(run, 30_000);
    return () => { live = false; clearInterval(id); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [launches?.new.map((l) => l.address).join(','), launches?.stretch.map((l) => l.address).join(',')]);

  return (
    <div className="cm db" ref={rootRef}>
      {toasts.length > 0 && (
        <div className="db-toasts" role="status" aria-live="polite">
          {toasts.map((t) => (
            <button type="button" key={t.id} className="db-toast" onClick={() => { if (ADDR.test(t.token)) { setWatch((w) => (w.includes(t.token) ? w : [t.token, ...w].slice(0, 20))); setSel(t.token); } setToasts((x) => x.filter((y) => y.id !== t.id)); }}>
              <img className="ds" src="/api/quarn/img?u=https%3A%2F%2Fdexscreener.com%2Ffavicon.png" alt="" width={18} height={18} />
              {t.image && <img className="tk" src={t.image} alt="" width={26} height={26} />}
              <span><b>{t.symbol} paid DexScreener</b><small>DEX Paid just went live · click to open</small></span>
              <i className="bar" />
            </button>
          ))}
        </div>
      )}
      <aside className="cm-side" aria-label="Watchlist and navigation">
        <Link href="/" className="cm-logo"><Mark size={18} /> Quarn</Link>
        <form onSubmit={addToken} className="db-add">
          <label className="cm-search">
            <span className="sr-only">Check a token address</span><Search size={13} className="db-search-ic" aria-hidden />
            <input value={add} onChange={(e) => setAdd(e.target.value)} placeholder="Paste a token 0x…" spellCheck={false} aria-invalid={Boolean(addErr)} />
            <button type="submit" aria-label="Check token"><Plus size={14} aria-hidden /></button>
          </label>
          {addErr && <small className="db-err" role="alert">{addErr}</small>}
        </form>
        <p className="cm-h">Watched</p>
        <ul className="cm-tokens db-scroll">
          {watch.map((a) => {
            const t = toks[a];
            return (
              <li key={a} className="db-tokrow">
                <button type="button" className={`cm-tok ${a === sel ? 'on' : ''}`} onClick={() => setSel(a)} aria-current={a === sel}>
                  <Avatar m={t?.market} addr={a} pad={pads[a]} />
                  <span><b>{t?.market?.symbol ?? t?.rating?.symbol ?? short(a)}</b><small className="cm-tok-sub"><BrandLogo name="elysium" size={10} />{t?.loading && !t.rating ? 'scanning…' : `${t?.rating?.score ?? '—'}${(() => { const e = effTax(t?.tax, padFee(a)); return e ? ` · tax ${Math.max(e.buy ?? 0, e.sell ?? 0)}%` : ''; })()}`}</small></span>
                  {t?.rating?.label ? <Badge size="sm" tone={labelTone(t.rating.label)}>{t.rating.label}</Badge> : t?.loading ? <Loader2 className="db-spin" aria-hidden /> : null}
                </button>
                <button type="button" className="db-x" onClick={() => removeToken(a)} aria-label={`Remove ${t?.market?.symbol ?? a} from watchlist`}><X aria-hidden /></button>
              </li>
            );
          })}
        </ul>
        <p className="cm-h">Chains</p>
        <ChainPicker side sel={chains} onChange={setChains} />
        <p className="cm-h">Menu</p>
        <nav className="cm-navl db-nav">
          <Link href="/" aria-current="page"><Gauge aria-hidden /> Overview</Link>
          <Link href="/keys"><KeyRound aria-hidden /> API keys</Link>
          {owner && <Link href="/usage"><BarChart3 aria-hidden /> Usage</Link>}
          <a href={docsHref('')}><BookOpen aria-hidden /> Docs</a>
        </nav>
        <nav className="db-social" aria-label="Quarn community">
          {([
            ['x', socials.x, 'X', <svg key="x" viewBox="0 0 24 24" fill="currentColor"><path d="M18.9 2H22l-7.6 8.7L23.3 22h-7l-5.5-7.2L4.5 22H1.4l8.1-9.3L1 2h7.2l5 6.6zm-1.2 18h1.7L7.4 3.9H5.6z" /></svg>],
          ] as const).map(([k, url, label, icon]) => url
            ? <a key={k} href={url} target="_blank" rel="noreferrer" aria-label={label} title={label}>{icon}</a>
            : <span key={k} className="off" title={`${label} link not set yet`} aria-label={`${label} (not set yet)`}>{icon}</span>)}
          <a href={docsHref('')} aria-label="Docs" title="Docs"><BookOpen aria-hidden /></a>
          <Link href="/keys" aria-label="Settings" title="Settings"><Settings aria-hidden /></Link>
          <button type="button" onClick={signOut} aria-label="Log out" title="Log out"><LogOut aria-hidden /></button>
        </nav>
        <div className="cm-budget db-me">
          <span className="cm-h">Signed in</span>
          <b className="db-addr">{me ? short(me) : '…'}</b>
          {budget && (() => {
            const left = Math.max(0, budget.remainingUnits);
            const pct = budget.quotaUnits ? Math.min(100, (left / budget.quotaUnits) * 100) : 0;
            return (
              <div className={`db-quota ${pct <= 10 ? 'low' : ''}`}>
                <div className="db-quota-row">
                  <span className="db-quota-l">Daily quota
                    <button type="button" className="db-qi" aria-label="What is the daily quota?" aria-describedby="db-qtip">
                      <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden><circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" strokeWidth="1.4" /><path d="M8 4.6v4.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /><circle cx="8" cy="11.2" r=".95" fill="currentColor" /></svg>
                    </button>
                    <span className="db-qtip" id="db-qtip" role="tooltip">
                      <b>Your daily allowance for Quarn checks.</b>
                      Every check that reads the chain costs units: a scan 1, a one-click Check 3, holders or tax 1, wallet holdings or approvals 1. Charts, prices and the launch list are free.
                      <span>{budget.quotaUnits} units per signed-in wallet, reset at 00:00 UTC. Unused units do not carry over.</span>
                    </span>
                  </span>
                  <b>{Math.round(left)} / {budget.quotaUnits}</b>
                </div>
                <div className="db-quota-bar" role="meter" aria-label="Daily quota left" aria-valuemin={0} aria-valuemax={budget.quotaUnits} aria-valuenow={Math.round(left)}><i style={{ width: `${pct}%` }} /></div>
                <small>{left > 0 ? `units left · resets in ${untilReset()}` : `Used up · resets in ${untilReset()} (00:00 UTC)`}</small>
              </div>
            );
          })()}
          <PhoneSignIn wallet={me} />
          <button type="button" className="db-out" onClick={signOut}><LogOut aria-hidden /> Log out</button>
        </div>
      </aside>

      <section className="cm-main">
        <Resizer root={rootRef} name="--side-w" axis="x" dir={1} min={180} max={360} initial={220} label="Left sidebar width" className="db-rz-left" />
        <Resizer root={rootRef} name="--right-w" axis="x" dir={-1} min={280} max={560} initial={360} label="Right sidebar width" className="db-rz-right" />
        <header className="cm-head db-head">
          <div className="cm-id">
            <Avatar m={market} addr={sel} size={30} pad={pads[sel]} linkPad />
            <span>
              <b>{sym}</b> {rating?.label && <Badge size="sm" tone={labelTone(rating.label)}>{rating.label}</Badge>}
              <small className="db-idl">
                <button type="button" onClick={() => { navigator.clipboard?.writeText(sel); setCopied(true); setTimeout(() => setCopied(false), 1200); }} aria-label="Copy token address">{short(sel)} {copied ? <Check aria-hidden /> : <Copy aria-hidden />}</button>
                · <a href={`${EXPLORER}/token/${sel}`} target="_blank" rel="noreferrer"><BrandLogo name="elysium" size={11} /> {brand.chain} <ExternalLink aria-hidden /></a>
              </small>
            </span>
          </div>
          <select className="db-mob" value={sel} onChange={(e) => setSel(e.target.value)} aria-label="Token">
            {watch.map((a) => <option key={a} value={a}>{toks[a]?.market?.symbol ?? short(a)}</option>)}
          </select>
          <div className="cm-stats">{stats.map((s) => <div key={s.k} className="cm-stat"><small>{s.k}</small><b>{s.v}</b></div>)}</div>
          <ChainPicker sel={chains} onChange={setChains} />
          <div className="cm-tf" role="group" aria-label="History window">
            {TF.map((x) => <button type="button" key={x.k} className={hours === x.h ? 'on' : ''} aria-pressed={hours === x.h} onClick={() => setHours(x.h)}>{x.k}</button>)}
          </div>
          <button type="button" className={`cm-btn db-bell ${alertsOn ? 'on' : ''}`} onClick={toggleAlerts} aria-pressed={alertsOn} title={alertsOn ? 'Alerts on: click to turn off' : 'Turn on browser alerts'}>{alertsOn ? <Bell aria-hidden /> : <BellOff aria-hidden />}</button>
          <button type="button" className="cm-btn" onClick={rescan} disabled={cur?.loading}>{cur?.loading ? <Loader2 className="db-spin" aria-hidden /> : <RefreshCw aria-hidden />} Rescan</button>
        </header>

        <div className="cm-chart">
          <div className="db-view" role="tablist" aria-label="Chart view">
            <button type="button" role="tab" aria-selected={view === 'price'} className={view === 'price' ? 'on' : ''} onClick={() => setView('price')}>Price</button>
            <button type="button" role="tab" aria-selected={view === 'score'} className={view === 'score' ? 'on' : ''} onClick={() => setView('score')}>Score history</button>
            <button type="button" role="tab" aria-selected={view === 'map'} className={view === 'map' ? 'on' : ''} onClick={() => setView('map')}>Bubble map</button>
          </div>
          {view === 'map' ? (
            <div className="db-map">
              {map.loading || map.addr !== sel ? <p className="db-note">Reading holders and launch bundlers of {sym} on {brand.chain}…</p>
                : map.error ? <p className="db-note err">{map.error}</p>
                : map.nodes?.length ? <><BubbleMap nodes={map.nodes} links={map.links ?? []} bundle={map.bundle} /><span className="db-maptop">Top 10 hold {map.top10}% · {map.nodes.length} holders active recently</span></>
                : <p className="db-note">No holders found in the recent window.</p>}
            </div>
          ) : view === 'price' ? (
            <>
              <ProChart key={`${chainKey}:${sel}`} chain={chainKey} token={sel} pool={(live.addr === sel ? live.pool : null) ?? (market as MarketFull | null)?.pair ?? null} quoteAddr={(market as MarketFull | null)?.quoteAddress ?? null} sym={sym} quote={(market as MarketFull | null)?.quote} quoteUsd={market?.priceUsd && (market as MarketFull | null)?.priceNative ? market.priceUsd / (market as MarketFull).priceNative! : null} mcapPerPrice={market?.marketCap && market?.priceUsd ? market.marketCap / market.priceUsd : null} />
              <TokenInfoPanel key={`ti:${sel}`} token={sel} />
            </>
          ) : <>
          <ScoreChart points={hist ?? []} hours={hours} />
          <div className="cm-ticker">
            <span className="on">score</span><span>stored ratings</span>
            <b>{hist === null ? 'loading…' : `${hist.length} in ${TF.find((t) => t.h === hours)?.k}${rating ? ` · last ${ago(rating.evaluatedAt)} ago` : ''}`}</b>
          </div>
          {hist !== null && hist.length < 2 && (
            <p className="db-note">{hist.length ? 'Only 1 rating stored in this window.' : 'No ratings stored in this window yet.'} Each scan adds a point; a watch from your agent adds one on every check.</p>
          )}
          </>}
          {cur?.error && <p className="db-note err" role="alert">{cur.error}</p>}
        </div>

        <div className="cm-bottom">
          <Resizer root={rootRef} name="--bot-h" axis="y" dir={-1} min={160} max={() => Math.round(window.innerHeight * 0.65)} initial={300} label="Bottom panel height" className="db-rz-bot" />
          <Resizer root={rootRef} name="--split" axis="x" dir={1} min={35} max={80} initial={55} unit="%" label="Transactions and approvals split" className="db-rz-split" />
          <div className="cm-pane db-scroll">
            <div className="cm-tabs" role="tablist">
              <button type="button" role="tab" aria-selected={tab === 'trades'} className={tab === 'trades' ? 'on' : ''} onClick={() => setTab('trades')}><span className="db-live"><i /></span> Transactions</button>
              <button type="button" role="tab" aria-selected={tab === 'traders'} className={tab === 'traders' ? 'on' : ''} onClick={() => setTab('traders')}>Top traders</button>
              <button type="button" role="tab" aria-selected={tab === 'signals'} className={tab === 'signals' ? 'on' : ''} onClick={() => setTab('signals')}>Signals</button>
              <button type="button" role="tab" aria-selected={tab === 'flags'} className={tab === 'flags' ? 'on' : ''} onClick={() => setTab('flags')}>Flags {rating?.flags.length ? `(${rating.flags.length})` : ''}</button>
              <button type="button" role="tab" aria-selected={tab === 'checks'} className={tab === 'checks' ? 'on' : ''} onClick={() => setTab('checks')}>Deep checks</button>
            </div>
            {tab === 'trades' ? (
              <div className="cm-table">
                <div className="cm-row db-tr th"><span>Date</span><span>Type</span><span className="n">USD</span><span className="n">{sym}</span><span className="n">{live.quote || 'Quote'}</span><span className="n">Price</span><span className="r">Trader</span><span className="r">Txn</span></div>
                {live.addr === sel && live.trades?.length ? live.trades.slice(0, 60).map((x) => (
                  <div key={x.tx + x.usd} className={`cm-row db-tr ${x.kind} ${fresh.has(x.tx + x.usd) ? 'enter' : ''}`}>
                    <span className="muted">{ago(x.ts)} ago</span><span className="side">{x.kind === 'buy' ? '↑ Buy' : '↓ Sell'}</span>
                    <span className="n c">{x.usd < 0.01 ? '<0.01' : num(x.usd)}</span><span className="n c">{num(x.amount)}</span><span className="n c">{num(x.quoteAmount)}</span>
                    <span className="n c">${x.price >= 1 ? x.price.toFixed(3) : x.price.toPrecision(4)}</span>
                    <span className="r t">{x.wallet.slice(2, 8)}</span>
                    <span className="r"><a href={`${EXPLORER}/tx/${x.tx}`} target="_blank" rel="noreferrer" aria-label="Open transaction"><ExternalLink aria-hidden /></a></span>
                  </div>
                )) : <p className="db-empty">{live.addr === sel && live.error ? live.error : 'Loading trades…'}</p>}
              </div>
            ) : tab === 'traders' ? (
              <div className="cm-table">
                <div className="cm-row db-tt th"><span>Rank</span><span>Trader</span><span className="n">Bought</span><span className="n">Sold</span><span className="n">PnL</span><span className="r">Txns</span></div>
                {traders.length ? traders.map((r, i) => (
                  <div key={r.wallet} className="cm-row db-tt">
                    <span className="muted">#{i + 1}</span>
                    <a className="t" href={`${EXPLORER}/address/${r.wallet}`} target="_blank" rel="noreferrer">{short(r.wallet)}</a>
                    <span className="n"><b className="down">${num(r.bought)}</b><small>{num(r.boughtAmt)} / {r.buys} txns</small></span>
                    <span className="n"><b className="up">${num(r.sold)}</b><small>{num(r.soldAmt)} / {r.sells} txns</small></span>
                    <span className={`n pnl ${r.pnl === null ? 'muted' : r.pnl >= 0 ? 'up' : 'down'}`} title={r.pnl === null ? 'Only one side of this wallet\'s trades is in the window' : undefined}>{r.pnl === null ? '—' : `${r.pnl >= 0 ? '' : '-'}$${num(Math.abs(r.pnl))}`}</span>
                    <span className="r">{r.buys + r.sells}</span>
                  </div>
                )) : <p className="db-empty">{live.addr === sel && live.error ? live.error : 'Loading traders…'}</p>}
                {traders.length > 0 && <p className="db-hint" style={{ marginTop: 6 }}>From the latest {live.trades?.length} swaps on this pool · PnL only where a wallet bought and sold in that window</p>}
              </div>
            ) : tab === 'signals' ? (
              <div className="cm-table">
                <div className="cm-row db-sig th"><span>Signal</span><span>Raw</span><span>Score</span><span className="r">Weight</span></div>
                {rating?.breakdown.map((b) => (
                  <div key={b.signal} className={`cm-row db-sig ${b.status !== 'ok' ? 'off' : ''}`}><span className="t">{b.signal}</span><span>{fmtRaw(b.raw)}</span><span>{b.score === null ? 'missing' : Math.round(b.score)}</span><span className="r">{Math.round(b.weight * 100)}%</span></div>
                )) ?? <p className="db-empty">{cur?.loading ? 'Scanning…' : 'No rating yet.'}</p>}
              </div>
            ) : tab === 'checks' ? (
              <DeepChecks token={sel} sym={sym} me={me} />
            ) : (
              <ul className="db-flags">
                {rating?.flags.length ? rating.flags.map((f) => <li key={f}><ShieldAlert aria-hidden /> {f}</li>) : <li className="db-empty">No flags on this rating.</li>}
              </ul>
            )}
          </div>
          <div className="cm-pane db-scroll">
            <div className="db-wtabs">
              <div className="db-ltabs" role="tablist" aria-label="My wallet">
                <button type="button" role="tab" aria-selected={wtab === 'holdings'} className={wtab === 'holdings' ? 'on' : ''} onClick={() => setWtab('holdings')}>Holdings{hold.rows && <span>{hold.rows.filter((h) => !isDust(h)).length}</span>}</button>
                <button type="button" role="tab" aria-selected={wtab === 'approvals'} className={wtab === 'approvals' ? 'on' : ''} onClick={() => setWtab('approvals')}>
                  Approvals{appr.rows && <span className={appr.rows.some((a) => a.risk === 'high') ? 'bad' : ''}>{appr.rows.length}</span>}
                </button>
                <button type="button" role="tab" aria-selected={wtab === 'leaders'} className={wtab === 'leaders' ? 'on' : ''} onClick={() => setWtab('leaders')}>Leaders</button>
              </div>
              {wtab !== 'leaders' && <button type="button" className="db-mini" onClick={wtab === 'holdings' ? loadHoldings : loadApprovals} disabled={wtab === 'holdings' ? hold.loading : appr.loading} aria-label={wtab === 'holdings' ? 'Reload holdings' : 'Reload approvals'}><RefreshCw aria-hidden /></button>}
            </div>
            {wtab === 'leaders' ? <Leaders me={me} /> : wtab === 'holdings' ? (
              hold.loading ? <p className="db-empty">Reading every token {me ? short(me) : 'your wallet'} holds on {brand.chain}…</p>
              : hold.error ? (
                <div className="db-empty">
                  <p className="err">Couldn&apos;t read holdings for {me ? short(me) : 'your wallet'}: {hold.error}.</p>
                  <button type="button" className="db-act" onClick={loadHoldings}>Try again</button>
                </div>
              )
              : !hold.rows?.length ? (
                <div className="db-empty">
                  <p>{me ? short(me) : 'This wallet'} holds no tokens on {brand.chain} yet.</p>
                  <p className="db-hint">Bridge HYPE or buy a token and it shows up here, valued in USD with its Quarn score.</p>
                </div>
              )
              : (() => {
                const main = hold.rows.filter((h) => !isDust(h));
                const dust = hold.rows.length - main.length;
                const total = main.reduce((s, h) => s + (h.valueUsd ?? 0), 0);
                const shown = showDust ? hold.rows : main;
                return (
                  <div className="db-hold">
                    <div className="db-hold-sum"><span>Wallet value</span><b>{usd(total)}</b><small>{main.length} token{main.length === 1 ? '' : 's'}</small></div>
                    <ul>
                      {shown.map((h) => (
                        <li key={h.token}>
                          <button type="button" disabled={h.token === NATIVE} onClick={() => { setWatch((w) => (w.includes(h.token) ? w : [h.token, ...w].slice(0, 20))); setSel(h.token); }} title={h.token === NATIVE ? 'Native HYPE, the gas coin on Elysium' : `Open ${h.symbol ?? h.token} in the dashboard`}>
                            <span className="av" style={h.image ? undefined : { background: gradOf(h.token) }}>{h.image ? <img src={h.image} alt="" /> : (h.symbol ?? '?').slice(0, 2)}</span>
                            <span className="nm"><b>{h.symbol ?? short(h.token)}</b><small>{h.amount == null ? '—' : num(h.amount)}{h.priceUsd != null ? ` · ${usd(h.priceUsd)}` : ''}</small></span>
                            <span className="sc">{h.label ? <Badge size="sm" tone={labelTone(h.label)}>{h.score ?? '—'}</Badge> : null}</span>
                            <span className="vl"><b>{h.valueUsd == null ? '—' : usd(h.valueUsd)}</b>{h.change24h != null && <small className={h.change24h >= 0 ? 'up' : 'dn'}>{h.change24h >= 0 ? '+' : ''}{h.change24h.toFixed(1)}%</small>}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    {dust > 0 && <button type="button" className="db-hold-more" onClick={() => setShowDust((v) => !v)}>{showDust ? 'Hide' : 'Show'} {dust} token{dust === 1 ? '' : 's'} with no market or under $0.01</button>}
                    <p className="db-hint">{hold.complete === true ? 'Every token this wallet ever received, checked for a balance now.' : hold.complete === false ? 'This wallet received too many tokens to read all at once: recent ones only.' : 'Tokens this wallet received recently.'} Scores for the five largest; click one to open it.</p>
                  </div>
                );
              })()
            ) : appr.loading ? <p className="db-empty">{appr.retry ? 'The Elysium RPC is busy, retrying…' : `Reading every approval ${me ? short(me) : 'your wallet'} has given on ${brand.chain}…`}</p>
              : appr.error ? (
                <div className="db-empty">
                  <p className="err">Couldn&apos;t read approvals for {me ? short(me) : 'your wallet'}: {appr.error}.</p>
                  <p>Your approvals live onchain, so nothing is lost. Quarn lists every token you allowed a contract to spend, flags unlimited or unknown spenders, and lets you prepare a revoke that you sign yourself.</p>
                  <button type="button" className="db-act" onClick={loadApprovals}>Try again</button>
                </div>
              )
              : !appr.rows?.length ? (
                <div className="db-empty">
                  <p className="ok-line"><Check aria-hidden /> Nothing to revoke.</p>
                  <p>{appr.complete === false
                    ? `No live approval among the ${appr.checked ?? 0} most recent ones from ${me ? short(me) : 'this wallet'}. It has given too many to read them all at once, so older ones were not checked.`
                    : appr.complete !== true
                      ? `No live approval from ${me ? short(me) : 'this wallet'} in recent blocks.`
                      : appr.checked
                        ? `${me ? short(me) : 'This wallet'} has given ${appr.checked} approval${appr.checked === 1 ? '' : 's'} on ${brand.chain} over its whole history, and every one is used up or already revoked.`
                        : `${me ? short(me) : 'This wallet'} has never approved a contract to spend its tokens on ${brand.chain}.`}</p>
                  <p className="db-hint">When a dapp asks to spend your tokens, the approval shows up here with its risk, and you can revoke it in one transaction you sign yourself.</p>
                </div>
              )
              : (
                <div className="cm-table">
                  <div className="cm-row cm-ap db-ap th"><span /><span>Spender</span><span>Token</span><span>Amount</span><span className="r">Risk</span></div>
                  {appr.rows.map((a) => {
                    const id = `${a.token}:${a.spender}`;
                    return (
                      <label key={id} className="cm-row cm-ap db-ap">
                        <input type="checkbox" checked={picked.has(id)} onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(id); else n.delete(id); return n; })} aria-label={`Select ${a.symbol ?? 'token'} approval for ${a.spenderLabel ?? a.spender}`} />
                        <span className="t" title={a.spender}>{a.spenderLabel ?? short(a.spender)}</span><span>{a.symbol ?? short(a.token)}</span><span>{a.unlimited ? 'Unlimited' : 'Limited'}</span>
                        <span className="r"><Badge size="sm" tone={a.risk === 'high' ? 'bad' : a.risk === 'medium' ? 'decaying' : 'healthy'}>{a.risk}</Badge></span>
                      </label>
                    );
                  })}
                  <button type="button" className="db-act" disabled={!picked.size} onClick={prepareRevoke}>Prepare revoke{picked.size ? ` (${picked.size})` : ''}</button>
                  <p className="db-hint">{appr.complete === true ? `Checked all ${appr.checked} approvals this wallet has given, live ones listed.` : appr.complete === false ? `Checked the ${appr.checked} most recent approvals; this wallet has too many to read all at once.` : 'Live approvals from recent blocks.'}</p>
                </div>
              )}
          </div>
        </div>
      </section>

      <aside className="cm-right db-scroll" aria-label="Rules, signals and approvals waiting for you">
        <TokenPanel m={market as MarketFull | null} sym={sym} />
        <div className="cm-box">
          <div className="cm-box-h"><span><span className="db-live"><i /></span> Launches on {brand.chain}</span><span className="db-hint">live · {feedPads.length} launchpads</span></div>
          <div className="db-lfbar">
            <button type="button" className={lfCount ? 'on' : ''} onClick={() => setLfOpen((o) => !o)} aria-expanded={lfOpen}>Filters{lfCount ? ` · ${lfCount}` : ''}</button>
            <button type="button" className={`db-paidchip ${lf.paid ? 'on' : ''}`} onClick={() => setLf((x) => ({ ...x, paid: !x.paid }))} aria-pressed={lf.paid} title="Only tokens with a paid DexScreener profile"><img src="/api/quarn/img?u=https%3A%2F%2Fdexscreener.com%2Ffavicon.png" alt="" width={12} height={12} />DEX Paid</button>
            {lfCount > 0 && <button type="button" onClick={() => setLf({ maxTax: null, minHolders: 0, paid: false, safe: false, pads: [] })}>Clear</button>}
          </div>
          {(() => {
            const padIcon = (pad: Pad | null) => (pad?.icon ? <img src={pad.icon} alt="" width={14} height={14} /> : <i style={{ background: pad?.color ?? '#8A8FA0' }}>{pad?.short ?? '?'}</i>);
            const picked = padsSeen.filter(([n]) => lf.pads.includes(n));
            const total = padsSeen.reduce((s, [, , n]) => s + n, 0);
            const shown = picked.length ? picked.reduce((s, [, , n]) => s + n, 0) : total;
            // tick any number of launchpads; "All launchpads" clears the selection. The menu stays open while ticking.
            const choose = (name: string | null) => {
              const next = name === null ? [] : lf.pads.includes(name) ? lf.pads.filter((n) => n !== name) : [...lf.pads, name];
              setLf((x) => ({ ...x, pads: next }));
              if (name === null) { setPadOpen(false); return; }
              // launchpads in the launch feed stay on it; others (a DEX, a wallet deploy) only have pairs
              if (next.length && next.every((n) => !feedPads.includes(n))) setLtab('pairs');
              else if (ltab === 'pairs' && next.some((n) => feedPads.includes(n))) setLtab('new');
            };
            const on = (name: string | null) => (name === null ? lf.pads.length === 0 : lf.pads.includes(name));
            const item = (name: string | null, pad: Pad | null, n: number, group?: string) => (
              <li key={name ?? '*'} role="option" aria-selected={on(name)}>
                <button type="button" className={on(name) ? 'on' : ''} onClick={() => choose(name)}>
                  {name ? <span className={`db-padck ${on(name) ? 'on' : ''}`} aria-hidden>{on(name) && <Check />}</span> : null}
                  {name ? padIcon(pad) : <Layers aria-hidden />}<span>{name ?? 'All launchpads'}</span>
                  {group && <em>{group}</em>}<small>{n}</small>{name === null && on(null) && <Check className="ck" aria-hidden />}
                </button>
              </li>
            );
            const label = picked.length === 0 ? 'All launchpads' : picked.length === 1 ? picked[0]![0] : picked.length === 2 ? `${picked[0]![0]} + ${picked[1]![0]}` : `${picked.length} launchpads`;
            return (
              <div className="db-padsel" ref={padRef}>
                <button type="button" className={`db-padsel-btn ${picked.length ? 'on' : ''}`} onClick={() => setPadOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={padOpen} aria-label="Choose launchpads">
                  {picked.length ? <span className="db-padstack">{picked.slice(0, 3).map(([n, p]) => <span key={n}>{padIcon(p)}</span>)}</span> : <Layers aria-hidden />}<span>{label}</span><small>{shown}</small><ChevronDown className="cv" aria-hidden />
                </button>
                {padOpen && (
                  <ul className="db-padsel-menu" role="listbox" aria-multiselectable="true" aria-label="Launchpads">
                    {item(null, null, total)}
                    {padsSeen.map(([name, pad, n]) => item(name, pad, n, feedPads.includes(name) ? undefined : 'pairs'))}
                  </ul>
                )}
              </div>
            );
          })()}
          {lfOpen && (
            <div className="db-lf">
              <label>Max tax
                <select value={lf.maxTax ?? ''} onChange={(e) => setLf((x) => ({ ...x, maxTax: e.target.value === '' ? null : Number(e.target.value) }))}>
                  <option value="">Any</option><option value="0">0%</option><option value="1">≤ 1%</option><option value="3">≤ 3%</option><option value="5">≤ 5%</option>
                </select>
              </label>
              <label>Min holders
                <select value={lf.minHolders} onChange={(e) => setLf((x) => ({ ...x, minHolders: Number(e.target.value) }))}>
                  <option value={0}>Any</option><option value={10}>10+</option><option value={50}>50+</option><option value={100}>100+</option><option value={500}>500+</option>
                </select>
              </label>
              <label className="chk"><input type="checkbox" checked={lf.paid} onChange={(e) => setLf((x) => ({ ...x, paid: e.target.checked }))} /> DEX Paid only</label>
              <label className="chk"><input type="checkbox" checked={lf.safe} onChange={(e) => setLf((x) => ({ ...x, safe: e.target.checked }))} /> Hide risky <small>(top 10 ≥ 30%, dev or snipers ≥ 5%)</small></label>
            </div>
          )}
          <div className="db-ltabs db-ltabs-5" role="tablist">
            {([['new', 'New'], ['stretch', 'Stretch'], ['migrated', 'Migrated'], ['top', '$1M+'], ['pairs', 'Pairs']] as const).map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={ltab === k} className={ltab === k ? 'on' : ''} onClick={() => setLtab(k)}>
                {l}<span>{k === 'pairs' ? (pools?.length ?? '') : (launches?.[k]?.length ?? '')}</span>
              </button>
            ))}
          </div>
          {(() => {
            const pick = (tk: string) => { if (ADDR.test(tk)) { setWatch((w) => (w.includes(tk) ? w : [tk, ...w].slice(0, 20))); setSel(tk); } };
            if (ltab === 'pairs') return !pools ? <p className="db-empty">Loading…</p> : (
              <ul className="lr-list">
                {pools.filter((p) => p.token && keep(p.token, null, null, p.pad)).slice(0, 10).map((p) => (
                  <LaunchRow key={p.pool} onPick={() => pick(p.token!)} onFacts={onFacts(p.token!)} r={{ token: p.token!, symbol: p.name.split(' / ')[0] ?? p.name, name: `/ ${p.name.split(' / ')[1] ?? ''}`, image: p.image, pad: p.pad, website: p.website, x: p.x, telegram: p.telegram, bornAt: Date.parse(p.createdAt), liq: p.liquidityUsd, vol: p.volume24h, stage: null }} />
                ))}
              </ul>
            );
            if (!launches) return <p className="db-empty">{launchErr ? `${launchErr}. The All pairs tab still works.` : 'Loading…'}</p>;
            const rows = (launches[ltab] ?? []).filter((l) => keep(l.address, l.taxPct, l.holders, l.pad));
            if (!rows.length) return <p className="db-empty">{lfCount ? 'No launch matches these filters.' : ltab === 'stretch' ? 'No launch is close to graduating right now.' : 'Nothing here yet.'}</p>;
            return (
              <ul className="lr-list">
                {rows.slice(0, 10).map((l) => (
                  <LaunchRow key={l.address} onPick={() => pick(l.address)} onFacts={onFacts(l.address)} r={{ token: l.address, symbol: l.symbol, name: l.name, image: l.image, pad: l.pad, website: l.website, x: l.x, telegram: l.telegram, bornAt: l.launchedAt, mcap: l.marketCapUsd, vol: l.volume24hUsd, holders: l.holders, taxPct: l.taxPct, creator: l.creator, progress: ltab === 'migrated' || ltab === 'top' ? null : l.progress, stage: ltab === 'top' ? 'migrated' : ltab, curve: l.curve !== false, know: l.know, fees: l.fees }} />
                ))}
              </ul>
            );
          })()}
        </div>
        <div className="cm-box">
          <div className="cm-box-h"><label htmlFor="rules">QUARN.md</label><span className="db-hint">saved in this browser</span></div>
          <textarea id="rules" className="db-rules" value={rules} onChange={(e) => { setRules(e.target.value); setPolicy({}); }} rows={5} spellCheck={false} />
          <button type="button" className="db-act" onClick={checkPolicy} disabled={policy.loading}>{policy.loading ? 'Checking…' : `Check a $100 swap of ${sym}`}</button>
          {policy.allowed !== undefined && (
            policy.allowed ? <p className="db-ok"><Check aria-hidden /> Allowed by your rules</p>
              : <ul className="db-viol">{policy.violations!.map((v) => <li key={v}>{v}</li>)}</ul>
          )}
          {policy.error && <p className="db-empty err">{policy.error}</p>}
        </div>
        <div className="cm-box">
          <div className="cm-box-h"><span>Signals</span><span className="db-hint">{ok.length} read · {rating?.missingSignals.length ?? 0} missing</span></div>
          {ok.slice(0, 8).map((s) => (
            <div key={s.signal} className="cm-sig"><span>{s.signal}</span><i><b style={{ transform: `scaleX(${Math.max(0.04, (s.score ?? 0) / 100)})` }} /></i></div>
          ))}
          {!rating && <p className="db-empty">—</p>}
        </div>
        <div className="cm-box cm-gate">
          <div className="cm-box-h"><span>Waiting for you</span><Badge size="sm" tone="accent">{waiting ? `${waiting} · Gate` : 'Gate'}</Badge></div>
          {!gate.length ? <p>Nothing waiting. Prepared transactions land here, simulated first. Only your wallet signs.</p> : (
            <ul className="db-gate">
              {gate.map((g) => (
                <li key={g.id}>
                  <p><b>{g.description}</b><br /><span className={g.simulation.ok ? 'db-simok' : 'db-simbad'}>{g.simulation.ok ? 'Simulated ok' : `Simulation fails: ${g.simulation.error ?? 'reverts'}`}</span></p>
                  {g.state === 'sent' ? <a className="db-ok" href={`${EXPLORER}/tx/${g.hash}`} target="_blank" rel="noreferrer"><Check aria-hidden /> Sent · view <ExternalLink aria-hidden /></a>
                    : g.state === 'declined' || g.state === 'failed' ? <p className="db-empty err">{g.note}</p>
                    : (
                      <div className="cm-yn">
                        <button type="button" className="hot" onClick={() => sign(g)} disabled={g.state === 'signing'}>{g.state === 'signing' ? 'Check wallet…' : 'Sign in wallet'}</button>
                        <button type="button" onClick={() => setGate((x) => x.filter((y) => y.id !== g.id))}>Dismiss</button>
                      </div>
                    )}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="cm-box">
          <div className="cm-box-h"><span>Watch {sym}</span><Badge size="sm" tone="neutral">From your agent</Badge></div>
          <p className="db-hint">Watches run in your agent with a key: <code>quarn_watch_token</code>. Create a key in <Link href="/keys">API keys</Link>.</p>
        </div>
      </aside>

      <footer className="cm-bar">
        <span className="live" data-down={apiUp === false || undefined}><i /> {apiUp === false ? 'API unreachable' : 'API connected'}</span>
        <span className="db-tick-wrap" aria-label="Market prices">
          {prices.map((c) => (
            <span key={c.symbol} className="db-tick" title={`${c.symbol} $${c.price.toLocaleString('en-US')}`}>
              {c.image && <img src={c.image} alt="" width={14} height={14} />}
              <b>${c.price >= 1000 ? c.price.toLocaleString('en-US', { maximumFractionDigits: 0 }) : c.price.toFixed(2)}</b>
              {c.change24h != null && <i className={c.change24h >= 0 ? 'up' : 'down'}>{c.change24h >= 0 ? '+' : ''}{c.change24h.toFixed(2)}%</i>}
            </span>
          ))}
        </span>
        <span className="db-block" title={`Elysium block ${block ?? ''} · chain ${brand.chainId}`}>#{block ? block.toLocaleString('en-US') : '…'}</span>
        <span className="r"><a href={docsHref('')}>Documentation</a><Link href="/keys">API keys</Link><button type="button" className="db-bar-out" onClick={signOut}>Log out</button></span>
      </footer>
    </div>
  );
}
