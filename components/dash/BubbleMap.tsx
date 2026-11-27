'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Maximize2, Minimize2, RotateCcw, X } from 'lucide-react';
import { EXPLORER, short } from '@/lib/wallet';

export type HNode = { address: string; share: number; isContract: boolean; label: string | null };
export type HLink = { a: string; b: string; transfers: number };
export type BundleWallet = { address: string; share: number; funder: string | null; block: string | null; bundled: boolean; sameFunder: boolean };
export type BundleInfo = { launchBlock: string; earlyBuyers: number; bundles: { block: string; wallets: string[]; sameTx: boolean }[]; clusters: { funder: string; wallets: string[] }[]; wallets: BundleWallet[]; heldShare: number; verdict: 'clean' | 'light' | 'moderate' | 'heavy' } | null;

type Kind = 'bundle' | 'funder' | 'cluster' | 'contract' | 'holder';
type N = HNode & { kind: Kind; group: number; r: number; x: number; y: number; vx: number; vy: number; fixed: boolean };

const W = 900, H = 520;
const CLUSTER = ['#2FE3AC', '#5C8DFF', '#FFAA46', '#C8E05A', '#FF7AC6', '#9C7BFF'];
const COLOR: Record<Exclude<Kind, 'cluster'>, string> = { bundle: '#FF4D5E', funder: '#FF4D5E', contract: '#7A8092', holder: '#5A6072' };
const KIND_LABEL: Record<Kind, string> = { bundle: 'Launch bundler', funder: 'Funded several launch buyers', cluster: 'Linked holders', contract: 'Contract or pool', holder: 'Holder, no links' };

const colorOf = (n: N) => (n.kind === 'cluster' ? CLUSTER[(n.group - 1) % CLUSTER.length]! : COLOR[n.kind]);
const pct = (v: number) => (v >= 1 ? `${v.toFixed(1)}%` : v >= 0.01 ? `${v.toFixed(2)}%` : '<0.01%');

/** Holder map with a small force simulation: bubbles repel, linked holders pull together, any bubble can be dragged. */
export default function BubbleMap({ nodes: base, links: baseLinks, bundle }: { nodes: HNode[]; links: HLink[]; bundle?: BundleInfo }) {
  // graph: holders + bundler wallets still holding + funders as hubs
  const { list, links } = useMemo(() => {
    const flagged = new Set((bundle?.wallets ?? []).map((w) => w.address));
    const byAddr = new Map(base.map((n) => [n.address, n]));
    for (const w of bundle?.wallets ?? []) if (w.share > 0 && !byAddr.has(w.address)) byAddr.set(w.address, { address: w.address, share: w.share, isContract: false, label: 'launch bundle' });
    const funders = new Set((bundle?.clusters ?? []).map((c) => c.funder));
    for (const f of funders) if (!byAddr.has(f)) byAddr.set(f, { address: f, share: 0, isContract: false, label: 'funder' });
    const all = [...byAddr.values()];
    const has = (a: string) => byAddr.has(a);
    const links: HLink[] = [
      ...baseLinks.filter((l) => has(l.a) && has(l.b)),
      ...(bundle?.clusters ?? []).flatMap((c) => c.wallets.filter(has).map((w) => ({ a: c.funder, b: w, transfers: 3 }))),
      ...(bundle?.bundles ?? []).flatMap((x) => { const w = x.wallets.filter(has); return w.slice(1).map((b) => ({ a: w[0]!, b, transfers: 2 })); }),
    ].filter((l) => l.a !== l.b);
    // groups = connected components
    const parent = new Map(all.map((n) => [n.address, n.address]));
    const find = (a: string): string => (parent.get(a) === a ? a : find(parent.get(a)!));
    for (const l of links) parent.set(find(l.a), find(l.b));
    const gid = new Map<string, number>();
    const linked = new Set(links.flatMap((l) => [l.a, l.b]));
    const max = Math.max(...all.map((n) => n.share), 0.0001);
    const list: N[] = all.map((n, i) => {
      const kind: Kind = funders.has(n.address) ? 'funder' : flagged.has(n.address) ? 'bundle' : n.isContract ? 'contract' : linked.has(n.address) ? 'cluster' : 'holder';
      const root = find(n.address);
      if (kind === 'cluster' && !gid.has(root)) gid.set(root, gid.size + 1);
      const a = (i / Math.max(1, all.length)) * Math.PI * 2;
      return { ...n, kind, group: gid.get(root) ?? 0, r: kind === 'funder' ? 11 : Math.max(9, Math.sqrt(n.share / max) * 62), x: W / 2 + Math.cos(a) * 160, y: H / 2 + Math.sin(a) * 120, vx: 0, vy: 0, fixed: false };
    });
    return { list, links };
  }, [base, baseLinks, bundle]);

  // simulation
  const nodes = useRef<N[]>([]);
  const [, frame] = useState(0);
  const alpha = useRef(1);
  useEffect(() => { nodes.current = list.map((n) => ({ ...n })); alpha.current = 1; frame((f) => f + 1); }, [list]);
  useEffect(() => {
    let raf = 0;
    const step = () => {
      const ns = nodes.current;
      if (alpha.current > 0.02 && ns.length) {
        const at = new Map(ns.map((n) => [n.address, n]));
        const k = alpha.current;
        for (const n of ns) { n.vx += (W / 2 - n.x) * 0.004 * k; n.vy += (H / 2 - n.y) * 0.006 * k; }
        for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) {
          const a = ns[i]!, b = ns[j]!;
          let dx = b.x - a.x, dy = b.y - a.y; const d = Math.hypot(dx, dy) || 0.01; dx /= d; dy /= d;
          const min = a.r + b.r + 14;
          const push = d < min ? (min - d) * 0.5 : (900 / (d * d)) * k;
          a.vx -= dx * push; a.vy -= dy * push; b.vx += dx * push; b.vy += dy * push;
        }
        for (const l of links) {
          const a = at.get(l.a), b = at.get(l.b); if (!a || !b) continue;
          const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01;
          const f = (d - (a.r + b.r + 34)) * 0.02 * k;
          a.vx += (dx / d) * f; a.vy += (dy / d) * f; b.vx -= (dx / d) * f; b.vy -= (dy / d) * f;
        }
        for (const n of ns) {
          if (n.fixed) { n.vx = n.vy = 0; continue; }
          n.vx *= 0.6; n.vy *= 0.6; n.x += n.vx; n.y += n.vy;
          n.x = Math.max(n.r + 4, Math.min(W - n.r - 4, n.x)); n.y = Math.max(n.r + 4, Math.min(H - n.r - 18, n.y));
        }
        alpha.current *= 0.985;
        frame((f) => f + 1);
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [links]);

  // interaction: drag bubbles, pan, wheel zoom
  const svg = useRef<SVGSVGElement>(null);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const drag = useRef<{ node?: N; panX?: number; panY?: number; sx: number; sy: number; moved: boolean } | null>(null);
  const toWorld = (cx: number, cy: number) => {
    const r = svg.current!.getBoundingClientRect();
    const sx = ((cx - r.left) / r.width) * W, sy = ((cy - r.top) / r.height) * H;
    return { x: (sx - view.x) / view.k, y: (sy - view.y) / view.k };
  };
  const [hover, setHover] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [full, setFull] = useState(false);

  const onDown = (e: React.PointerEvent, node?: N) => {
    e.stopPropagation();
    svg.current?.setPointerCapture?.(e.pointerId);
    drag.current = node ? { node, sx: e.clientX, sy: e.clientY, moved: false } : { panX: view.x, panY: view.y, sx: e.clientX, sy: e.clientY, moved: false };
    if (node) { node.fixed = true; alpha.current = Math.max(alpha.current, 0.3); }
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 3) d.moved = true;
    if (d.node) { const p = toWorld(e.clientX, e.clientY); d.node.x = p.x; d.node.y = p.y; alpha.current = Math.max(alpha.current, 0.3); frame((f) => f + 1); }
    else { const r = svg.current!.getBoundingClientRect(); setView((v) => ({ ...v, x: d.panX! + ((e.clientX - d.sx) / r.width) * W, y: d.panY! + ((e.clientY - d.sy) / r.height) * H })); }
  };
  const onUp = () => {
    const d = drag.current; drag.current = null;
    if (d?.node) { if (!d.moved) setSel((s) => (s === d.node!.address ? null : d.node!.address)); }
    else if (d && !d.moved) setSel(null);
  };
  const onWheel = (e: React.WheelEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * W, sy = ((e.clientY - r.top) / r.height) * H;
    setView((v) => { const k = Math.min(4, Math.max(0.5, v.k * (e.deltaY < 0 ? 1.12 : 1 / 1.12))); return { k, x: sx - ((sx - v.x) * k) / v.k, y: sy - ((sy - v.y) * k) / v.k }; });
  };
  const reset = () => { setView({ x: 0, y: 0, k: 1 }); for (const n of nodes.current) n.fixed = false; alpha.current = 1; };

  const ns = nodes.current;
  const at = new Map(ns.map((n) => [n.address, n]));
  const focus = sel ?? hover;
  const nbrs = useMemo(() => {
    if (!focus) return null;
    const s = new Set([focus]);
    for (const l of links) { if (l.a === focus) s.add(l.b); if (l.b === focus) s.add(l.a); }
    return s;
  }, [focus, links]);
  const selected = sel ? at.get(sel) : null;
  const ranked = [...ns].filter((n) => n.kind !== 'funder').sort((a, b) => b.share - a.share).slice(0, 12);
  const kinds = (['bundle', 'cluster', 'holder', 'contract'] as Kind[]).filter((k) => ns.some((n) => n.kind === k));

  return (
    <div className={`bm ${full ? 'bm-full' : ''}`}>
      <div className="bm-tools">
        <button type="button" onClick={reset} aria-label="Reset layout" title="Reset layout"><RotateCcw aria-hidden /></button>
        <button type="button" onClick={() => setFull((f) => !f)} aria-label={full ? 'Exit full screen' : 'Full screen'} title={full ? 'Exit full screen' : 'Full screen'}>{full ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}</button>
      </div>

      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" className="bm-svg" role="img" aria-label={`Bubble map of ${ns.length} holders`}
        onPointerDown={(e) => onDown(e)} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onUp} onWheel={onWheel}>
        <defs>
          <pattern id="bm-dots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="rgba(255,255,255,.05)" /></pattern>
          <marker id="bm-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L8 4L0 8z" fill="rgba(255,255,255,.45)" /></marker>
        </defs>
        <rect width={W} height={H} fill="url(#bm-dots)" />
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          {links.map((l, i) => {
            const a = at.get(l.a), b = at.get(l.b); if (!a || !b) return null;
            const d = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = (b.x - a.x) / d, uy = (b.y - a.y) / d;
            const on = !nbrs || (nbrs.has(l.a) && nbrs.has(l.b));
            const red = a.kind === 'funder' || a.kind === 'bundle' || b.kind === 'bundle';
            return <line key={i} x1={a.x + ux * a.r} y1={a.y + uy * a.r} x2={b.x - ux * (b.r + 4)} y2={b.y - uy * (b.r + 4)}
              stroke={red ? '#FF4D5E' : 'rgba(255,255,255,.5)'} strokeOpacity={on ? 0.6 : 0.08} strokeWidth={1.3} markerEnd="url(#bm-arrow)" />;
          })}
          {ns.map((n) => {
            const c = colorOf(n), dim = nbrs && !nbrs.has(n.address), isSel = sel === n.address;
            return (
              <g key={n.address} transform={`translate(${n.x} ${n.y})`} opacity={dim ? 0.2 : 1} className="bm-node"
                onPointerDown={(e) => onDown(e, n)} onPointerEnter={() => setHover(n.address)} onPointerLeave={() => setHover(null)}>
                <circle r={n.r} fill={c} fillOpacity={n.kind === 'holder' || n.kind === 'contract' ? 0.22 : 0.3} stroke={c} strokeWidth={isSel ? 3 : 1.6} />
                {n.kind === 'funder' && <circle r={4} fill={c} />}
                {n.r >= 16 && <text className="bm-pct" textAnchor="middle" dy="4">{pct(n.share)}</text>}
                {(n.r >= 16 || n.kind === 'funder' || isSel || hover === n.address) && (
                  <text className="bm-lab" textAnchor="middle" y={n.r + 13}>{n.kind === 'funder' ? 'funder' : n.label === 'token contract' ? 'token' : short(n.address)}</text>
                )}
              </g>
            );
          })}
        </g>
      </svg>

      <ul className="bm-legend">
        {kinds.map((k) => <li key={k}><i style={{ background: k === 'cluster' ? CLUSTER[0] : COLOR[k as Exclude<Kind, 'cluster'>] }} />{KIND_LABEL[k]}</li>)}
        <li className="bm-hint">Drag bubbles · scroll to zoom · drag the background to pan · click for details</li>
      </ul>

      {bundle !== undefined && (
        <div className={`bm-bundle v-${bundle?.verdict ?? 'na'}`}>
          <div className="bm-bh"><b>Bundler check</b><span>{bundle ? bundle.verdict.toUpperCase() : 'N/A'}</span></div>
          {bundle ? <>
            <p className="bm-big">{bundle.heldShare}%<small> of supply still held by launch bundlers</small></p>
            <ul>
              <li><b>{bundle.bundles.length}</b> same-block bundle{bundle.bundles.length === 1 ? '' : 's'}{bundle.bundles.some((x) => x.sameTx) ? ' (some in one tx)' : ''}</li>
              <li><b>{bundle.clusters.length}</b> wallet{bundle.clusters.length === 1 ? '' : 's'} funding several buyers</li>
              <li><b>{bundle.wallets.length}</b> of {bundle.earlyBuyers} first buyers flagged</li>
            </ul>
            <p className="bm-why">First ~60 s after launch (block {bundle.launchBlock}). Wallets that bought in the same block, or got their HYPE from the same wallet, are likely one buyer split into many.</p>
          </> : <p className="bm-why">Could not find this token&apos;s launch block.</p>}
        </div>
      )}

      <ol className="bm-list">
        {ranked.map((n, i) => (
          <li key={n.address} className={focus === n.address ? 'on' : ''} onMouseEnter={() => setHover(n.address)} onMouseLeave={() => setHover(null)} onClick={() => setSel(n.address)}>
            <span className="rk">{i + 1}</span><i style={{ background: colorOf(n) }} /><span className="ad">{n.label === 'token contract' ? 'token contract' : short(n.address)}</span><b>{pct(n.share)}</b>
          </li>
        ))}
      </ol>

      {selected && (
        <div className="bm-card">
          <button type="button" className="bm-x" onClick={() => setSel(null)} aria-label="Close"><X aria-hidden /></button>
          <p className="bm-ck"><i style={{ background: colorOf(selected) }} />{KIND_LABEL[selected.kind]}</p>
          <p className="bm-ca">{short(selected.address)}</p>
          {selected.kind !== 'funder' && <p><b>{pct(selected.share)}</b> of supply</p>}
          <p className="bm-cm">{links.filter((l) => l.a === selected.address || l.b === selected.address).length} connection(s){selected.label && selected.label !== 'funder' ? ` · ${selected.label}` : ''}</p>
          <a href={`${EXPLORER}/address/${selected.address}`} target="_blank" rel="noreferrer">Open in explorer <ExternalLink aria-hidden /></a>
        </div>
      )}
    </div>
  );
}
