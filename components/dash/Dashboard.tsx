'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { BarChart3, Bell, BellOff, Search, Settings, BookOpen, Check, Copy, ExternalLink, Gauge, KeyRound, Loader2, LogOut, Plus, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { Mark } from '../Logo';
import Badge, { labelTone } from '../ui/Badge';
import BrandLogo from '../BrandLogos';
import ChainLogo, { CHAINS } from '../ChainLogos';
import BubbleMap, { type HNode, type HLink, type BundleInfo } from './BubbleMap';
import TokenPanel, { type MarketFull } from './TokenPanel';
import { type Candle } from './PriceChart';
import ProChart from './ProChart';
import Resizer from './Resizer';
import DeepChecks from './DeepChecks';
import LaunchRow, { type Pad, type Facts } from './LaunchRow';
import ScoreChart, { type Point } from './ScoreChart';
import { ago, q, readLocal, signOut, tool, usd, writeLocal } from './api';
import { EXPLORER, sendPrepared, short } from '@/lib/wallet';
import { brand, docsHref, socials } from '@/lib/site-data';

type Row = { signal: string; raw: number | null; score: number | null; weight: number; contribution: number; status: 'ok' | 'unavailable' };
type Rating = { address: string; symbol: string | null; score: number | null; label: string | null; confidence: number; flags: string[]; breakdown: Row[]; missingSignals: string[]; evaluatedAt: string };
type Market = { symbol: string; name: string; priceUsd: number | null; liquidityUsd: number | null; volume24h: number | null; change24h: number | null; marketCap: number | null; quote: string; dex: string; pair: string; image: string | null };
type Approval = { token: string; symbol: string | null; spender: string; spenderLabel: string | null; allowance: string; unlimited: boolean; risk: 'high' | 'medium' | 'low'; reasons: string[] };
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

function Avatar({ m, addr, size = 22, pad }: { m?: Market | null; addr: string; size?: number; pad?: Pad | null }) {
  const src = m?.image ?? LOGOS[addr];
  const [broken, setBroken] = useState(false);
  // eslint-disable-next-line @next/next/no-img-element
  const badge = pad ? <span className="av-pad" title={`Launched on ${pad.name}`} style={{ background: pad.icon ? '#0E0F14' : pad.color }}>{pad.icon ? <img src={pad.icon} alt="" /> : pad.short}</span> : null;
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
  const [appr, setAppr] = useState<{ rows?: Approval[]; loading?: boolean; retry?: boolean; error?: string }>({});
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
  type Launch = { pad: Pad | null; website: string | null; x: string | null; telegram: string | null; address: string; name: string; symbol: string; image: string | null; stage: string; progress: number; marketCapUsd: number | null; volume24hUsd: number | null; holders: number | null; launchedAt: number | null; graduatedAt: number | null; taxPct: number | null; creator: string | null };
  const [launches, setLaunches] = useState<{ new: Launch[]; stretch: Launch[]; migrated: Launch[] } | null>(null);
  const [ltab, setLtab] = useState<'new' | 'stretch' | 'migrated' | 'pairs'>('new');
  const [launchErr, setLaunchErr] = useState<string | null>(null);
  // BasedBot-style filters for the launch lists; facts arrive per row
  const [lf, setLf] = useState<{ maxTax: number | null; minHolders: number; paid: boolean; safe: boolean; pad: string | null }>({ maxTax: null, minHolders: 0, paid: false, safe: false, pad: null });
  const [lfOpen, setLfOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const facts = useRef<Record<string, Facts>>({});
  const [, factsTick] = useState(0);
  // DEX Paid status for the fresh launches, polled every 30 s (shared server cache)
  const [paidMap, setPaidMap] = useState<Record<string, boolean>>({});
  const [toasts, setToasts] = useState<{ id: string; token: string; symbol: string; image: string | null }[]>([]);
  // unnamed factories group under Other instead of showing a raw address
  const padName = (p: Pad | null | undefined) => (!p || /^Factory 0x/.test(p.name) ? 'Other' : p.name);
  const keep = (token: string, tax: number | null | undefined, holders: number | null | undefined, pad?: Pad | null) => {
    if (lf.pad && padName(pad) !== lf.pad) return false;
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
    for (const l of launches.stretch) if (!prev.stretch.has(l.address)) notify(`${l.symbol} is in stretch`, `${l.progress.toFixed(0)}% to graduation · mc $${num(l.marketCapUsd ?? 0)} on ${brand.chain}`, `stretch-${l.address}`);
    for (const l of launches.migrated) if (!prev.migrated.has(l.address)) notify(`${l.symbol} migrated`, `Graduated to a full pool on ${brand.chain}.`, `migrated-${l.address}`);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [launches]);

  const lfCount = (lf.pad ? 1 : 0) + (lf.maxTax !== null ? 1 : 0) + (lf.minHolders ? 1 : 0) + (lf.paid ? 1 : 0) + (lf.safe ? 1 : 0);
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
    let r = await tool<{ approvals: Approval[] }>('quarn_wallet_approvals', { wallet: me });
    for (let i = 1; i <= 2 && !r.data && /RPC|rate|busy|limit|UNAVAILABLE|reachable/i.test(`${r.error?.code} ${r.error?.message}`); i++) {
      setAppr({ loading: true, retry: true });
      await new Promise((s) => setTimeout(s, 3000 * i));
      r = await tool<{ approvals: Approval[] }>('quarn_wallet_approvals', { wallet: me });
    }
    setAppr(r.data ? { rows: r.data.approvals } : { error: r.error?.message ?? 'Could not read approvals' });
  }, [me]);
  useEffect(() => { loadApprovals(); }, [loadApprovals]);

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
  useEffect(() => {
    if (!ready) return;
    const tick = () => { if (document.hidden) return; q<NewPool[]>('/newpools').then((r) => { if (r.data) setPools(r.data); }); q<{ new: Launch[]; stretch: Launch[]; migrated: Launch[] }>('/launches').then((r) => { if (r.data) { setLaunches(r.data); setLaunchErr(null); } else if (r.error) setLaunchErr(r.error.message); }); };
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

  // every launchpad present in the data gets a chip, unknown ones included, so no runner is filtered out by default
  const padsSeen = useMemo(() => {
    const m = new Map<string, [string, Pad | null, number]>();
    const add = (p: Pad | null | undefined) => { const n = padName(p); const x = m.get(n); m.set(n, [n, p ?? null, (x?.[2] ?? 0) + 1]); };
    for (const l of [...(launches?.new ?? []), ...(launches?.stretch ?? []), ...(launches?.migrated ?? [])]) add(l.pad);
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
        <Link href="/app" className="cm-logo"><Mark size={18} /> Quarn</Link>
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
        <ul className="db-chains">
          <li><button type="button" className="on"><BrandLogo name="elysium" size={14} /> {brand.chain}</button></li>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <li><button type="button" disabled><img src="/chains/hype.png" alt="" width={14} height={14} className="chain-img" /> Hyperliquid<span className="auth-soon">Soon</span></button></li>
          {CHAINS.map((c) => <li key={c}><button type="button" disabled><ChainLogo name={c} size={14} /> {({ robinhood: 'Robinhood', solana: 'Solana', ethereum: 'Ethereum', bnb: 'BNB Chain', base: 'Base' })[c]}<span className="auth-soon">Soon</span></button></li>)}
        </ul>
        <p className="cm-h">Menu</p>
        <nav className="cm-navl db-nav">
          <Link href="/app" aria-current="page"><Gauge aria-hidden /> Overview</Link>
          <Link href="/app/keys"><KeyRound aria-hidden /> API keys</Link>
          {owner && <Link href="/app/usage"><BarChart3 aria-hidden /> Usage</Link>}
          <a href={docsHref('')}><BookOpen aria-hidden /> Docs</a>
        </nav>
        <nav className="db-social" aria-label="Quarn community">
          {([
            ['x', socials.x, 'X', <svg key="x" viewBox="0 0 24 24" fill="currentColor"><path d="M18.9 2H22l-7.6 8.7L23.3 22h-7l-5.5-7.2L4.5 22H1.4l8.1-9.3L1 2h7.2l5 6.6zm-1.2 18h1.7L7.4 3.9H5.6z" /></svg>],
          ] as const).map(([k, url, label, icon]) => url
            ? <a key={k} href={url} target="_blank" rel="noreferrer" aria-label={label} title={label}>{icon}</a>
            : <span key={k} className="off" title={`${label} link not set yet`} aria-label={`${label} (not set yet)`}>{icon}</span>)}
          <a href={docsHref('')} aria-label="Docs" title="Docs"><BookOpen aria-hidden /></a>
          <Link href="/app/keys" aria-label="Settings" title="Settings"><Settings aria-hidden /></Link>
          <button type="button" onClick={signOut} aria-label="Log out" title="Log out"><LogOut aria-hidden /></button>
        </nav>
        <div className="cm-budget db-me">
          <span className="cm-h">Signed in</span>
          <b className="db-addr">{me ? short(me) : '…'}</b>
          <button type="button" className="db-out" onClick={signOut}><LogOut aria-hidden /> Log out</button>
        </div>
      </aside>

      <section className="cm-main">
        <Resizer root={rootRef} name="--side-w" axis="x" dir={1} min={180} max={360} initial={220} label="Left sidebar width" className="db-rz-left" />
        <Resizer root={rootRef} name="--right-w" axis="x" dir={-1} min={280} max={560} initial={360} label="Right sidebar width" className="db-rz-right" />
        <header className="cm-head db-head">
          <div className="cm-id">
            <Avatar m={market} addr={sel} size={30} pad={pads[sel]} />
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
          <details className="db-chain">
            <summary aria-label="Chain"><BrandLogo name="elysium" size={13} /> {brand.chain}</summary>
            <ul>
              <li><button type="button" className="on"><BrandLogo name="elysium" size={13} /> {brand.chain}<Check aria-hidden /></button></li>
              {CHAINS.map((c) => <li key={c}><button type="button" disabled><ChainLogo name={c} size={13} /> {({ robinhood: 'Robinhood', solana: 'Solana', ethereum: 'Ethereum', bnb: 'BNB Chain', base: 'Base' })[c]}<span className="auth-soon">Soon</span></button></li>)}
            </ul>
          </details>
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
            <div className="cm-tabs"><span className="on">My approvals</span><button type="button" className="db-mini" onClick={loadApprovals} disabled={appr.loading} aria-label="Reload approvals"><RefreshCw aria-hidden /></button></div>
            {appr.loading ? <p className="db-empty">{appr.retry ? 'The Elysium RPC is busy, retrying…' : `Reading approvals for ${me ? short(me) : 'your wallet'} on ${brand.chain}…`}</p>
              : appr.error ? (
                <div className="db-empty">
                  <p className="err">Couldn&apos;t read approvals for {me ? short(me) : 'your wallet'}: {appr.error}.</p>
                  <p>Your approvals live onchain, so nothing is lost. Quarn lists every token you allowed a contract to spend, flags unlimited or unknown spenders, and lets you prepare a revoke that you sign yourself.</p>
                  <button type="button" className="db-act" onClick={loadApprovals}>Try again</button>
                </div>
              )
              : !appr.rows?.length ? <p className="db-empty">No live approvals found for {me ? short(me) : 'your wallet'} in the recent window.</p>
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
                </div>
              )}
          </div>
        </div>
      </section>

      <aside className="cm-right db-scroll" aria-label="Rules, signals and approvals waiting for you">
        <TokenPanel m={market as MarketFull | null} sym={sym} />
        <div className="cm-box">
          <div className="cm-box-h"><span><span className="db-live"><i /></span> Launches on {brand.chain}</span><span className="db-hint">live · Montra</span></div>
          <div className="db-lfbar">
            <button type="button" className={lfCount ? 'on' : ''} onClick={() => setLfOpen((o) => !o)} aria-expanded={lfOpen}>Filters{lfCount ? ` · ${lfCount}` : ''}</button>
            <button type="button" className={`db-paidchip ${lf.paid ? 'on' : ''}`} onClick={() => setLf((x) => ({ ...x, paid: !x.paid }))} aria-pressed={lf.paid} title="Only tokens with a paid DexScreener profile"><img src="/api/quarn/img?u=https%3A%2F%2Fdexscreener.com%2Ffavicon.png" alt="" width={12} height={12} />DEX Paid</button>
            {lfCount > 0 && <button type="button" onClick={() => setLf({ maxTax: null, minHolders: 0, paid: false, safe: false, pad: null })}>Clear</button>}
          </div>
          <div className="db-padbar" role="group" aria-label="Filter by launchpad">
            <button type="button" className={!lf.pad ? 'on' : ''} onClick={() => setLf((x) => ({ ...x, pad: null }))}>All launchpads</button>
            {padsSeen.map(([name, pad, n]) => (
              <button type="button" key={name} className={lf.pad === name ? 'on' : ''} onClick={() => { setLf((x) => ({ ...x, pad: x.pad === name ? null : name })); if (name !== 'Montra' && lf.pad !== name) setLtab('pairs'); }} title={`${n} on ${name}`} aria-pressed={lf.pad === name}>
                {pad?.icon ? <img src={pad.icon} alt="" width={12} height={12} /> : <i style={{ background: pad?.color ?? '#8A8FA0' }}>{pad?.short ?? '?'}</i>}{name}<small>{n}</small>
              </button>
            ))}
          </div>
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
          <div className="db-ltabs" role="tablist">
            {([['new', 'New'], ['stretch', 'Stretch'], ['migrated', 'Migrated'], ['pairs', 'Pairs']] as const).map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={ltab === k} className={ltab === k ? 'on' : ''} onClick={() => setLtab(k)}>
                {l}<span>{k === 'pairs' ? (pools?.length ?? '') : (launches?.[k].length ?? '')}</span>
              </button>
            ))}
          </div>
          {(() => {
            const pick = (tk: string) => { if (ADDR.test(tk)) { setWatch((w) => (w.includes(tk) ? w : [tk, ...w].slice(0, 20))); setSel(tk); } };
            if (ltab === 'pairs') return !pools ? <p className="db-empty">Loading…</p> : (
              <ul className="lr-list">
                {pools.filter((p) => p.token && keep(p.token, null, null, p.pad)).slice(0, 10).map((p) => (
                  <LaunchRow key={p.pool} onPick={() => pick(p.token!)} onFacts={onFacts(p.token!)} r={{ token: p.token!, symbol: p.name.split(' / ')[0] ?? p.name, name: `/ ${p.name.split(' / ')[1] ?? ''}`, image: p.image, pad: p.pad, website: p.website, x: p.x, telegram: p.telegram, bornAt: Date.parse(p.createdAt), liq: p.liquidityUsd, stage: null }} />
                ))}
              </ul>
            );
            if (!launches) return <p className="db-empty">{launchErr ? `${launchErr}. The All pairs tab still works.` : 'Loading…'}</p>;
            const rows = launches[ltab].filter((l) => keep(l.address, l.taxPct, l.holders, l.pad));
            if (!rows.length) return <p className="db-empty">{lfCount ? 'No launch matches these filters.' : ltab === 'stretch' ? 'No launch is close to graduating right now.' : 'Nothing here yet.'}</p>;
            return (
              <ul className="lr-list">
                {rows.slice(0, 10).map((l) => (
                  <LaunchRow key={l.address} onPick={() => pick(l.address)} onFacts={onFacts(l.address)} r={{ token: l.address, symbol: l.symbol, name: l.name, image: l.image, pad: l.pad, website: l.website, x: l.x, telegram: l.telegram, bornAt: l.launchedAt, mcap: l.marketCapUsd, holders: l.holders, taxPct: l.taxPct, creator: l.creator, progress: ltab === 'migrated' ? null : l.progress, stage: ltab }} />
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
          <p className="db-hint">Watches run in your agent with a key: <code>quarn_watch_token</code>. Create a key in <Link href="/app/keys">API keys</Link>.</p>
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
        <span className="r"><a href={docsHref('')}>Documentation</a><Link href="/app/keys">API keys</Link><button type="button" className="db-bar-out" onClick={signOut}>Log out</button></span>
      </footer>
    </div>
  );
}
