'use client';
import '../../app/dash.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { createChart, type IChartApi } from 'lightweight-charts';
import { fitBars, localTick, localTime } from '../dash/chartTime';
import {
  ArrowUpRight, ChartCandlestick, ChartLine, Crosshair, Eye, Gauge, KeyRound, BookOpen, Lock, Magnet, Minus,
  MoveRight, Plus, RefreshCw, Ruler, Search, Square, Trash2, TrendingUp, Type, Bell,
} from 'lucide-react';
import { Mark } from '../Logo';
import Badge, { labelTone, type BadgeTone } from '../ui/Badge';
import BrandLogo from '../BrandLogos';
import ChainLogo, { CHAINS } from '../ChainLogos';
import TokenPanel, { type MarketFull } from '../dash/TokenPanel';
import LaunchRow, { type Pad } from '../dash/LaunchRow';
import { brand, consoleMock as m } from '@/lib/site-data';

/**
 * The landing's dashboard demo: the real dashboard's layout and styles. KNTQ's rating, market, candles and
 * trades, the launch list and the coin prices are live (public, cached routes); the watchlist scores are the
 * dated snapshot in site-data, and the score history and bubble map are marked as examples.
 */
export type View = 'price' | 'score' | 'map';

const TOKEN = '0xe45a355d9e9cad2ad85f2d03e3ee3102a036acf0';
type Candle = { t: number; o: number; h: number; l: number; c: number; v: number };
type Trade = { ts: number; tx: string; wallet: string; kind: 'buy' | 'sell'; usd: number; amount: number; quoteAmount: number; price: number };
type Demo = { pool: string; quote: string; block: number | null; candles: Candle[]; trades: Trade[] };
type Rating = { score: number | null; label: string | null; confidence: number; flags: string[]; breakdown: { signal: string; raw: number | null; score: number | null; status: string }[] };
type Launch = { address: string; name: string; symbol: string; image: string | null; stage: string; progress: number | null; marketCapUsd: number | null; holders: number | null; launchedAt: number | null; taxPct: number | null; pad: Pad | null; website: string | null; x: string | null; telegram: string | null; curve?: boolean; know?: { key: string; label: string; tip: string; warn?: boolean }[]; fees?: { usd: number; to: 'creator' | 'holders' | 'buyback' | 'split' | 'wallet' } | null };
type Price = { symbol: string; price: number; change24h: number | null; image: string | null };

const num = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : n >= 1 ? n.toFixed(2) : n.toPrecision(3));
const usd = (n: number | null | undefined) => (n == null ? '—' : `$${num(n)}`);
const ago = (ts: number) => { const s = Math.max(0, Math.floor(Date.now() / 1000 - ts)); return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h`; };
const getJ = async <T,>(u: string): Promise<T | null> => { try { const r = await fetch(u); const j = (await r.json()) as { data?: T }; return j.data ?? null; } catch { return null; } };

/** Candles from the demo route, drawn with the same chart library the dashboard uses. */
function DemoChart({ candles }: { candles: Candle[] }) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  useEffect(() => {
    if (!box.current || !candles.length) return;
    const c = createChart(box.current, {
      autoSize: true,
      layout: { background: { color: 'transparent' }, textColor: '#8A8FA0', fontSize: 10 },
      grid: { vertLines: { color: 'rgba(255,255,255,.035)' }, horzLines: { color: 'rgba(255,255,255,.035)' } },
      rightPriceScale: { borderColor: 'rgba(255,255,255,.08)' },
      // the visitor's own time zone, like the dashboard chart
      timeScale: { borderColor: 'rgba(255,255,255,.08)', timeVisible: true, secondsVisible: false, tickMarkFormatter: localTick },
      localization: { timeFormatter: localTime },
      crosshair: { mode: 0 },
      handleScroll: false, handleScale: false,
    });
    const s = c.addCandlestickSeries({ upColor: '#2FE3AC', downColor: '#FF4D5E', borderVisible: false, wickUpColor: '#2FE3AC', wickDownColor: '#FF4D5E', priceFormat: { type: 'price', precision: 4, minMove: 0.0001 } });
    s.setData(candles.map((k) => ({ time: k.t as never, open: k.o, high: k.h, low: k.l, close: k.c })));
    const v = c.addHistogramSeries({ priceScaleId: '', priceFormat: { type: 'volume' } });
    c.priceScale('').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    v.setData(candles.map((k) => ({ time: k.t as never, value: k.v, color: k.c >= k.o ? 'rgba(47,227,172,.35)' : 'rgba(255,77,94,.35)' })));
    // a handful of bars keeps normal-width candles instead of stretching across the chart
    fitBars(c, candles.length);
    chart.current = c;
    return () => { c.remove(); chart.current = null; };
  }, [candles]);
  return <div ref={box} className="pc-canvas" />;
}

/** What the demo cursor clicks, in order, while nobody is using the demo. */
const SCRIPT = ['view-score', 'view-map', 'view-price', 'lt-stretch', 'lt-migrated', 'tab-signals', 'tab-flags', 'tab-trades', 'lt-new'];

export default function DashDemo({ view: viewProp, onView }: { view: View; onView?: (v: View) => void }) {
  const [view, setViewLocal] = useState<View>(viewProp);
  useEffect(() => setViewLocal(viewProp), [viewProp]);
  const setView = (v: View) => { setViewLocal(v); onView?.(v); };
  const [tab, setTab] = useState<'trades' | 'signals' | 'flags'>('trades');
  const [ltab, setLtab] = useState<'new' | 'stretch' | 'migrated'>('new');

  // live data (public routes, cached server-side)
  const [demo, setDemo] = useState<Demo | null>(null);
  const [market, setMarket] = useState<MarketFull | null>(null);
  const [rating, setRating] = useState<Rating | null>(null);
  const [launches, setLaunches] = useState<Record<'new' | 'stretch' | 'migrated', Launch[]> | null>(null);
  const [prices, setPrices] = useState<Price[]>([]);
  const started = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const load = useCallback(() => {
    void getJ<Demo>('/api/quarn/demo').then((d) => d && setDemo(d));
    void getJ<MarketFull>(`/api/quarn/market/${TOKEN}`).then((d) => d && setMarket(d));
    void getJ<Record<'new' | 'stretch' | 'migrated', Launch[]>>('/api/quarn/launches').then((d) => d && setLaunches(d));
    void getJ<Price[]>('/api/quarn/prices').then((d) => d && setPrices(d));
  }, []);
  // start reading only once the demo scrolls into view, then refresh while it stays visible
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let visible = false;
    const io = new IntersectionObserver(([e]) => {
      visible = Boolean(e?.isIntersecting);
      if (visible && !started.current) {
        started.current = true;
        load();
        void fetch(`/api/quarn/scan/${TOKEN}`).then((r) => r.json()).then((j: { data?: Rating }) => j.data && setRating(j.data)).catch(() => {});
      }
    }, { rootMargin: '200px' });
    io.observe(el);
    const id = setInterval(() => { if (visible && !document.hidden) load(); }, 30_000);
    return () => { io.disconnect(); clearInterval(id); };
  }, [load]);

  const w = market?.windows?.find((x) => x.k === 'h24');
  const stats = [
    { k: 'Score', v: rating?.score ?? '…' },
    { k: 'Confidence', v: rating ? rating.confidence.toFixed(2) : '…' },
    { k: 'Liquidity', v: usd(market?.liquidityUsd) },
    { k: 'Price', v: market?.priceUsd != null ? `$${market.priceUsd >= 1 ? market.priceUsd.toFixed(3) : market.priceUsd.toPrecision(4)}` : '…' },
    { k: 'Tax B/S', v: '—' },
    { k: '24h', v: w?.change != null ? `${w.change > 0 ? '+' : ''}${w.change.toFixed(1)}%` : '…' },
  ];
  const last = demo?.candles.at(-1);
  const first = demo?.candles[0];
  const chg = last && first ? ((last.c - first.o) / first.o) * 100 : 0;
  const montra: Pad = { name: 'Montra', short: 'M', color: '#E8E2D0', icon: '/api/quarn/img?u=https%3A%2F%2Fmontramarkets.xyz%2Ficon.svg' };
  const rows = (launches?.[ltab] ?? []).slice(0, 6);
  // one chip per launchpad in the live feed, busiest first
  const padCount = (() => {
    const m = new Map<string, [string, Pad, number]>();
    for (const l of [...(launches?.new ?? []), ...(launches?.stretch ?? []), ...(launches?.migrated ?? [])]) {
      const p = l.pad ?? montra; const x = m.get(p.name); m.set(p.name, [p.name, p, (x?.[2] ?? 0) + 1]);
    }
    return [...m.values()].sort((a, b) => b[2] - a[2]);
  })();
  const ok = rating?.breakdown.filter((b) => b.status === 'ok') ?? [];
  const exampleScore = useMemo(() => Array.from({ length: 48 }, (_, i) => 55 + Math.round(Math.sin(i / 5) * 6 + Math.cos(i / 3) * 3)), []);

  // ── demo cursor: clicks through the views while the visitor is idle ──
  const [cur, setCur] = useState<{ x: number; y: number; click: number } | null>(null);
  const idleUntil = useRef(0);
  const step = useRef(0);
  const touch = useCallback(() => { idleUntil.current = Date.now() + 7000; setCur(null); }, []);
  useEffect(() => {
    const el = root.current;
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let visible = false;
    const io = new IntersectionObserver(([e]) => { visible = Boolean(e?.isIntersecting); }, { threshold: 0.35 });
    io.observe(el);
    const id = setInterval(() => {
      if (!visible || document.hidden || Date.now() < idleUntil.current) return;
      for (let k = 0; k < SCRIPT.length; k++) {
        const name = SCRIPT[step.current++ % SCRIPT.length]!;
        const target = el.querySelector<HTMLElement>(`[data-demo="${name}"]`);
        if (!target || !target.offsetParent) continue;
        const a = el.getBoundingClientRect(), b = target.getBoundingClientRect();
        if (b.width === 0 || b.right > a.right || b.bottom > a.bottom) continue;
        setCur({ x: b.left - a.left + b.width / 2, y: b.top - a.top + b.height / 2, click: 0 });
        setTimeout(() => { if (Date.now() < idleUntil.current) return; setCur((c) => (c ? { ...c, click: c.click + 1 } : c)); target.click(); }, 750);
        break;
      }
    }, 2600);
    return () => { clearInterval(id); io.disconnect(); };
  }, []);
  const user = (fn: () => void) => (e: React.MouseEvent) => { if (e.isTrusted) touch(); fn(); };

  return (
    <div className="cm db cm-demo" ref={root} onPointerEnter={touch} onPointerMove={touch} onKeyDown={touch} role="group" aria-label="Demo of the Quarn dashboard with live Elysium data">
      <aside className="cm-side" aria-label="Watchlist and navigation">
        <span className="cm-logo"><Mark size={18} /> Quarn</span>
        <div className="db-add"><label className="cm-search"><Search size={13} className="db-search-ic" aria-hidden /><input readOnly placeholder="Paste a token 0x…" tabIndex={-1} /><button type="button" tabIndex={-1} aria-label="Check token"><Plus size={14} aria-hidden /></button></label></div>
        <p className="cm-h">Watched</p>
        <ul className="cm-tokens db-scroll">
          {m.tokens.filter((k) => k.logo).slice(0, 4).map((k, i) => (
            <li key={k.sym} className="db-tokrow">
              <span className={`cm-tok ${i === 0 ? 'on' : ''}`}>
                <span className="av-wrap" style={{ width: 22, height: 22 }}><Image src={k.logo!} alt="" width={22} height={22} className="cm-av cm-av-img" /></span>
                <span><b>{k.sym}</b><small className="cm-tok-sub"><BrandLogo name="elysium" size={10} />{i === 0 && rating?.score != null ? rating.score : k.score}</small></span>
                <Badge size="sm" tone={(i === 0 && rating?.label ? labelTone(rating.label) : k.tone) as BadgeTone}>{i === 0 && rating?.label ? rating.label : k.label}</Badge>
              </span>
            </li>
          ))}
        </ul>
        <p className="cm-h">Chains</p>
        <ul className="db-chains">
          <li><button type="button" tabIndex={-1} className="on"><BrandLogo name="elysium" size={14} /> {brand.chain}</button></li>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <li><button type="button" tabIndex={-1} disabled><img src="/chains/hype.png" alt="" width={14} height={14} className="chain-img" /> Hyperliquid<span className="auth-soon">Soon</span></button></li>
          {CHAINS.slice(0, 1).map((c) => <li key={c}><button type="button" tabIndex={-1} disabled><ChainLogo name={c} size={14} /> {({ robinhood: 'Robinhood', solana: 'Solana', ethereum: 'Ethereum', bnb: 'BNB Chain', base: 'Base' })[c]}<span className="auth-soon">Soon</span></button></li>)}
        </ul>
        <p className="cm-h">Menu</p>
        <nav className="cm-navl db-nav" aria-hidden><a aria-current="page" tabIndex={-1}><Gauge aria-hidden /> Overview</a><a tabIndex={-1}><KeyRound aria-hidden /> API keys</a><a tabIndex={-1}><BookOpen aria-hidden /> Docs</a></nav>
        <div className="cm-budget db-me dd-me"><span className="cm-h">Demo</span><span>Live Elysium data, read only. Sign in for your own watchlist.</span></div>
      </aside>

      <section className="cm-main">
        <header className="cm-head db-head">
          <div className="cm-id">
            <span className="av-wrap" style={{ width: 30, height: 30 }}><Image src="/tokens/kntq.png" alt="" width={30} height={30} className="cm-av cm-av-img" /></span>
            <span><b>KNTQ</b> {rating?.label && <Badge size="sm" tone={labelTone(rating.label)}>{rating.label}</Badge>}
              <small className="db-idl"><span>0xe45a…acf0</span> · <span><BrandLogo name="elysium" size={11} /> {brand.chain}</span></small></span>
          </div>
          <div className="cm-stats">{stats.map((s) => <div key={s.k} className="cm-stat"><small>{s.k}</small><b>{s.v}</b></div>)}</div>
          <div className="cm-tf">{['1H', '24H', '7D', '30D'].map((x) => <button type="button" tabIndex={-1} key={x} className={x === '24H' ? 'on' : ''}>{x}</button>)}</div>
          <button type="button" tabIndex={-1} className="cm-btn db-bell" aria-label="Alerts"><Bell aria-hidden /></button>
          <button type="button" tabIndex={-1} className="cm-btn"><RefreshCw aria-hidden /> Rescan</button>
        </header>

        <div className="cm-chart">
          <div className="db-view" role="tablist" aria-label="Chart view">
            {([['price', 'Price'], ['score', 'Score history'], ['map', 'Bubble map']] as const).map(([k, l]) => (
              <button key={k} type="button" role="tab" data-demo={`view-${k}`} aria-selected={view === k} className={view === k ? 'on' : ''} onClick={user(() => setView(k))}>{l}</button>
            ))}
          </div>
          {view === 'price' && (
            <div className="pc">
              <div className="pc-top">
                <div className="pc-grp">{['1m', '5m', '15m', '1h', '4h', 'D'].map((x) => <button type="button" tabIndex={-1} key={x} className={x === '15m' ? 'on' : ''}>{x}</button>)}</div>
                <span className="pc-sep" />
                <div className="pc-grp"><button type="button" tabIndex={-1} className="on" aria-label="Candles"><ChartCandlestick aria-hidden /></button><button type="button" tabIndex={-1} aria-label="Line"><ChartLine aria-hidden /></button></div>
                <span className="pc-sep" />
                <div className="pc-ind"><button type="button" tabIndex={-1}><i>ƒx</i> Indicators</button></div>
                <span className="pc-sep" />
                <div className="pc-grp pc-txt"><button type="button" tabIndex={-1} className="on">Price</button>/<button type="button" tabIndex={-1}>Mcap</button></div>
                <span className="pc-sep" />
                <div className="pc-grp pc-txt"><button type="button" tabIndex={-1} className="on">USD</button>/<button type="button" tabIndex={-1}>{demo?.quote ?? 'WHYPE'}</button></div>
              </div>
              <div className="pc-body">
                <div className="pc-tools" aria-hidden>
                  {[Crosshair, TrendingUp, MoveRight, Minus, Square, Ruler, Type].map((I, i) => <button type="button" tabIndex={-1} key={i} className={i === 0 ? 'on' : ''}><I /></button>)}
                  <span className="pc-tsep" />
                  {[Magnet, Lock, Eye, Trash2].map((I, i) => <button type="button" tabIndex={-1} key={i}><I /></button>)}
                </div>
                <div className="pc-chart">
                  <div className="pc-legend">
                    <b>KNTQ/USD</b> <span>· 15m · source: chain</span>
                    {last && <span className={chg >= 0 ? 'up' : 'down'}>C{last.c.toFixed(4)} {chg >= 0 ? '+' : ''}{chg.toFixed(2)}% 24h</span>}
                  </div>
                  {demo?.candles.length ? <DemoChart candles={demo.candles} /> : (
                    <div className="pc-skel" aria-label="Loading chart">{Array.from({ length: 30 }, (_, i) => <i key={i} style={{ height: `${28 + Math.abs(Math.sin(i * 1.7)) * 46}%` }} />)}</div>
                  )}
                </div>
              </div>
              <div className="pc-bot"><span>{brand.chain} · live from pool swaps</span></div>
            </div>
          )}
          {view === 'score' && (
            <div className="dd-ex">
              <svg viewBox="0 0 480 160" preserveAspectRatio="none" aria-hidden>
                <polyline fill="none" stroke="#8B5CF6" strokeWidth="2" points={exampleScore.map((s, i) => `${i * 10},${160 - (s - 35) * 4}`).join(' ')} />
              </svg>
              <span className="dd-tag">Example · every scan stores a point; your agent&apos;s watches add one per check</span>
            </div>
          )}
          {view === 'map' && (
            <div className="dd-ex">
              <svg viewBox="0 0 480 220" aria-hidden>
                {[[240, 110, 46, '#7A8092'], [150, 70, 20, '#2FE3AC'], [330, 60, 16, '#2FE3AC'], [120, 160, 14, '#5C8DFF'], [360, 160, 18, '#FF4D5E'], [400, 110, 10, '#FF4D5E'], [80, 110, 9, '#5A6072'], [300, 190, 11, '#5A6072']].map(([x, y, r, c], i) => (
                  <circle key={i} cx={x as number} cy={y as number} r={r as number} fill={c as string} fillOpacity=".25" stroke={c as string} strokeWidth="1.5" />
                ))}
                <line x1="360" y1="160" x2="400" y2="110" stroke="#FF4D5E" strokeWidth="1" />
                <text x="240" y="114" textAnchor="middle" fill="#EDEBF4" fontSize="11" fontFamily="monospace">pool</text>
              </svg>
              <span className="dd-tag">Example · holders, linked wallets and launch bundlers, read from the chain for the token you open</span>
            </div>
          )}
        </div>

        <div className="cm-bottom">
          <div className="cm-pane db-scroll">
            <div className="cm-tabs" role="tablist">
              <button type="button" role="tab" data-demo="tab-trades" aria-selected={tab === 'trades'} className={tab === 'trades' ? 'on' : ''} onClick={user(() => setTab('trades'))}><span className="db-live"><i /></span> Transactions</button>
              <button type="button" role="tab" data-demo="tab-signals" aria-selected={tab === 'signals'} className={tab === 'signals' ? 'on' : ''} onClick={user(() => setTab('signals'))}>Signals</button>
              <button type="button" role="tab" data-demo="tab-flags" aria-selected={tab === 'flags'} className={tab === 'flags' ? 'on' : ''} onClick={user(() => setTab('flags'))}>Flags {rating?.flags.length ? `(${rating.flags.length})` : ''}</button>
            </div>
            {tab === 'trades' ? (
              <div className="cm-table">
                <div className="cm-row db-tr th"><span>Date</span><span>Type</span><span className="n">USD</span><span className="n">KNTQ</span><span className="n">{demo?.quote ?? 'Quote'}</span><span className="n">Price</span><span className="r">Trader</span><span className="r">Txn</span></div>
                {demo?.trades.length ? demo.trades.map((x) => (
                  <div key={x.tx + x.usd} className={`cm-row db-tr ${x.kind}`}>
                    <span className="muted">{ago(x.ts)} ago</span><span className="side">{x.kind === 'buy' ? '↑ Buy' : '↓ Sell'}</span>
                    <span className="n c">{x.usd < 0.01 ? '<0.01' : num(x.usd)}</span><span className="n c">{num(x.amount)}</span><span className="n c">{num(x.quoteAmount)}</span>
                    <span className="n c">${x.price >= 1 ? x.price.toFixed(3) : x.price.toPrecision(4)}</span>
                    <span className="r t">{x.wallet.slice(2, 8)}</span>
                    <span className="r"><a href={`https://elysium.kinetiq.xyz/explorer/tx/${x.tx}`} target="_blank" rel="noreferrer" aria-label="Open transaction"><ArrowUpRight aria-hidden /></a></span>
                  </div>
                )) : <p className="db-empty">Loading trades…</p>}
              </div>
            ) : tab === 'signals' ? (
              <div className="cm-table">
                <div className="cm-row db-sig th"><span>Signal</span><span>Raw</span><span>Score</span><span className="r">Status</span></div>
                {rating ? rating.breakdown.map((b) => (
                  <div key={b.signal} className={`cm-row db-sig ${b.status !== 'ok' ? 'off' : ''}`}><span className="t">{b.signal}</span><span>{b.raw == null ? '—' : Math.abs(b.raw) >= 1000 ? num(b.raw) : +b.raw.toFixed(3)}</span><span>{b.score == null ? 'missing' : Math.round(b.score)}</span><span className="r">{b.status}</span></div>
                )) : <p className="db-empty">Scanning…</p>}
              </div>
            ) : (
              <ul className="db-flags">{rating?.flags.length ? rating.flags.map((f) => <li key={f}>{f}</li>) : <li className="db-empty">No flags on this rating.</li>}</ul>
            )}
          </div>
          <div className="cm-pane db-scroll">
            <div className="cm-tabs"><span className="on">My approvals</span></div>
            <p className="db-empty">Sign in with your wallet to see the approvals it has given, with one click to prepare a revoke you sign yourself.</p>
          </div>
        </div>
      </section>

      <aside className="cm-right db-scroll" aria-label="Market and launches">
        <TokenPanel m={market} sym="KNTQ" />
        <div className="cm-box">
          <div className="cm-box-h"><span><span className="db-live"><i /></span> Launches on {brand.chain}</span><span className="db-hint">live · {padCount.length ? `${padCount.length} launchpads` : 'all launchpads'}</span></div>
          <div className="db-lfbar"><span className="dd-chip">Filters</span><span className="dd-chip db-paidchip">DEX Paid</span></div>
          <div className="db-padbar">
            <span className="dd-pad on">All launchpads</span>
            {padCount.map(([n, p, c]) => (
              <span key={n} className="dd-pad">{p.icon ? <img src={p.icon} alt="" width={12} height={12} /> : <i style={{ background: p.color }}>{p.short}</i>}{n}<small>{c}</small></span>
            ))}
          </div>
          <div className="db-ltabs" role="tablist">
            {([['new', 'New'], ['stretch', 'Stretch'], ['migrated', 'Migrated']] as const).map(([k, l]) => (
              <button key={k} type="button" role="tab" data-demo={`lt-${k}`} aria-selected={ltab === k} className={ltab === k ? 'on' : ''} onClick={user(() => setLtab(k))}>{l}<span>{launches?.[k].length ?? ''}</span></button>
            ))}
          </div>
          {!launches ? <p className="db-empty">Loading…</p> : !rows.length ? <p className="db-empty">{ltab === 'stretch' ? 'No launch is close to graduating right now.' : 'Nothing here yet.'}</p> : (
            <ul className="lr-list">
              {rows.map((l) => (
                <LaunchRow key={l.address} noFacts onPick={() => {}} r={{ token: l.address, symbol: l.symbol, name: l.name, image: l.image, pad: l.pad ?? montra, website: l.website, x: l.x, telegram: l.telegram, bornAt: l.launchedAt, mcap: l.marketCapUsd, holders: l.holders, stage: l.stage === 'graduated' ? 'migrated' : l.stage === 'graduating' ? 'stretch' : 'new', progress: l.progress, taxPct: l.taxPct, curve: l.curve !== false, know: l.know, fees: l.fees }} />
              ))}
            </ul>
          )}
        </div>
      </aside>

      <footer className="cm-bar">
        <span className="live"><i /> Live data</span>
        <span className="db-tick-wrap" aria-label="Market prices">
          {prices.map((c) => (
            <span key={c.symbol} className="db-tick">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {c.image && <img src={c.image} alt="" width={14} height={14} />}
              <b>${c.price >= 1000 ? c.price.toLocaleString('en-US', { maximumFractionDigits: 0 }) : c.price.toFixed(2)}</b>
              {c.change24h != null && <i className={c.change24h >= 0 ? 'up' : 'down'}>{c.change24h >= 0 ? '+' : ''}{c.change24h.toFixed(2)}%</i>}
            </span>
          ))}
        </span>
        <span className="db-block">#{demo?.block ? demo.block.toLocaleString('en-US') : '…'}</span>
        <span className="r"><span>Documentation</span><span>API keys</span></span>
      </footer>

      {cur && (
        <span className="cm-cursor" aria-hidden style={{ transform: `translate(${cur.x}px, ${cur.y}px)` }}>
          <svg viewBox="0 0 24 26" width="22" height="24">
            <defs><linearGradient id="dd-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#C9B8FF" /><stop offset="1" stopColor="#7C5CFF" /></linearGradient></defs>
            <path d="M3.2 2.4c-.5-.4-1.2 0-1.1.6l2.6 19.6c.1.7 1 .9 1.4.3l4.3-6 7.4-.5c.7 0 1-.9.4-1.3z" fill="url(#dd-g)" stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
          </svg>
          <span className="cm-cursor-tag">Quarn agent</span>
          {cur.click > 0 && <i key={cur.click} className="cm-ripple" />}
        </span>
      )}
    </div>
  );
}
