'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { Bot, Check, ChevronDown, Gauge, Plus, ScanSearch, ShieldAlert, Stamp } from 'lucide-react';
import CandleChart from './CandleChart';
import { Mark } from '../Logo';
import Badge, { labelTone, type BadgeTone } from '../ui/Badge';
import BrandLogo from '../BrandLogos';
import ChainLogo, { CHAINS } from '../ChainLogos';
import { brand, consoleMock as m } from '@/lib/site-data';

export type View = 'rating' | 'wallet' | 'gate';

function useTick(ms: number) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = setInterval(() => { if (!document.hidden) setN((x) => x + 1); }, ms);
    return () => clearInterval(id);
  }, [ms]);
  return n;
}

const TF = ['1H', '24H', '7D', '30D'];

/** Real token logo when we have one; the synthetic demo token gets a generic robot icon. */
export function TokenAvatar({ logo, size = 22 }: { logo: string | null; size?: number }) {
  return logo
    ? <Image src={logo} alt="" width={size} height={size} className="cm-av cm-av-img" style={{ width: size, height: size }} />
    : <span className="cm-av" style={{ width: size, height: size }}><Bot size={Math.round(size * 0.55)} aria-hidden /></span>;
}

/** What the demo cursor clicks, in order, while nobody is using the console. */
const SCRIPT = ['tok-1', 'tf-2', 'tab-watched', 'gate-y', 'tool-act', 'revoke-0', 'tool-judge', 'tok-0', 'tf-1', 'toggle-auto', 'tab-agent', 'toggle-ask', 'new-scan'];

/** Example Quarn console. Clickable (example data only); a demo cursor drives it while the visitor is idle. */
export default function ConsoleMock({ view: viewProp, onView }: { view: View; onView?: (v: View) => void }) {
  const t = useTick(2200);
  const [view, setViewLocal] = useState<View>(viewProp);
  useEffect(() => setViewLocal(viewProp), [viewProp]);
  const setView = (v: View) => { setViewLocal(v); onView?.(v); };

  const [sel, setSel] = useState(0);
  const [tf, setTf] = useState(1);
  const [tab, setTab] = useState<'agent' | 'watched' | 'wallets'>('agent');
  const [rtab, setRtab] = useState<'approvals' | 'holdings'>('approvals');
  const [mode, setMode] = useState<'ask' | 'auto'>('ask');
  const [gate, setGate] = useState<'wait' | 'yes' | 'no'>('wait');
  const [revoked, setRevoked] = useState<Set<number>>(new Set());
  const [scanning, setScanning] = useState(false);
  const [chainOpen, setChainOpen] = useState(false);

  // watchlist: scrolls itself slowly, the visitor can scroll it by hand (wheel, drag, touch); hover pauses it
  const list = useRef<HTMLDivElement>(null);
  const held = useRef(false);
  useEffect(() => {
    const el = list.current;
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0, acc = 0;
    const loop = () => {
      if (!held.current && !document.hidden) {
        acc += 0.35;
        if (acc >= 1) { el.scrollTop += Math.floor(acc); acc %= 1; }
        const half = el.scrollHeight / 2;
        if (el.scrollTop >= half) el.scrollTop -= half;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const tok = m.tokens[sel % m.tokens.length]!;
  const feed = m.feed.map((_, i) => m.feed[(i - (t % m.feed.length) + m.feed.length) % m.feed.length]!);
  const block = brand.startBlock + t;

  // gate and revoke states reset after a moment, so the demo can loop
  useEffect(() => { if (gate === 'wait') return; const id = setTimeout(() => setGate('wait'), 3200); return () => clearTimeout(id); }, [gate]);
  useEffect(() => { if (!revoked.size) return; const id = setTimeout(() => setRevoked(new Set()), 5000); return () => clearTimeout(id); }, [revoked]);

  const newScan = () => { setScanning(true); setTimeout(() => { setScanning(false); setSel((s) => (s + 1) % m.tokens.length); }, 900); };

  // ── demo cursor ──
  const root = useRef<HTMLDivElement>(null);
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
      // next target that is on screen at this width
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
    }, 2300);
    return () => { clearInterval(id); io.disconnect(); };
  }, []);

  // clicks from the demo cursor must not count as the visitor
  const user = (fn: () => void) => (e: React.MouseEvent) => { if (e.isTrusted) touch(); fn(); };

  return (
    <div className="cm cm-live" ref={root} onPointerEnter={touch} onPointerMove={touch} onKeyDown={touch} role="group" aria-label="Interactive example of the Quarn console, with example data">
      <aside className="cm-side">
        <div className="cm-logo"><Mark size={18} /> Quarn</div>
        <div className="cm-search"><span>Search tokens</span><span className="kbd">⌘K</span></div>
        <p className="cm-h">Watched</p>
        <div className="cm-tokens cm-tokscroll" ref={list} tabIndex={0} aria-label="Watched tokens"
          onPointerEnter={() => { held.current = true; }} onPointerLeave={() => { held.current = false; }}
          onFocus={() => { held.current = true; }} onBlur={() => { held.current = false; }}>
          <div className="cm-tokloop">
            {[...m.tokens, ...m.tokens].map((k, i) => (
              <button type="button" key={`${k.sym}-${i}`} data-demo={i < m.tokens.length && i < 3 ? `tok-${i}` : undefined}
                className={`cm-tok ${i % m.tokens.length === sel % m.tokens.length ? 'on' : ''}`} onClick={user(() => { setSel(i % m.tokens.length); setView('rating'); })}>
                <TokenAvatar logo={k.logo} />
                <span><b>{k.sym}</b><small className="cm-tok-sub">{k.logo && <BrandLogo name="elysium" size={10} />}score {k.score}</small></span>
                <Badge size="sm" tone={k.tone as BadgeTone}>{k.label}</Badge>
              </button>
            ))}
          </div>
        </div>
        <p className="cm-h">Tools</p>
        <div className="cm-navl">
          <button type="button" data-demo="tool-judge" className={view === 'rating' ? 'on' : ''} onClick={user(() => setView('rating'))}><Gauge aria-hidden /> Judge</button>
          <button type="button" data-demo="tool-inspect" className={view === 'wallet' ? 'on' : ''} onClick={user(() => setView('wallet'))}><ScanSearch aria-hidden /> Inspect</button>
          <button type="button" data-demo="tool-act" className={view === 'gate' ? 'on' : ''} onClick={user(() => setView('gate'))}><ShieldAlert aria-hidden /> Act</button>
          <button type="button" onClick={user(() => setView('rating'))}><Stamp aria-hidden /> Prove</button>
        </div>
        <div className="cm-budget">
          <span className="cm-h">Daily budget</span>
          <b>412 <small style={{ fontSize: 11, color: 'var(--text-muted)' }}>/ 500 units</small></b>
          <div className="cm-meter"><i /></div>
        </div>
        <button type="button" className="cm-new" data-demo="new-scan" onClick={user(newScan)}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Plus size={14} aria-hidden /> {scanning ? 'Scanning…' : 'New scan'}</span>
        </button>
      </aside>

      <section className="cm-main">
        <header className="cm-head">
          <div className="cm-id">
            <TokenAvatar logo={tok.logo} size={30} />
            <span><b>{tok.sym}</b> <Badge size="sm" tone={tok.tone as BadgeTone}>{tok.label}</Badge><small style={{ display: 'flex', alignItems: 'center', gap: 4 }}>{tok.logo ? <><BrandLogo name="elysium" size={11} /> {brand.chain}</> : 'demo token'}</small></span>
          </div>
          <div className="cm-stats">
            <div className="cm-stat"><small>Score</small><b>{scanning ? '…' : tok.score}</b></div>
            {m.stats.slice(1).map((s) => <div key={s.k} className="cm-stat"><small>{s.k}</small><b>{sel === 0 ? s.v : '—'}</b></div>)}
          </div>
          <div className="cm-chainwrap">
            <button type="button" className="cm-chainpick" aria-haspopup="menu" aria-expanded={chainOpen} onClick={user(() => setChainOpen((o) => !o))}>
              <BrandLogo name="elysium" size={12} /> {brand.chain}<ChevronDown aria-hidden />
            </button>
            {chainOpen && (
              <div className="cm-chainmenu" role="menu">
                <button type="button" role="menuitem" className="on" onClick={user(() => setChainOpen(false))}><BrandLogo name="elysium" size={13} /> {brand.chain}<Check aria-hidden /></button>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <button type="button" role="menuitem" disabled><img src="/chains/hype.png" alt="" width={13} height={13} className="chain-img" /> Hyperliquid<span className="auth-soon">Soon</span></button>
                {CHAINS.map((c) => <button key={c} type="button" role="menuitem" disabled><ChainLogo name={c} size={13} /> {({ robinhood: 'Robinhood', solana: 'Solana', ethereum: 'Ethereum', bnb: 'BNB Chain', base: 'Base' })[c]}<span className="auth-soon">Soon</span></button>)}
              </div>
            )}
          </div>
          <div className="cm-tf">{TF.map((x, i) => <button type="button" key={x} data-demo={`tf-${i}`} className={i === tf ? 'on' : ''} aria-pressed={i === tf} onClick={user(() => setTf(i))}>{x}</button>)}</div>
          <button type="button" className="cm-btn" onClick={user(() => setView('gate'))}>Attest</button>
        </header>

        <div className="cm-chart">
          <div style={{ position: 'absolute', inset: 0, display: view === 'rating' ? 'block' : 'none' }}><CandleChart /></div>
          {view === 'wallet' && (
            <div className="cm-pane" style={{ padding: 16 }}>
              <div className="cm-tabs"><span className="on">Approvals</span><span>Holdings</span><span>Funding</span></div>
              <div className="cm-table">
                <div className="cm-row cm-ap th"><span>Spender</span><span>Token</span><span>Amount</span><span className="r">Risk</span></div>
                {m.approvals.map((a) => (
                  <div key={a.spender} className="cm-row cm-ap"><span className="t">{a.spender}</span><span>{a.token}</span><span>{a.amount}</span><span className="r"><Badge size="sm" tone={a.tone as BadgeTone}>{a.risk}</Badge></span></div>
                ))}
              </div>
              <p style={{ marginTop: 14, color: 'var(--text-soft)' }}>quarn_prepare_revoke · 3 approvals → 1 batch transaction, sent to your wallet</p>
            </div>
          )}
          {view === 'gate' && (
            <div className="cm-pane" style={{ padding: 16, display: 'grid', gap: 10, alignContent: 'start' }}>
              <div className="cm-tabs"><span className="on">Waiting for you</span><span>Approved</span><span>Declined</span></div>
              {[`prepare_swap 10 HYPE → ${tok.sym}`, 'prepare_revoke ×3', `attest_token ${tok.sym}`].map((x, i) => (
                <div key={x} className="cm-box" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span className="t" style={{ fontFamily: 'var(--mono)', color: 'var(--text-primary)' }}>{x}</span>
                  <span style={{ marginLeft: 'auto', color: 'var(--text-muted)' }}>{['simulated ok', 'one batch', '~68k gas'][i]}</span>
                  <span className="kbd">Y</span><span className="kbd">N</span>
                </div>
              ))}
            </div>
          )}
          {view === 'rating' && (
            <div className="cm-ticker"><span className="on">%</span><span>log</span><span>auto</span><b>{TF[tf]} · {new Date(Date.UTC(2026, 10, 27, 9, 15, 31 + t * 2)).toISOString().slice(11, 19)} UTC</b></div>
          )}
        </div>

        <div className="cm-bottom">
          <div className="cm-pane">
            <div className="cm-tabs">
              <button type="button" data-demo="tab-agent" className={tab === 'agent' ? 'on' : ''} onClick={user(() => setTab('agent'))}>Agent</button>
              <button type="button" data-demo="tab-watched" className={tab === 'watched' ? 'on' : ''} onClick={user(() => setTab('watched'))}>Watched</button>
              <button type="button" className={tab === 'wallets' ? 'on' : ''} onClick={user(() => setTab('wallets'))}>My wallets</button>
            </div>
            <div className="cm-table">
              {tab === 'agent' && <>
                <div className="cm-row th"><span>Tool</span><span>Result</span><span>Units</span><span className="r">Age</span></div>
                {feed.slice(0, 6).map((f, i) => (
                  <div key={`${f.tool}-${t}-${i}`} className={`cm-row ${i === 0 && t > 0 ? 'enter' : ''}`}><span className="t">{f.tool}</span><span>{f.res}</span><span>{f.units}</span><span className="r">{f.age}</span></div>
                ))}
              </>}
              {tab === 'watched' && <>
                <div className="cm-row th"><span>Token</span><span>Label</span><span>Score</span><span className="r">Watch</span></div>
                {m.tokens.slice(0, 6).map((k) => (
                  <div key={k.sym} className="cm-row"><span className="t">{k.sym}</span><span><Badge size="sm" tone={labelTone(k.label)}>{k.label}</Badge></span><span>{k.score}</span><span className="r">24h</span></div>
                ))}
              </>}
              {tab === 'wallets' && <>
                <div className="cm-row th"><span>Wallet</span><span>Score</span><span>Approvals</span><span className="r">Risk</span></div>
                <div className="cm-row"><span className="t">0x9a3e…41c2</span><span>78</span><span>4 live</span><span className="r">3 high</span></div>
                <div className="cm-row"><span className="t">0x1f07…b9d0</span><span>91</span><span>1 live</span><span className="r">none</span></div>
              </>}
            </div>
          </div>
          <div className="cm-pane">
            <div className="cm-tabs">
              <button type="button" className={rtab === 'approvals' ? 'on' : ''} onClick={user(() => setRtab('approvals'))}>Approvals</button>
              <button type="button" className={rtab === 'holdings' ? 'on' : ''} onClick={user(() => setRtab('holdings'))}>Holdings</button>
            </div>
            <div className="cm-table">
              {rtab === 'approvals' ? <>
                <div className="cm-row cm-ap th"><span>Spender</span><span>Token</span><span>Amount</span><span className="r">Revoke</span></div>
                {m.approvals.map((a, i) => (
                  <div key={a.spender} className={`cm-row cm-ap ${revoked.has(i) ? 'cm-done' : ''}`}><span className="t">{a.spender}</span><span>{a.token}</span><span>{revoked.has(i) ? '0' : a.amount}</span>
                    <span className="cm-pct">{revoked.has(i) ? <span>queued</span> : <>
                      <button type="button" data-demo={`revoke-${i}`} onClick={user(() => setRevoked((s) => new Set(s).add(i)))}>this</button>
                      <button type="button" onClick={user(() => setRevoked(new Set(m.approvals.map((_, j) => j))))}>all</button></>}
                    </span>
                  </div>
                ))}
              </> : <>
                <div className="cm-row cm-ap th"><span>Token</span><span>Amount</span><span>Score</span><span className="r">Label</span></div>
                {m.tokens.slice(0, 4).map((k, i) => (
                  <div key={k.sym} className="cm-row cm-ap"><span className="t">{k.sym}</span><span>{[1240, 88, 3.2, 410][i]}</span><span>{k.score}</span><span className="r">{k.label}</span></div>
                ))}
              </>}
            </div>
          </div>
        </div>
      </section>

      <aside className="cm-right">
        <div className="cm-toggle">
          <button type="button" data-demo="toggle-ask" className={mode === 'ask' ? 'on' : ''} onClick={user(() => setMode('ask'))}>Ask</button>
          <button type="button" data-demo="toggle-auto" className={mode === 'auto' ? 'on' : ''} onClick={user(() => setMode('auto'))}>Auto</button>
        </div>
        <div className="cm-box">
          <div className="cm-box-h"><span>QUARN.md</span><Badge size="sm" tone="healthy">4 / 4</Badge></div>
          <ul className="cm-rules">{m.rules.map((r) => <li key={r}><Check aria-hidden /> {r}</li>)}</ul>
        </div>
        <div className="cm-box">
          <div className="cm-box-h"><span>Signals</span><span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>9 read</span></div>
          {m.signals.map((s, i) => (
            <div key={s.k} className="cm-sig"><span>{s.k}</span><i><b style={{ transform: `scaleX(${Math.min(1, Math.max(0.08, s.v + ((t + i + sel) % 3 - 1) * 0.04))})` }} /></i></div>
          ))}
        </div>
        <div className="cm-box cm-gate">
          <div className="cm-box-h"><span>Waiting for you</span><Badge size="sm" tone="accent">{mode === 'auto' ? 'Auto' : 'Gate'}</Badge></div>
          {gate === 'wait' ? <>
            <p><b>prepare_swap</b> 10 HYPE → {tok.sym}. Simulated ok. Sign in your wallet?</p>
            <div className="cm-yn">
              <button type="button" data-demo="gate-y" className="hot" onClick={user(() => setGate('yes'))}>Y · approve</button>
              <button type="button" onClick={user(() => setGate('no'))}>N · decline</button>
            </div>
          </> : <p className="cm-gate-done">{gate === 'yes' ? <><Check aria-hidden /> Sent to your wallet to sign</> : 'Declined. Nothing was sent.'}</p>}
        </div>
        <div className="cm-box">
          <div className="cm-box-h"><span>Watch {tok.sym}</span><Badge size="sm" tone="healthy">Running</Badge></div>
          <p style={{ color: 'var(--text-soft)' }}>Alerts when the score drops &gt; 20 in 1h or liquidity falls &gt; 40%.</p>
        </div>
        {['Stop-loss', 'Kill switch', 'Attest'].map((x) => <div key={x} className="cm-col"><span>{x}</span><ChevronDown aria-hidden /></div>)}
      </aside>

      <footer className="cm-bar">
        <span className="live"><i /> demo session</span>
        <span>block #{block.toLocaleString('en-US')}</span>
        <span>chain {brand.chainId}</span>
        <span className="r"><span>Documentation</span><span>Settings</span></span>
      </footer>

      {cur && (
        <span className="cm-cursor" aria-hidden style={{ transform: `translate(${cur.x}px, ${cur.y}px)` }}>
          <svg viewBox="0 0 24 26" width="22" height="24">
            <defs><linearGradient id="cmc-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#C9B8FF" /><stop offset="1" stopColor="#7C5CFF" /></linearGradient></defs>
            <path d="M3.2 2.4c-.5-.4-1.2 0-1.1.6l2.6 19.6c.1.7 1 .9 1.4.3l4.3-6 7.4-.5c.7 0 1-.9.4-1.3z" fill="url(#cmc-g)" stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
          </svg>
          <span className="cm-cursor-tag">Quarn agent</span>
          {cur.click > 0 && <i key={cur.click} className="cm-ripple" />}
        </span>
      )}
    </div>
  );
}
