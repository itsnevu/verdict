'use client';
import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { q } from './api';
import { EXPLORER } from '@/lib/wallet';
import type { Leaders as L, Leader, Win } from '@/lib/leaders';

const WINS: Win[] = ['1h', '6h', '24h', '7d'];
type Sort = 'volume' | 'pnl' | 'trades';
const money = (n: number) => { const a = Math.abs(n); const s = a >= 1e6 ? `${(a / 1e6).toFixed(2)}M` : a >= 1e3 ? `${(a / 1e3).toFixed(1)}K` : a >= 1 ? a.toFixed(0) : a.toFixed(2); return `${n < 0 ? '-' : ''}$${s}`; };
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const ago = (ts: number) => { const s = Date.now() / 1000 - ts; return s < 60 ? 'now' : s < 3600 ? `${Math.round(s / 60)}m` : s < 86400 ? `${Math.round(s / 3600)}h` : `${Math.round(s / 86400)}d`; };

/** Scrollable top-traders board for the wallet pane: who is moving the most money on Elysium right now. */
export default function Leaders({ me }: { me?: string | null }) {
  const [win, setWin] = useState<Win>('24h');
  const [sort, setSort] = useState<Sort>('volume');
  const [d, setD] = useState<L | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await q<L>(`/leaders?window=${win}`);
    if (r.data) { setD(r.data); setErr(null); } else setErr(r.error?.message ?? 'Could not load the leaderboard');
  }, [win]);
  useEffect(() => { setD(null); void load(); const id = setInterval(() => { if (document.visibilityState !== 'hidden') void load(); }, 30_000); return () => clearInterval(id); }, [load]);

  const rows = [...(d?.rows ?? [])].sort((a: Leader, b: Leader) => (sort === 'pnl' ? b.pnlUsd - a.pnlUsd : sort === 'trades' ? b.trades - a.trades : b.volumeUsd - a.volumeUsd));
  const pending = d && d.swaps > d.withTrader ? Math.round(((d.swaps - d.withTrader) / d.swaps) * 100) : 0;
  const copy = (w: string) => { navigator.clipboard?.writeText(w); setCopied(w); setTimeout(() => setCopied(null), 1200); };

  return (
    <div className="ld">
      <div className="ld-bar">
        <div className="ld-seg" role="tablist" aria-label="Time window">
          {WINS.map((w) => <button key={w} type="button" role="tab" aria-selected={win === w} className={win === w ? 'on' : ''} onClick={() => setWin(w)}>{w}</button>)}
        </div>
        <div className="ld-seg" role="tablist" aria-label="Sort by">
          {(['volume', 'pnl', 'trades'] as Sort[]).map((s) => <button key={s} type="button" role="tab" aria-selected={sort === s} className={sort === s ? 'on' : ''} onClick={() => setSort(s)}>{s === 'pnl' ? 'PnL' : s[0]!.toUpperCase() + s.slice(1)}</button>)}
        </div>
      </div>
      {err && <p className="db-empty err">{err}</p>}
      {!d && !err && <p className="db-empty">Loading traders…</p>}
      {d && (
        <>
          <div className="ld-row ld-head" aria-hidden><span>#</span><span>Wallet</span><span>Volume</span><span>PnL</span><span>Trades</span></div>
          <ol className="ld-list">
            {rows.length ? rows.map((r, i) => (
              <li key={r.wallet} className={`ld-row ${me && me.toLowerCase() === r.wallet ? 'me' : ''}`}>
                <span className="ld-rk">{i + 1}</span>
                <span className="ld-w">
                  <button type="button" onClick={() => copy(r.wallet)} title={`Copy ${r.wallet}`} aria-label={`Copy wallet ${r.wallet}`}>{short(r.wallet)} {copied === r.wallet ? <Check aria-hidden /> : <Copy aria-hidden />}</button>
                  <a href={`${EXPLORER}/address/${r.wallet}`} target="_blank" rel="noreferrer" aria-label="Open in explorer"><ExternalLink aria-hidden /></a>
                  <small>{r.tokens} token{r.tokens === 1 ? '' : 's'} · {ago(r.lastTs)}{me && me.toLowerCase() === r.wallet ? ' · you' : ''}</small>
                </span>
                <span className="ld-n">{money(r.volumeUsd)}</span>
                <span className={`ld-n ${r.pnlUsd >= 0 ? 'up' : 'down'}`} title={`Sold ${money(r.soldUsd)} · bought ${money(r.boughtUsd)} · still holds ${money(r.heldUsd)}`}>{r.pnlUsd >= 0 ? '+' : ''}{money(r.pnlUsd)}{r.heldUsd >= 1 ? <small>{money(r.heldUsd)} held</small> : null}</span>
                <span className="ld-n">{r.trades}<small>{r.buys}B/{r.sells}S</small></span>
              </li>
            )) : <p className="db-empty">No trades in this window yet.</p>}
          </ol>
          <p className="ld-note">
            PnL = sold − bought + tokens still held at the pool&apos;s last price, in USD at today&apos;s HYPE price. Tokens bought before the window have no known cost, so longer windows are more exact.
            {' '}From Quarn&apos;s own index of {d.swaps.toLocaleString('en-US')} swaps on {Object.keys(d.quotePrices).length ? 'indexed pools' : 'Elysium'}{pending ? `; ${pending}% still being matched to wallets` : ''}.
          </p>
        </>
      )}
    </div>
  );
}
