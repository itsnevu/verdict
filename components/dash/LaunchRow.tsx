'use client';
import { useEffect, useRef, useState } from 'react';
import { Check, ChefHat, Copy, Crosshair, Crown, Globe, Plus, Send, Users } from 'lucide-react';
import QuickCheck from './QuickCheck';
import { padTokenUrl } from '@/lib/padlinks';
import LinkHover, { previewable } from './LinkHover';

export type Pad = { name: string; short: string; color: string; icon: string | null };
export type Row = {
  token: string; symbol: string; name?: string; image: string | null; pad: Pad | null;
  website: string | null; x: string | null; telegram: string | null;
  bornAt: number | null; mcap?: number | null; liq?: number | null; holders?: number | null; vol?: number | null;
  progress?: number | null; stage?: 'new' | 'stretch' | 'migrated' | null;
  taxPct?: number | null;
  creator?: string | null;
  /** false: no bonding curve, progress is the way to a $40k market cap */
  curve?: boolean;
  /** "Good to know" facts from the launchpad's own data */
  know?: { key: string; label: string; tip: string; warn?: boolean }[];
  /** trading fees paid out so far (USD) and who got them, plus every fee the coin collected, from the launchpad's own data */
  fees?: { usd: number; to: 'creator' | 'holders' | 'buyback' | 'split' | 'wallet'; totalUsd?: number | null } | null;
};

/** money on the fee chip: cents under $10 (a young coin's dev take is often a dollar or two), compact above */
const money = (n: number) => (n < 10 ? `$${n.toFixed(2)}` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`);
/** who got the fees, short (after "Fees $X ·") */
const FEE_WHO: Record<NonNullable<Row['fees']>['to'], string> = { creator: 'dev', wallet: 'fee wallet', holders: 'holders', buyback: 'buybacks', split: 'split' };
function feeChip(f: NonNullable<Row['fees']>, pad: string): { text: string; tip: string } {
  const who = FEE_WHO[f.to];
  if (f.totalUsd && f.totalUsd > 0) {
    const pct = Math.round((f.usd / f.totalUsd) * 100);
    return {
      text: `Fees ${money(f.totalUsd)} · ${who} ${money(f.usd)}`,
      tip: `${pad} has collected ${money(f.totalUsd)} in trading fees on this coin so far. ${pct}% of it (${money(f.usd)}) went to ${f.to === 'creator' ? 'the creator (claimed and not yet claimed)' : f.to === 'holders' ? 'the holders' : f.to === 'buyback' ? 'buying the coin back' : 'the launcher’s fee wallet'}; the rest is the launchpad’s cut and its programs.`,
    };
  }
  return { text: `${FEE_LABEL[f.to][0]} ${money(f.usd)}`, tip: `${FEE_LABEL[f.to][1]} From ${pad}'s own data.` };
}

/** The fee chip's words: what the dev took when the fees go to the creator, otherwise who got them instead. */
const FEE_LABEL: Record<NonNullable<Row['fees']>['to'], [string, string]> = {
  creator: ['Dev earned', 'Trading fees paid to the creator so far (claimed and not yet claimed).'],
  wallet: ['Fee wallet', 'Trading fees paid so far to the wallet the launcher chose. It may or may not be the dev.'],
  holders: ['Holders got', 'Trading fees paid to the coin’s holders so far. The dev takes none of this.'],
  buyback: ['Buybacks', 'Trading fees spent buying the coin back so far. The dev takes none of this.'],
  split: ['Fees paid', 'Trading fees paid out so far through a split between several wallets.'],
};
export type Facts = { holders: number; top10: number | null; dev: number | null; snipers: number | null; snipersCount: number; paid: boolean };
const p = (v: number | null) => (v == null ? '—' : v >= 10 ? `${Math.round(v)}%` : `${v.toFixed(v >= 1 ? 1 : 2)}%`);

const X = () => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M18.9 2H22l-7.6 8.7L23.3 22h-7l-5.5-7.2L4.5 22H1.4l8.1-9.3L1 2h7.2l5 6.6zm-1.2 18h1.7L7.4 3.9H5.6z" /></svg>;

const age = (t: number | null) => {
  if (!t) return '—';
  const s = Math.max(0, (Date.now() - t) / 1000);
  return s < 60 ? `${Math.round(s)}s` : s < 3600 ? `${Math.round(s / 60)}m` : s < 86400 ? `${Math.round(s / 3600)}h` : `${Math.round(s / 86400)}d`;
};
const usd = (n?: number | null) => (n == null ? '—' : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`);
/** 24 h buys / sells / volume for rows near the screen: collected for 80 ms, then one call for up to 30 tokens. */
type Stat = { buys: number; sells: number; volume: number | null; change24h: number | null; liquidity: number | null };
const statWait = new Map<string, ((s: Stat | null) => void)[]>();
let statTimer: ReturnType<typeof setTimeout> | null = null;
async function flushStats() {
  statTimer = null;
  const batch = [...statWait.entries()].slice(0, 30);
  for (const [k] of batch) statWait.delete(k);
  if (statWait.size) statTimer = setTimeout(flushStats, 0); // more than 30 waiting: next call right after
  let data: Record<string, Stat | null> = {};
  try { data = ((await (await fetch(`/api/quarn/rowstats?tokens=${batch.map(([k]) => k).join(',')}`)).json()) as { data?: Record<string, Stat | null> }).data ?? {}; } catch { /* rows keep their dashes */ }
  for (const [k, fns] of batch) for (const fn of fns) fn(data[k] ?? null);
}
function rowStat(token: string): Promise<Stat | null> {
  return new Promise((resolve) => {
    const a = token.toLowerCase();
    statWait.set(a, [...(statWait.get(a) ?? []), resolve]);
    statTimer ??= setTimeout(flushStats, 80);
  });
}
const num = (n: number) => (n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}K` : String(n));

const grad = (a: string) => { let h = 0; for (const c of a) h = (h * 31 + c.charCodeAt(0)) >>> 0; const x = h % 360; return `linear-gradient(135deg, hsl(${x} 70% 55%), hsl(${(x + 60) % 360} 75% 40%))`; };

/** One launch, BasedBot-style but quiet: logo with a launchpad badge, socials, age, cap and holders. */
export default function LaunchRow({ r, onPick, onFacts, noFacts }: { r: Row; onPick: () => void; onFacts?: (f: Facts) => void; noFacts?: boolean }) {
  // logo: the launchpad's image, retried once, then DexScreener / GeckoTerminal via the market route; letters only last
  const [src, setSrc] = useState<string | null>(r.image);
  const [tries, setTries] = useState(0);
  const broken = !src;
  useEffect(() => { setSrc(r.image); setTries(0); }, [r.image]);
  const onImgError = () => {
    const t = tries + 1;
    setTries(t);
    if (t === 1 && r.image) { setSrc(null); setTimeout(() => setSrc(`${r.image}${r.image!.includes('?') ? '&' : '?'}retry=1`), 3000); return; }
    if (t === 2) {
      setSrc(null);
      fetch(`/api/quarn/market/${r.token}`).then((x) => x.json()).then((j: { data?: { image?: string | null } | null }) => { if (j.data?.image) setSrc(j.data.image); }).catch(() => {});
      return;
    }
    // every source failed for now (IPFS gateways come and go): try the chain again after the server's 2-minute miss cache
    setSrc(null);
    if (r.image) setTimeout(() => { setTries(0); setSrc(`${r.image}${r.image!.includes('?') ? '&' : '?'}retry=${Date.now()}`); }, 150_000);
  };
  // BasedBot-style facts, loaded per row from the chain (cached server-side), only once the row is near the screen:
  // a feed of 60+ rows asking at once queued behind each other and the public RPC
  const [facts, setFacts] = useState<Facts | null>(null);
  const rowRef = useRef<HTMLLIElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (noFacts || near) return;
    const el = rowRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setNear(true); io.disconnect(); } }, { rootMargin: '200px' });
    io.observe(el);
    return () => io.disconnect();
  }, [noFacts, near]);
  useEffect(() => {
    if (noFacts || !near) return;
    let live = true;
    const qs = new URLSearchParams({ ...(r.bornAt ? { born: String(r.bornAt) } : {}), ...(r.creator ? { creator: r.creator } : {}) });
    const get = (n: number): void => {
      fetch(`/api/quarn/tokeninfo/${r.token}?${qs}`).then((x) => x.json())
        .then((j: { data?: Facts }) => { if (!live) return; if (j.data) { setFacts(j.data); onFacts?.(j.data); } else if (n < 3) setTimeout(() => get(n + 1), 4000 * (n + 1)); })
        .catch(() => { if (live && n < 3) setTimeout(() => get(n + 1), 4000 * (n + 1)); });
    };
    get(0);
    return () => { live = false; };
  }, [r.token, r.bornAt, r.creator, near]);
  const [stat, setStat] = useState<Stat | null>(null);
  useEffect(() => {
    if (noFacts || !near) return;
    let live = true;
    const get = () => rowStat(r.token).then((s) => { if (live && s) setStat(s); });
    void get();
    const id = setInterval(() => { if (document.visibilityState !== 'hidden') void get(); }, 45_000);
    return () => { live = false; clearInterval(id); };
  }, [r.token, near, noFacts]);
  const stop = (e: React.MouseEvent) => e.stopPropagation();
  const [copied, setCopied] = useState(false);
  const copyCa = (e: React.MouseEvent) => {
    e.stopPropagation();
    const done = () => { setCopied(true); setTimeout(() => setCopied(false), 1200); };
    navigator.clipboard?.writeText(r.token).then(done, () => {
      // older browsers / blocked clipboard: fall back to a hidden textarea
      const t = document.createElement('textarea'); t.value = r.token; document.body.appendChild(t); t.select();
      try { document.execCommand('copy'); done(); } catch { /* nothing else to try */ } finally { t.remove(); }
    });
  };
  return (
    <li ref={rowRef} className="lr" onClick={onPick} onKeyDown={(e) => { if (e.key === 'Enter') onPick(); }} tabIndex={0} role="button" aria-label={`Open ${r.symbol}`}>
      <span className="lr-av" style={!broken ? undefined : { background: grad(r.token) }}>
        {!broken ? <img src={src!} alt="" onError={onImgError} /> : r.symbol.slice(0, 2)}
        {r.pad && (() => {
          // the launchpad badge opens this token's page on that launchpad
          const href = padTokenUrl(r.pad.name, r.token);
          const inner = r.pad.icon ? <img src={r.pad.icon} alt="" /> : r.pad.short;
          const style = { background: r.pad.icon ? '#0E0F14' : r.pad.color };
          return href
            ? <a className="lr-pad lr-pad-link" href={href} target="_blank" rel="noreferrer" style={style} title={`Open ${r.symbol} on ${r.pad.name}`} aria-label={`Open ${r.symbol} on ${r.pad.name}`} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>{inner}</a>
            : <span className="lr-pad" title={`Launched on ${r.pad.name}`} style={style}>{inner}</span>;
        })()}
      </span>
      <span className="lr-main">
        <span className="lr-top">
          <b>{r.symbol}</b>
          {r.name && r.name.toLowerCase() !== r.symbol.toLowerCase() && <em>{r.name}</em>}
        </span>
        <span className="lr-meta">
          {/* fresh launches stand out; past 5 hours the age goes grey */}
          <span className={`lr-age ${r.bornAt && Date.now() - r.bornAt > 5 * 3_600_000 ? 'old' : ''}`} title="Token age">{age(r.bornAt)}</span>
          <button type="button" className={`lr-ca ${copied ? 'ok' : ''}`} onClick={copyCa} onKeyDown={(e) => e.stopPropagation()} aria-label={copied ? 'Contract address copied' : `Copy contract address ${r.token}`} title={copied ? 'Copied' : `Copy CA · ${r.token.slice(0, 6)}…${r.token.slice(-4)}`}>
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}<span>{copied ? 'Copied' : 'CA'}</span>
          </button>
          {/* hovering X (profile or post) or a GitHub website shows a preview card; clicking still opens the link */}
          {r.website && (previewable(r.website)
            ? <LinkHover href={r.website} label="Website"><Globe aria-hidden /></LinkHover>
            : <a href={r.website} target="_blank" rel="noreferrer" onClick={stop} aria-label="Website" title={r.website}><Globe aria-hidden /></a>)}
          {r.x && (previewable(r.x)
            ? <LinkHover href={r.x} label="X"><X /></LinkHover>
            : <a href={r.x} target="_blank" rel="noreferrer" onClick={stop} aria-label="X" title={r.x}><X /></a>)}
          {r.telegram && <a href={r.telegram} target="_blank" rel="noreferrer" onClick={stop} aria-label="Telegram" title={r.telegram}><Send aria-hidden /></a>}
          {r.taxPct != null && <span className={`lr-tax ${r.taxPct >= 5 ? 'hi' : ''}`} title="Fee on every buy and sell, set by the creator">Tax {r.taxPct}%</span>}
          {r.fees && (() => { const c = feeChip(r.fees, r.pad?.name ?? 'The launchpad'); return <span className={`lr-fee ${r.fees.to === 'creator' || r.fees.to === 'wallet' ? 'dev' : ''}`} title={c.tip}>{c.text}</span>; })()}
          {r.pad && <span className="lr-padname">{r.pad.name}</span>}
        </span>
        {!!r.know?.length && (
          <span className="lr-know" aria-label="Good to know">
            {r.know.map((k) => <span key={k.key} className={`lr-k ${k.key} ${k.warn ? 'warn' : ''}`} title={k.tip}>{k.warn && <i aria-hidden />}{k.label}</span>)}
          </span>
        )}
      </span>
      <span className="lr-side">
        <span className="lr-num">
          <span className="lr-v" title="Volume, last 24 h"><small>V</small> {usd(stat?.volume ?? r.vol ?? null)}</span>
          {r.mcap != null ? <span title="Market cap"><small>MC</small> {usd(r.mcap)}</span> : <span title="Liquidity"><small>Liq</small> {usd(r.liq)}</span>}
        </span>
        {stat && stat.buys + stat.sells > 0 && (
          <span className="lr-tx" title={`${stat.buys} buys · ${stat.sells} sells in 24 h`}>
            <small>TX</small> {num(stat.buys + stat.sells)}
            <i className="lr-bs" aria-hidden><b style={{ width: `${(stat.buys / (stat.buys + stat.sells)) * 100}%` }} /></i>
          </span>
        )}
        {r.stage === 'migrated' ? <span className="lr-mig">Migrated</span>
          : r.progress != null ? <span className={`lr-prog ${r.stage ?? ''}`} title={r.curve === false ? `${r.progress.toFixed(0)}% of the way to a $40K market cap (counts as migrated)` : `${r.progress.toFixed(0)}% of the bonding curve filled`}><i style={{ width: `${Math.min(100, r.progress)}%` }} /><span>{r.progress.toFixed(0)}%</span></span>
          : <Plus className="lr-plus" aria-hidden />}
      </span>
      {!noFacts && <span className="lr-facts">
          {facts ? <>
            <span title="Holders"><Users aria-hidden />{num(facts.holders || r.holders || 0)}</span>
            <span className={facts.top10 != null && facts.top10 >= 30 ? 'warn' : ''} title="Top 10 holders' share (pools and contracts excluded)"><Crown aria-hidden />{p(facts.top10)}</span>
            <span className={facts.dev != null && facts.dev >= 5 ? 'warn' : ''} title="Creator still holds"><ChefHat aria-hidden />{p(facts.dev)}</span>
            <span className={facts.snipers != null && facts.snipers >= 5 ? 'warn' : ''} title={`${facts.snipersCount} first-block buyers still hold`}><Crosshair aria-hidden />{p(facts.snipers)}</span>
            <span className={facts.paid ? 'ok' : 'off'} title={facts.paid ? 'Paid DexScreener profile' : 'No paid DexScreener profile'}><img className="lr-ds" src="/api/quarn/img?u=https%3A%2F%2Fdexscreener.com%2Ffavicon.png" alt="" width={12} height={12} />{facts.paid ? 'Paid' : 'Unpaid'}</span>
          </> : <span className="lr-fload" aria-label="Loading token facts" />}
          <QuickCheck token={r.token} compact />
        </span>}
    </li>
  );
}
