'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DevTrade, Marks, Tweet } from '@/lib/marks';
import { createChart, CrosshairMode, PriceScaleMode, type IChartApi, type ISeriesApi, type Logical, type UTCTimestamp } from 'lightweight-charts';
import { fitBars, localTick, localTime } from './chartTime';
import {
  Camera, ChartCandlestick, ChartLine, Crosshair, Eye, EyeOff, Lock, LockOpen, Magnet, Maximize2, Minimize2, Minus,
  MoveRight, MoveUpRight, Ruler, Square, Trash2, Type, GripVertical,
} from 'lucide-react';
import { EXPLORER } from '@/lib/wallet';

type Candle = { t: number; o: number; h: number; l: number; c: number; v: number };
type Iv = '1m' | '5m' | '15m' | '1h' | '4h' | '1d';
type Tool = 'cross' | 'trend' | 'ray' | 'hline' | 'vline' | 'rect' | 'fib' | 'text' | 'measure';
/** A drawing point: logical bar index (can be past the last bar) and price in quote units (unit-independent). */
type Pt = { l: number; p: number };
type Drawing = { id: number; type: Exclude<Tool, 'cross' | 'measure'>; a: Pt; b?: Pt; text?: string };

const IVS: Iv[] = ['1m', '5m', '15m', '1h', '4h', '1d'];
const IND = [{ k: 'vol', l: 'Volume' }, { k: 'ma20', l: 'MA 20' }, { k: 'ema50', l: 'EMA 50' }, { k: 'vwap', l: 'VWAP' }] as const;
type Ind = (typeof IND)[number]['k'];
const TWO_POINT = new Set<Tool>(['trend', 'ray', 'rect', 'fib', 'measure']);
const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
const TOOLS: { k: Tool; icon: React.ComponentType<{ 'aria-hidden'?: boolean }>; tip: string }[] = [
  { k: 'cross', icon: Crosshair, tip: 'Crosshair' },
  { k: 'trend', icon: MoveUpRight, tip: 'Trend line: click two points' },
  { k: 'ray', icon: MoveRight, tip: 'Ray: click two points' },
  { k: 'hline', icon: Minus, tip: 'Horizontal line: click a price' },
  { k: 'vline', icon: GripVertical, tip: 'Vertical line: click a time' },
  { k: 'rect', icon: Square, tip: 'Rectangle: click two corners' },
  { k: 'fib', icon: ChartLine, tip: 'Fib retracement: click high and low' },
  { k: 'text', icon: Type, tip: 'Text: click where to write' },
  { k: 'measure', icon: Ruler, tip: 'Measure: click two points' },
];

const SUB = '₀₁₂₃₄₅₆₇₈₉';
// market cap reads 3.2K / 15.4K / 1.20M; prices keep their zeros (0.00001662), and past 6 zeros use 0.0₇1662
const f = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `${(n / 1e3).toFixed(a >= 1e4 ? 1 : 2)}K`;
  if (a >= 1) return n.toFixed(a >= 100 ? 2 : 4);
  if (a < 1e-12) return '0'; // axis ticks around zero come back as 1e-17 style float dust
  const zeros = Math.ceil(-Math.log10(a)) - 1;
  if (zeros <= 6) return n.toFixed(Math.min(12, zeros + 4));
  const digits = String(Math.round(a * 10 ** (zeros + 4))).slice(0, 4);
  return `${n < 0 ? '-' : ''}0.0${String(zeros).split('').map((d) => SUB[+d]).join('')}${digits}`;
};
const usd = (n: number) => `$${f(n)}`;
const ago = (t: number) => { const s = Math.max(0, (Date.now() - t) / 1000); return s < 60 ? `${Math.round(s)}s` : s < 3600 ? `${Math.round(s / 60)}m` : s < 86400 ? `${Math.round(s / 3600)}h` : `${Math.round(s / 86400)}d`; };
const shortA = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

type Pin =
  | { kind: 'dev'; key: string; x: number; y: number; side: 'buy' | 'sell'; own: boolean; trades: DevTrade[]; usd: number | null; mc: number | null; t: number }
  | { kind: 'paid'; key: string; x: number; y: number; t: number }
  | { kind: 'x'; key: string; x: number; y: number; tweet: Tweet };
const sma = (xs: number[], n: number) => xs.map((_, i) => (i + 1 < n ? null : xs.slice(i + 1 - n, i + 1).reduce((a, b) => a + b, 0) / n));
const ema = (xs: number[], n: number) => { const k = 2 / (n + 1); let p: number | null = null; return xs.map((x) => (p = p === null ? x : x * k + p * (1 - k))); };

/**
 * TradingView-style chart: intervals, candles/line, indicators, Price/Mcap, USD/quote, a full drawing toolbar
 * (trend, ray, horizontal, vertical, rectangle, fib, text, measure, magnet, lock, hide), log/% scales.
 */
export default function ProChart({ chain, pool, token, sym, quote, quoteAddr, quoteUsd, mcapPerPrice }: { chain: string; pool: string | null; token?: string; sym: string; quote?: string; quoteAddr?: string | null; quoteUsd?: number | null; mcapPerPrice?: number | null }) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const main = useRef<ISeriesApi<'Candlestick'> | ISeriesApi<'Line'> | null>(null);
  const extra = useRef<ISeriesApi<'Line' | 'Histogram'>[]>([]);
  const data = useRef<Candle[]>([]);
  const misses = useRef(0);

  const [iv, setIv] = useState<Iv>('15m');
  const [kind, setKind] = useState<'candle' | 'line'>('candle');
  const [unitPick, setUnit] = useState<'price' | 'mcap'>('mcap');
  const [cur, setCur] = useState<'usd' | 'token'>('usd');
  // market cap needs the supply (mcapPerPrice) and USD; until both are there the chart shows price
  const unit: 'price' | 'mcap' = unitPick === 'mcap' && mcapPerPrice && cur === 'usd' ? 'mcap' : 'price';
  const [ind, setInd] = useState<Set<Ind>>(new Set(['vol']));
  const [indOpen, setIndOpen] = useState(false);
  const [tool, setTool] = useState<Tool>('cross');
  const [magnet, setMagnet] = useState(false);
  const [locked, setLocked] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  // drawings are kept per token in this browser, so they survive a refresh
  const drawKey = `quarn.draw.${chain}.${token ?? pool ?? sym}`;
  const loaded = useRef(false);
  useEffect(() => {
    try { const v = localStorage.getItem(drawKey); if (v) setDrawings(JSON.parse(v) as Drawing[]); } catch { /* private mode */ }
    loaded.current = true;
  }, [drawKey]);
  useEffect(() => {
    if (!loaded.current) return;
    try { if (drawings.length) localStorage.setItem(drawKey, JSON.stringify(drawings.slice(-200))); else localStorage.removeItem(drawKey); } catch { /* storage full or blocked */ }
  }, [drawings, drawKey]);
  const [draft, setDraft] = useState<{ a: Pt; b: Pt } | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [measure, setMeasure] = useState<{ a: Pt; b: Pt } | null>(null);
  const [, redraw] = useState(0);
  const [mode, setMode] = useState<'normal' | 'log' | 'pct'>('normal');
  const [full, setFull] = useState(false);
  const [legend, setLegend] = useState<Candle | null>(null);
  const [status, setStatus] = useState('loading…');
  const [clock, setClock] = useState('');
  const [src, setSrc] = useState<{ source: string; degraded: boolean } | null>(null);

  // chart markers: dev buys and sells, DEX Paid, X posts with the CA (when the server has X API access)
  const [marks, setMarks] = useState<Marks | null>(null);
  const [show, setShow] = useState({ dev: true, paid: true, x: true });
  const [hover, setHover] = useState<string | null>(null);
  useEffect(() => {
    if (!token) return;
    let live = true;
    const get = () => fetch(`/api/quarn/marks/${token}`, { cache: 'no-store' }).then((r) => r.json()).then((j: { data?: Marks }) => { if (live && j.data) setMarks(j.data); }).catch(() => null);
    setMarks(null); get();
    const id = setInterval(() => { if (document.visibilityState !== 'hidden') get(); }, 60_000);
    return () => { live = false; clearInterval(id); };
  }, [token]);

  const usdMult = cur === 'usd' && quoteUsd ? quoteUsd : 1;
  const mult = usdMult * (unit === 'mcap' && cur === 'usd' && mcapPerPrice ? mcapPerPrice : 1);

  // chart instance
  useEffect(() => {
    const el = box.current!;
    const c = createChart(el, {
      autoSize: true,
      layout: { background: { color: 'transparent' }, textColor: 'rgba(255,255,255,.6)', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 10 },
      grid: { vertLines: { color: 'rgba(255,255,255,.04)' }, horzLines: { color: 'rgba(255,255,255,.05)' } },
      rightPriceScale: { borderColor: 'rgba(255,255,255,.08)', minimumWidth: 70, scaleMargins: { top: 0.08, bottom: 0.22 } },
      // axis ticks and the crosshair label in the viewer's own time zone, the same one the clock shows
      timeScale: { borderColor: 'rgba(255,255,255,.08)', timeVisible: true, secondsVisible: false, rightOffset: 8, tickMarkFormatter: localTick },
      crosshair: { mode: CrosshairMode.Normal },
      handleScale: { axisPressedMouseMove: { price: true, time: true }, mouseWheel: true, pinch: true },
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: true },
      localization: { priceFormatter: (p: number) => f(p), timeFormatter: localTime },
    });
    chart.current = c;
    const bump = () => redraw((n) => n + 1);
    c.timeScale().subscribeVisibleLogicalRangeChange(bump);
    c.subscribeCrosshairMove((p) => {
      bump();
      if (!p.time) { setLegend(null); return; }
      const k = data.current.find((x) => x.t === (p.time as number) * 1000);
      if (k) setLegend(k);
    });
    const ro = new ResizeObserver(bump);
    ro.observe(el);
    return () => { ro.disconnect(); c.remove(); chart.current = null; main.current = null; extra.current = []; };
  }, []);

  // draw candles + indicators
  const render = useCallback(() => {
    const c = chart.current;
    if (!c) return;
    for (const s of extra.current) c.removeSeries(s);
    extra.current = [];
    if (main.current) { c.removeSeries(main.current); main.current = null; }
    const ks = data.current.map((k) => ({ ...k, o: k.o * mult, h: k.h * mult, l: k.l * mult, c: k.c * mult }));
    if (!ks.length) return;
    const t = (k: Candle) => (k.t / 1000) as UTCTimestamp;
    // tick size follows the price: without it a 0.0035 token only shows "0" and the last price on the axis
    const ref = Math.max(...ks.map((k) => k.h)) || 1;
    const decimals = Math.min(12, Math.max(2, Math.ceil(-Math.log10(ref)) + 3));
    const priceFormat = { type: 'custom' as const, formatter: f, minMove: Math.pow(10, -decimals) };
    if (kind === 'candle') {
      const s = c.addCandlestickSeries({ upColor: '#2FE3AC', downColor: '#FF5C6C', borderVisible: false, wickUpColor: '#2FE3AC', wickDownColor: '#FF5C6C', priceLineColor: '#9C7BFF', priceFormat });
      s.setData(ks.map((k) => ({ time: t(k), open: k.o, high: k.h, low: k.l, close: k.c })));
      main.current = s;
    } else {
      const s = c.addLineSeries({ color: '#9C7BFF', lineWidth: 2, priceLineColor: '#9C7BFF', priceFormat });
      s.setData(ks.map((k) => ({ time: t(k), value: k.c })));
      main.current = s;
    }
    const closes = ks.map((k) => k.c);
    if (ind.has('vol')) {
      const v = c.addHistogramSeries({ priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false });
      c.priceScale('vol').applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
      v.setData(ks.map((k) => ({ time: t(k), value: k.v, color: k.c >= k.o ? 'rgba(47,227,172,.35)' : 'rgba(255,92,108,.35)' })));
      extra.current.push(v);
    }
    const addLine = (vals: (number | null)[], color: string) => {
      const s = c.addLineSeries({ color, lineWidth: 1, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false, priceFormat });
      s.setData(ks.flatMap((k, i) => (vals[i] === null ? [] : [{ time: t(k), value: vals[i]! }])));
      extra.current.push(s);
    };
    if (ind.has('ma20')) addLine(sma(closes, 20), '#FFAA46');
    if (ind.has('ema50')) addLine(ema(closes, 50), '#5CC8FF');
    if (ind.has('vwap')) { let pv = 0, vv = 0; addLine(ks.map((k) => { pv += ((k.h + k.l + k.c) / 3) * k.v; vv += k.v; return vv ? pv / vv : null; }), '#FF7AC6'); }
    c.priceScale('right').applyOptions({ mode: mode === 'log' ? PriceScaleMode.Logarithmic : mode === 'pct' ? PriceScaleMode.Percentage : PriceScaleMode.Normal });
    redraw((n) => n + 1);
  }, [kind, ind, mode, mult]);

  // price and painter via refs, so a HYPE price tick never restarts the fetch loop
  const quoteRef = useRef(quoteUsd); quoteRef.current = quoteUsd;
  const renderRef = useRef(render); renderRef.current = render;
  // fetch + live refresh: cached market candles and the chart router at once, whichever has data first
  const load = useCallback(async (fit: boolean) => {
    if (!pool) { setStatus('loading…'); return; }
    type B = { candles?: Candle[]; source?: string; degraded?: boolean };
    const qs = new URLSearchParams({ chain, pool, tf: iv === '1d' ? 'D' : iv, limit: '300' });
    const fromRouter = fetch(`/api/chart?${qs}`, { cache: 'no-store' }).then((r) => r.json() as Promise<B>).catch(() => ({} as B));
    const viaLive = (qq: string, usd: boolean) => fetch(`/api/quarn/live/${token}?${qq}`, { cache: 'no-store' }).then((r) => r.json())
      .then((j: { data?: { candles?: Candle[] } | null }): B => {
        const q = quoteRef.current; const k = usd && q ? 1 / q : 1;
        return { candles: (j.data?.candles ?? []).map((x) => ({ ...x, o: x.o * k, h: x.h * k, l: x.l * k, c: x.c * k, t: x.t / 1000 })), source: 'gt (cached)', degraded: false };
      }).catch(() => ({} as B));
    const fromCache = token
      ? viaLive(`iv=${iv}&cur=token`, false)
      : Promise.resolve({} as B);
    // fastest: candles built from this pool's on-chain swaps (v4 pools, 1m to 15m)
    const onChain = token && quoteAddr && /^0x([0-9a-fA-F]{64}|[0-9a-fA-F]{40})$/.test(pool) && (iv === '1m' || iv === '5m' || iv === '15m');
    const fromChain: Promise<B> = onChain
      ? fetch(`/api/quarn/candles/${pool}?token=${token}&quote=${quoteAddr}&iv=${iv}`, { cache: 'no-store' }).then((r) => r.json())
          .then((j: { data?: { candles: Candle[] } }) => ({ candles: j.data?.candles ?? [], source: 'chain', degraded: false })).catch(() => ({} as B))
      : Promise.resolve({} as B);
    const paint = (b: B) => {
      const cs = (b.candles ?? []).filter((k) => k.o > 0 && k.h > 0 && k.l > 0 && k.c > 0);
      if (!cs.length) return false;
      misses.current = 0;
      data.current = cs.map((k) => ({ ...k, t: k.t * 1000 }));
      setSrc({ source: b.source ?? '—', degraded: Boolean(b.degraded) });
      setStatus('');
      renderRef.current();
      if (fit) fitBars(chart.current, cs.length);
      return true;
    };
    let shown = false;
    if (onChain) {
      // chain answers in well under a second; GeckoTerminal is only a fallback here. A pool read for the first time
      // answers with its last hour only (the rest fills in on the server), so while the chain has few bars the source
      // with the longer history is shown instead; the chain takes over once it is complete
      const ch = await fromChain;
      const n = ch.candles?.length ?? 0;
      if (n >= 40 || !data.current.length) shown = paint(ch);
      if (n < 40) {
        const [cached, routed] = await Promise.all([fromCache, fromRouter]);
        const longer = [routed, cached].filter((b) => (b.candles?.length ?? 0) > Math.max(n, 1)).sort((a, b) => (b.candles!.length - a.candles!.length))[0];
        if (longer) shown = paint(longer) || shown;
        else if (!shown) shown = paint(ch);
      }
    } else {
      shown = paint(await Promise.race([fromCache, fromRouter]));
      const [cached, routed] = await Promise.all([fromCache, fromRouter]);
      if (routed.candles?.length && (routed.source === 'own' || !shown)) shown = paint(routed) || shown;
      else if (!shown) shown = paint(cached);
    }
    if (!shown && !data.current.length) {
      misses.current += 1;
      setStatus(misses.current >= 8 ? 'Chart data is not available for this pool right now.' : 'loading…');
      if (misses.current < 8) setTimeout(() => load(fit), 3000);
    }
  }, [chain, pool, token, iv, quoteAddr]);
  useEffect(() => {
    data.current = []; misses.current = 0; setStatus('loading…'); load(true);
    const id = setInterval(() => { if (document.visibilityState !== 'hidden') load(false); }, iv === '1m' ? 15_000 : 30_000);
    return () => clearInterval(id);
  }, [load]);
  useEffect(() => { if (data.current.length) render(); }, [render]);
  useEffect(() => { const id = setInterval(() => setClock(new Date().toLocaleTimeString('en-US', { hour12: false, timeZone: 'America/New_York' }) + ' US'), 1000); return () => clearInterval(id); }, []);

  // ── drawing overlay ──
  const toPt = (x: number, y: number): Pt | null => {
    const c = chart.current, s = main.current;
    if (!c || !s) return null;
    const l = c.timeScale().coordinateToLogical(x);
    const raw = s.coordinateToPrice(y);
    if (l === null || raw === null) return null;
    let p: number = raw;
    if (magnet) {
      const k = data.current[Math.round(l)];
      if (k) { const opts = [k.o, k.h, k.l, k.c].map((v) => v * mult); p = opts.reduce((a, b) => (Math.abs(b - p) < Math.abs(a - p) ? b : a)); }
    }
    return { l: magnet ? Math.round(l) : l, p: p / mult };
  };
  const toXY = (pt: Pt) => {
    const c = chart.current, s = main.current;
    if (!c || !s) return null;
    const x = c.timeScale().logicalToCoordinate(pt.l as Logical);
    const y = s.priceToCoordinate(pt.p * mult);
    return x === null || y === null ? null : { x, y };
  };
  const local = (e: React.PointerEvent) => { const r = (e.currentTarget as SVGElement).getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const priceArea = () => box.current ? box.current.clientWidth - (chart.current?.priceScale('right').width() ?? 70) : 0;

  const onDown = (e: React.PointerEvent) => {
    if (tool === 'cross' || locked) return;
    const { x, y } = local(e);
    if (x > priceArea()) return;
    const pt = toPt(x, y);
    if (!pt) return;
    if (tool === 'hline' || tool === 'vline') { setDrawings((d) => [...d, { id: Date.now(), type: tool, a: pt }]); setTool('cross'); return; }
    if (tool === 'text') {
      const text = window.prompt('Text');
      if (text) setDrawings((d) => [...d, { id: Date.now(), type: 'text', a: pt, text }]);
      setTool('cross'); return;
    }
    if (!draft) { setDraft({ a: pt, b: pt }); if (tool === 'measure') setMeasure(null); return; }
    if (tool === 'measure') setMeasure({ a: draft.a, b: pt });
    else setDrawings((d) => [...d, { id: Date.now(), type: tool as Drawing['type'], a: draft.a, b: pt }]);
    setDraft(null); setTool('cross');
  };
  const onMove = (e: React.PointerEvent) => {
    if (!draft) return;
    const { x, y } = local(e);
    const pt = toPt(x, y);
    if (pt) setDraft((d) => (d ? { ...d, b: pt } : d));
  };
  useEffect(() => { if (tool !== 'measure' && tool !== 'cross') setMeasure(null); if (!TWO_POINT.has(tool)) setDraft(null); }, [tool]);
  const pickedRef = useRef<number | null>(null);
  useEffect(() => { pickedRef.current = picked; }, [picked]);
  useEffect(() => { chart.current?.applyOptions({ crosshair: { mode: magnet ? CrosshairMode.Magnet : CrosshairMode.Normal } }); }, [magnet]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setDraft(null); setTool('cross'); setMeasure(null); setPicked(null); }
      if ((e.key === 'Delete' || e.key === 'Backspace') && pickedRef.current !== null && !(e.target as HTMLElement).closest('input,textarea')) {
        const id = pickedRef.current; setDrawings((d) => d.filter((x) => x.id !== id)); setPicked(null);
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  const W = box.current?.clientWidth ?? 0, H = box.current?.clientHeight ?? 0, PX = priceArea();
  const shape = (d: Drawing | { id: string; type: Tool; a: Pt; b?: Pt; text?: string }, preview = false) => {
    const A = toXY(d.a); if (!A) return null;
    const B = d.b ? toXY(d.b) : null;
    const col = preview ? '#C9B8FF' : '#9C7BFF';
    const key = `${d.id}`;
    switch (d.type) {
      case 'hline': return <g key={key}><line x1={0} x2={PX} y1={A.y} y2={A.y} stroke="#FFAA46" strokeWidth={1.2} strokeDasharray="5 4" /><rect x={PX} y={A.y - 9} width={70} height={18} fill="#FFAA46" rx={3} /><text x={PX + 6} y={A.y + 4} className="pc-ovl-lab dark">{f(d.a.p * mult)}</text></g>;
      case 'vline': return <line key={key} x1={A.x} x2={A.x} y1={0} y2={H} stroke="#5CC8FF" strokeWidth={1.2} strokeDasharray="5 4" />;
      case 'text': return <text key={key} x={A.x} y={A.y} className="pc-ovl-text">{d.text}</text>;
    }
    if (!B) return null;
    if (d.type === 'trend') return <g key={key}><line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke={col} strokeWidth={2} /><circle cx={A.x} cy={A.y} r={3} fill={col} /><circle cx={B.x} cy={B.y} r={3} fill={col} /></g>;
    if (d.type === 'ray') {
      const dx = B.x - A.x, dy = B.y - A.y, k = dx === 0 ? 0 : (PX - A.x) / dx;
      const ex = dx >= 0 ? PX : 0, ey = dx >= 0 ? A.y + dy * k : A.y - dy * (A.x / (dx || 1));
      return <g key={key}><line x1={A.x} y1={A.y} x2={dx === 0 ? A.x : ex} y2={dx === 0 ? (dy > 0 ? H : 0) : ey} stroke={col} strokeWidth={2} /><circle cx={A.x} cy={A.y} r={3} fill={col} /></g>;
    }
    if (d.type === 'rect') return <rect key={key} x={Math.min(A.x, B.x)} y={Math.min(A.y, B.y)} width={Math.abs(B.x - A.x)} height={Math.abs(B.y - A.y)} fill="rgba(156,123,255,.12)" stroke={col} strokeWidth={1.2} />;
    if (d.type === 'fib') {
      const x1 = Math.min(A.x, B.x), x2 = Math.max(A.x, B.x, x1 + 40);
      return <g key={key}>{FIB.map((r, i) => {
        const p = d.a.p + (d.b!.p - d.a.p) * r, y = toXY({ l: d.a.l, p })?.y;
        if (y === undefined) return null;
        const c = ['#FF5C6C', '#FFAA46', '#C8E05A', '#2FE3AC', '#5CC8FF', '#9C7BFF', '#FF7AC6'][i];
        return <g key={r}><line x1={x1} x2={x2} y1={y} y2={y} stroke={c} strokeWidth={1} /><text x={x2 + 4} y={y + 3} className="pc-ovl-lab" fill={c}>{r} · {f(p * mult)}</text></g>;
      })}</g>;
    }
    if (d.type === 'measure') {
      const pct = ((d.b!.p - d.a.p) / d.a.p) * 100, bars = Math.round(d.b!.l - d.a.l), up = pct >= 0;
      const x = Math.min(A.x, B.x), y = Math.min(A.y, B.y);
      return <g key={key}><rect x={x} y={y} width={Math.abs(B.x - A.x)} height={Math.abs(B.y - A.y)} fill={up ? 'rgba(47,227,172,.14)' : 'rgba(255,92,108,.14)'} stroke={up ? '#2FE3AC' : '#FF5C6C'} />
        <rect x={(A.x + B.x) / 2 - 62} y={Math.max(A.y, B.y) + 6} width={124} height={20} rx={4} fill={up ? '#1E8F6E' : '#A53D48'} />
        <text x={(A.x + B.x) / 2} y={Math.max(A.y, B.y) + 20} textAnchor="middle" className="pc-ovl-lab dark" fill="#fff">{up ? '+' : ''}{pct.toFixed(2)}% · {bars} bars</text></g>;
    }
    return null;
  };

  const snap = () => {
    const cv = chart.current?.takeScreenshot();
    if (!cv) return;
    const a = document.createElement('a');
    a.href = cv.toDataURL('image/png'); a.download = `${sym}-${iv}.png`; a.click();
  };

  const last = legend ?? data.current[data.current.length - 1];
  const chg = last ? ((last.c - last.o) / last.o) * 100 : 0;
  const unitLabel = cur === 'usd' ? 'USD' : quote ?? 'quote';
  const active = tool !== 'cross';

  // ── markers: each trade, paid order or post is pinned to the candle it happened in ──
  const pins: Pin[] = [];
  const ks = data.current, cc = chart.current, ms = main.current;
  const ivMs = ({ '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14_400, '1d': 86_400 } as const)[iv] * 1000;
  const pxUsd = (k: Candle) => (quoteUsd ? k.c * quoteUsd : null);
  let devNet: number | null = null;
  if (marks && cc && ms && ks.length && !hidden) {
    // early: a trade from before the first candle sits on it (the chart's history can be shorter than the chain's)
    const barOf = (t: number, early = false) => {
      if (t >= ks[ks.length - 1]!.t + ivMs) return null;
      if (t < ks[0]!.t) return early ? ks[0]! : null;
      let lo = 0, hi = ks.length - 1;
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (ks[m]!.t <= t) lo = m; else hi = m - 1; }
      return ks[lo]!;
    };
    const at = (k: Candle, p: number) => { const x = cc.timeScale().timeToCoordinate((k.t / 1000) as UTCTimestamp); const y = ms.priceToCoordinate(p * mult); return x === null || y === null ? null : { x, y }; };
    const above = new Map<number, number>(); // stacked pins over one candle
    const up = (k: Candle) => { const n = above.get(k.t) ?? 0; above.set(k.t, n + 1); const p = at(k, k.h); return p ? { x: p.x, y: p.y - 14 - n * 24 } : null; };
    if (show.dev) {
      const groups = new Map<string, { k: Candle; side: 'buy' | 'sell'; own: boolean; trades: DevTrade[] }>();
      let net = 0, priced = true;
      for (const tr of marks.trades) {
        const k = barOf(tr.t, true); if (!k) continue;
        const key = `${k.t}:${tr.side}:${tr.own ? 'd' : 'c'}`;
        const g = groups.get(key) ?? { k, side: tr.side, own: tr.own, trades: [] };
        g.trades.push(tr); groups.set(key, g);
        const p = pxUsd(k); if (p === null) priced = false; else net += (tr.side === 'sell' ? 1 : -1) * tr.tokens * p;
      }
      devNet = priced && groups.size ? net : null;
      for (const [key, g] of groups) {
        const pos = g.side === 'sell' ? up(g.k) : (() => { const p = at(g.k, g.k.l); return p ? { x: p.x, y: p.y + 14 } : null; })();
        if (!pos) continue;
        const p = pxUsd(g.k), tokens = g.trades.reduce((s, x) => s + x.tokens, 0);
        pins.push({ kind: 'dev', key: `d${key}`, ...pos, side: g.side, own: g.own, trades: g.trades, usd: p === null ? null : tokens * p, mc: p !== null && mcapPerPrice ? p * mcapPerPrice : null, t: g.trades[g.trades.length - 1]!.t });
      }
    }
    if (show.paid && marks.paid) { const k = barOf(marks.paid.since); const pos = k && up(k); if (pos) pins.push({ kind: 'paid', key: 'paid', ...pos, t: marks.paid.since }); }
    if (show.x) for (const tw of marks.tweets) { const k = barOf(tw.t); const pos = k && up(k); if (pos) pins.push({ kind: 'x', key: `x${tw.id}`, ...pos, tweet: tw }); }
  }
  const PXW = PX || W;
  const card = (p: Pin) => {
    const left = Math.max(4, Math.min(p.x + 14, PXW - 268)), top = Math.max(4, Math.min(p.y - 20, H - 200));
    const style = { left, top };
    const when = (t: number) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    if (p.kind === 'dev') {
      const tokens = p.trades.reduce((s, x) => s + x.tokens, 0);
      const wallets = [...new Set(p.trades.map((x) => x.wallet))];
      const dv = marks!.dev;
      return (
        <div className="pc-card" style={style} role="tooltip">
          <div className="pc-card-h"><span className={`pc-pin d static ${p.own ? '' : 'cl'}`}>D</span><div><b>{p.own ? 'Dev' : 'Dev cluster'}</b><small>{wallets.length === 1 ? shortA(wallets[0]!) : `${wallets.length} wallets`} · {p.own ? 'creator wallet' : 'bundled or funded by the dev'}</small></div></div>
          {wallets.length > 1 && <div className="pc-card-wallets">{wallets.slice(0, 4).map((w) => <span key={w}>{shortA(w)}</span>)}{wallets.length > 4 && <span>+{wallets.length - 4}</span>}</div>}
          <div className={`pc-card-trade ${p.side}`}><span>{p.side === 'sell' ? '↘ SOLD' : '↗ BOUGHT'}</span><b>{p.usd !== null ? usd(p.usd) : `${f(tokens)} ${sym}`}</b></div>
          <div className="pc-card-meta"><span>{when(p.t)}</span><span>{p.trades.length} trade{p.trades.length > 1 ? 's' : ''}{p.mc !== null ? ` @ MC ${usd(p.mc)}` : ''}</span></div>
          <div className="pc-card-stats">
            <span>Dev net flow on chart</span><b className={devNet === null ? '' : devNet >= 0 ? 'up' : 'down'}>{devNet === null ? '—' : `${devNet >= 0 ? '+' : '-'}${usd(Math.abs(devNet))}`}</b>
            <span>Dev trades</span><b>{marks!.trades.length}</b>
            <span>Dev holds now</span><b>{dv?.holdsPct == null ? '—' : `${dv.holdsPct}%`}</b>
            {dv && dv.wallets > 1 && <><span>Cluster holds ({dv.wallets} wallets)</span><b>{dv.clusterPct == null ? '—' : `${dv.clusterPct}%`}</b></>}
          </div>
          <small className="pc-card-note">Sells minus buys at each candle&apos;s close. Estimate, not exact PnL.</small>
        </div>
      );
    }
    if (p.kind === 'paid') return (
      <div className="pc-card" style={style} role="tooltip">
        <div className="pc-card-h"><span className="pc-pin paid static">$</span><div><b>DEX Paid</b><small>DexScreener token profile approved</small></div></div>
        <div className="pc-card-meta"><span>{when(p.t)}</span><span>{ago(p.t)} ago</span></div>
      </div>
    );
    const tw = p.tweet;
    return (
      <div className="pc-card" style={style} role="tooltip">
        <div className="pc-card-h">
          {tw.author.avatar ? <img className="pc-pin static" src={`/api/quarn/img?u=${encodeURIComponent(tw.author.avatar)}`} alt="" width={28} height={28} /> : <span className="pc-pin x static">{tw.author.name[0]}</span>}
          <div><b>{tw.author.name}</b><small>@{tw.author.username}{tw.author.followers !== null ? ` · ${f(tw.author.followers)} followers` : ''} · {ago(tw.t)} ago</small></div>
        </div>
        <p className="pc-card-text">{tw.text}</p>
      </div>
    );
  };
  const pinOf = (p: Pin) => {
    const open = hover === p.key;
    const common = { onPointerEnter: () => setHover(p.key), onPointerLeave: () => setHover((h) => (h === p.key ? null : h)), onFocus: () => setHover(p.key), onBlur: () => setHover(null) };
    const style = { left: p.x, top: p.y };
    if (p.kind === 'dev') return <a key={p.key} className={`pc-pin d ${p.side} ${p.own ? '' : 'cl'} ${open ? 'open' : ''}`} style={style} href={`${EXPLORER}/tx/${p.trades[p.trades.length - 1]!.tx}`} target="_blank" rel="noreferrer" aria-label={`${p.own ? 'Dev' : 'Dev cluster'} ${p.side === 'sell' ? 'sold' : 'bought'}${p.usd !== null ? ` ${usd(p.usd)}` : ''}`} {...common}>D{p.trades.length > 1 && <sup>{p.trades.length}</sup>}</a>;
    if (p.kind === 'paid') return <span key={p.key} tabIndex={0} className={`pc-pin paid ${open ? 'open' : ''}`} style={style} aria-label="DEX Paid" {...common}>$</span>;
    return <a key={p.key} className={`pc-pin x ${open ? 'open' : ''}`} style={style} href={`https://x.com/${p.tweet.author.username}/status/${p.tweet.id}`} target="_blank" rel="noreferrer" aria-label={`Post by @${p.tweet.author.username}`} {...common}>{p.tweet.author.avatar ? <img src={`/api/quarn/img?u=${encodeURIComponent(p.tweet.author.avatar)}`} alt="" /> : p.tweet.author.name[0]}</a>;
  };
  const hovered = pins.find((p) => p.key === hover);

  return (
    <div className={`pc ${full ? 'pc-full' : ''}`}>
      <div className="pc-top">
        <div className="pc-grp">{IVS.map((x) => <button key={x} type="button" className={iv === x ? 'on' : ''} onClick={() => setIv(x)}>{x === '1d' ? 'D' : x}</button>)}</div>
        <span className="pc-sep" />
        <div className="pc-grp">
          <button type="button" className={kind === 'candle' ? 'on' : ''} onClick={() => setKind('candle')} aria-label="Candles"><ChartCandlestick aria-hidden /></button>
          <button type="button" className={kind === 'line' ? 'on' : ''} onClick={() => setKind('line')} aria-label="Line"><ChartLine aria-hidden /></button>
        </div>
        <span className="pc-sep" />
        <div className="pc-ind">
          <button type="button" onClick={() => setIndOpen((o) => !o)} aria-expanded={indOpen}><i>ƒx</i> Indicators</button>
          {indOpen && (
            <div className="pc-menu">
              {IND.map((x) => (
                <label key={x.k}><input type="checkbox" checked={ind.has(x.k)} onChange={() => setInd((s) => { const n = new Set(s); if (n.has(x.k)) n.delete(x.k); else n.add(x.k); return n; })} /> {x.l}</label>
              ))}
            </div>
          )}
        </div>
        <span className="pc-sep" />
        <div className="pc-grp pc-txt">
          <button type="button" className={unit === 'price' ? 'on' : ''} onClick={() => setUnit('price')}>Price</button>/
          <button type="button" className={unit === 'mcap' ? 'on' : ''} onClick={() => { setUnit('mcap'); setCur('usd'); }} disabled={!mcapPerPrice}>Mcap</button>
        </div>
        <span className="pc-sep" />
        <div className="pc-grp pc-txt">
          <button type="button" className={cur === 'usd' ? 'on' : ''} onClick={() => setCur('usd')}>USD</button>/
          <button type="button" className={cur === 'token' ? 'on' : ''} onClick={() => { setCur('token'); setUnit('price'); }}>{quote ?? 'Quote'}</button>
        </div>
        <span className="pc-sep" />
        <div className="pc-grp pc-txt pc-marks" aria-label="Chart markers">
          <button type="button" className={show.dev ? 'on' : ''} onClick={() => setShow((m) => ({ ...m, dev: !m.dev }))} aria-pressed={show.dev} title="Dev buys and sells">Dev{marks?.trades.length ? <small>{marks.trades.length}</small> : null}</button>
          <button type="button" className={show.paid ? 'on' : ''} onClick={() => setShow((m) => ({ ...m, paid: !m.paid }))} aria-pressed={show.paid} title="When DEX Paid was approved" disabled={!marks?.paid}>Paid</button>
          {marks?.x && <button type="button" className={show.x ? 'on' : ''} onClick={() => setShow((m) => ({ ...m, x: !m.x }))} aria-pressed={show.x} title="Posts on X with this contract address">X{marks.tweets.length ? <small>{marks.tweets.length}</small> : null}</button>}
        </div>
        <div className="pc-right">
          <button type="button" onClick={snap} aria-label="Save chart image"><Camera aria-hidden /></button>
          <button type="button" onClick={() => setFull((x) => !x)} aria-label={full ? 'Exit full screen' : 'Full screen'}>{full ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}</button>
        </div>
      </div>
      <div className="pc-body">
        <div className="pc-tools" role="toolbar" aria-label="Drawing tools">
          {TOOLS.map(({ k, icon: I, tip }) => (
            <button key={k} type="button" className={tool === k ? 'on' : ''} onClick={() => { setDraft(null); setTool(k); }} aria-label={tip} title={tip} disabled={locked && k !== 'cross'}><I aria-hidden /></button>
          ))}
          <span className="pc-tsep" />
          <button type="button" className={magnet ? 'on' : ''} onClick={() => setMagnet((m) => !m)} aria-label="Magnet: snap to candle prices" title="Magnet: snap to candle prices"><Magnet aria-hidden /></button>
          <button type="button" className={locked ? 'on' : ''} onClick={() => setLocked((l) => !l)} aria-label={locked ? 'Unlock drawings' : 'Lock drawings'} title={locked ? 'Unlock drawings' : 'Lock drawings'}>{locked ? <Lock aria-hidden /> : <LockOpen aria-hidden />}</button>
          <button type="button" className={hidden ? 'on' : ''} onClick={() => setHidden((h) => !h)} aria-label={hidden ? 'Show drawings' : 'Hide drawings'} title={hidden ? 'Show drawings' : 'Hide drawings'}>{hidden ? <EyeOff aria-hidden /> : <Eye aria-hidden />}</button>
          <button type="button" onClick={() => { setDrawings([]); setMeasure(null); setDraft(null); }} aria-label="Remove all drawings" title="Remove all drawings"><Trash2 aria-hidden /></button>
        </div>
        <div className="pc-chart">
          <div className="pc-legend">
            <b>{sym}/{unitLabel}</b> <span>{unit === 'mcap' ? '(Market cap)' : ''} · {iv === '1d' ? '1D' : iv} · {src ? `source: ${src.source}` : 'Quarn'}</span>{src?.degraded && <span className="pc-badge" title="Some candles came from a slower or partial source">delayed data</span>}
            {last && <span className={chg >= 0 ? 'up' : 'down'}>O{f(last.o * mult)} H{f(last.h * mult)} L{f(last.l * mult)} C{f(last.c * mult)} {chg >= 0 ? '+' : ''}{chg.toFixed(2)}%</span>}
            {last && ind.has('vol') && <span className="pc-vol">Volume {f(last.v)}</span>}
            {active && <span className="pc-hint">{TOOLS.find((t) => t.k === tool)?.tip} · Esc to cancel</span>}
            {!active && picked !== null && <span className="pc-hint">Drawing selected · Delete to remove · Esc to deselect</span>}
          </div>
          <div ref={box} className="pc-canvas" />
          <svg className={`pc-ovl ${active ? 'drawing' : ''}`} width={W} height={H} onPointerDown={onDown} onPointerMove={onMove}>
            {!hidden && drawings.map((d) => (
              <g key={d.id} className={`pc-shape ${picked === d.id ? 'picked' : ''}`}
                onPointerDown={(e) => { if (tool !== 'cross' || locked) return; e.stopPropagation(); setPicked(d.id); }}
                onContextMenu={(e) => { if (locked) return; e.preventDefault(); setDrawings((x) => x.filter((y) => y.id !== d.id)); setPicked(null); }}>
                {shape(d)}
              </g>
            ))}
            {draft && shape({ id: 'draft', type: tool, a: draft.a, b: draft.b }, true)}
            {measure && shape({ id: 'measure', type: 'measure', a: measure.a, b: measure.b })}
          </svg>
          {pins.length > 0 && !active && (
            <div className="pc-pins" style={{ width: PXW }}>
              {pins.map(pinOf)}
              {hovered && card(hovered)}
            </div>
          )}
          {status === 'loading…' ? (
            <div className="pc-skel" aria-label="Loading chart">
              {Array.from({ length: 36 }, (_, i) => <i key={i} style={{ height: `${28 + Math.abs(Math.sin(i * 1.7)) * 46}%`, animationDelay: `${(i % 12) * 60}ms` }} />)}
            </div>
          ) : status ? <p className="db-note">{status}</p> : null}
        </div>
      </div>
      <div className="pc-bot">
        <span>{clock}</span>
        <div className="pc-grp pc-txt">
          <button type="button" className={mode === 'pct' ? 'on' : ''} onClick={() => setMode((m) => (m === 'pct' ? 'normal' : 'pct'))}>%</button>
          <button type="button" className={mode === 'log' ? 'on' : ''} onClick={() => setMode((m) => (m === 'log' ? 'normal' : 'log'))}>log</button>
          <button type="button" className={mode === 'normal' ? 'on' : ''} onClick={() => { setMode('normal'); fitBars(chart.current, data.current.length); chart.current?.priceScale('right').applyOptions({ autoScale: true }); }}>auto</button>
        </div>
      </div>
    </div>
  );
}
