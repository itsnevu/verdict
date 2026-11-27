'use client';
import { useState } from 'react';
import { ExternalLink, Globe } from 'lucide-react';

export type Win = { k: 'm5' | 'h1' | 'h6' | 'h24'; change: number | null; volume: number | null; buys: number | null; sells: number | null };
export type MarketFull = {
  symbol: string | null; name?: string; priceUsd?: number | null; priceNative?: number | null; liquidityUsd?: number | null; marketCap?: number | null; fdv?: number | null;
  quote?: string; quoteAddress?: string | null; pair?: string; dex?: string; version?: string | null; url?: string; image?: string | null; header?: string | null;
  websites?: { url: string; label: string }[]; socials?: { url: string; type: string }[]; windows?: Win[];
};

const LABEL: Record<Win['k'], string> = { m5: '5M', h1: '1H', h6: '6H', h24: '24H' };
const usd = (n?: number | null) => (n === null || n === undefined ? '—' : n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(n >= 1e5 ? 0 : 1)}K` : n >= 1 ? `$${n.toFixed(2)}` : `$${n.toPrecision(4)}`);
const px = (n?: number | null) => (n === null || n === undefined ? '—' : n >= 1 ? n.toFixed(4) : n.toPrecision(4));
const pct = (n: number | null) => (n === null ? '—' : `${n > 0 ? '+' : ''}${n.toFixed(2)}%`);

const X = () => <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor" aria-hidden><path d="M18.9 2H22l-7.6 8.7L23.3 22h-7l-5.5-7.2L4.5 22H1.4l8.1-9.3L1 2h7.2l5 6.6zm-1.2 18h1.7L7.4 3.9H5.6z" /></svg>;

/** DexScreener-style token card: banner, links, prices, depth and per-window flow. */
export default function TokenPanel({ m, sym }: { m: MarketFull | null | undefined; sym: string }) {
  const [w, setW] = useState<Win['k']>('h24');
  if (!m) return <div className="cm-box tp"><p className="db-empty">Loading market…</p></div>;
  const cur = m.windows?.find((x) => x.k === w);
  const total = (cur?.buys ?? 0) + (cur?.sells ?? 0);
  const site = m.websites?.[0];
  const tw = m.socials?.find((s) => s.type === 'twitter');
  return (
    <div className="cm-box tp">
      {m.header
        // eslint-disable-next-line @next/next/no-img-element
        ? <img className="tp-banner" src={m.header} alt="" />
        : <div className="tp-banner tp-banner-empty" aria-hidden />}
      <div className="tp-title">
        <b>{sym}</b><span>/ {m.quote ?? '—'}</span>
        {m.dex && <small>{m.dex}{m.version ? ` ${m.version.toUpperCase()}` : ''}</small>}
      </div>
      {(site || tw || m.url) && (
        <div className="tp-links">
          {site && <a href={site.url} target="_blank" rel="noreferrer"><Globe aria-hidden /> Website</a>}
          {tw && <a href={tw.url} target="_blank" rel="noreferrer"><X /> Twitter</a>}
          {m.url && <a href={m.url} target="_blank" rel="noreferrer" aria-label="Open on DexScreener"><ExternalLink aria-hidden /></a>}
        </div>
      )}
      <div className="tp-grid two">
        <div><small>Price USD</small><b>{m.priceUsd ? `$${px(m.priceUsd)}` : '—'}</b></div>
        <div><small>Price</small><b>{px(m.priceNative)} {m.quote}</b></div>
      </div>
      <div className="tp-grid three">
        <div><small>Liquidity</small><b>{usd(m.liquidityUsd)}</b></div>
        <div><small>FDV</small><b>{usd(m.fdv)}</b></div>
        <div><small>Mkt cap</small><b>{usd(m.marketCap)}</b></div>
      </div>
      {m.windows?.length ? <>
        <div className="tp-wins" role="tablist">
          {m.windows.map((x) => (
            <button key={x.k} type="button" role="tab" aria-selected={w === x.k} className={w === x.k ? 'on' : ''} onClick={() => setW(x.k)}>
              <small>{LABEL[x.k]}</small><b className={x.change === null ? '' : x.change >= 0 ? 'up' : 'down'}>{pct(x.change)}</b>
            </button>
          ))}
        </div>
        <div className="tp-flow">
          <div><small>Txns</small><b>{total.toLocaleString('en-US')}</b></div>
          <div className="tp-bar">
            <span><small>Buys</small><b>{(cur?.buys ?? 0).toLocaleString('en-US')}</b></span>
            <span className="r"><small>Sells</small><b>{(cur?.sells ?? 0).toLocaleString('en-US')}</b></span>
            <i><em style={{ width: `${total ? ((cur?.buys ?? 0) / total) * 100 : 50}%` }} /></i>
          </div>
          <div><small>Volume</small><b>{usd(cur?.volume)}</b></div>
        </div>
      </> : null}
    </div>
  );
}
