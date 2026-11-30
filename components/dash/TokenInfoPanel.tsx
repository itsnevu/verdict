'use client';
import { useEffect, useState } from 'react';
import type { Marks } from '@/lib/marks';
import type { TokenInfo } from '@/lib/tokeninfo';

/**
 * Token facts under the chart, Based Bot style: holder spread from /tokeninfo and the dev cluster from /marks
 * (both cached server-side; the chart reads the same /marks answer). Each tile shows "—" until its source answers.
 */
const pct = (v: number | null | undefined) => (v == null ? '—' : `${v < 0.01 && v > 0 ? '<0.01' : v.toFixed(v < 10 ? 2 : 1)}%`);
// share of supply: above this a tile turns amber, above `bad` red
const tone = (v: number | null | undefined, warn: number, bad: number) => (v == null ? '' : v >= bad ? 'bad' : v >= warn ? 'warn' : 'ok');

export default function TokenInfoPanel({ token }: { token: string }) {
  const [info, setInfo] = useState<TokenInfo | null>(null);
  const [marks, setMarks] = useState<Marks | null>(null);
  useEffect(() => {
    let live = true;
    setInfo(null); setMarks(null);
    const load = <T,>(path: string, set: (v: T) => void, n = 0): void => {
      fetch(`/api/quarn/${path}/${token}`, { cache: 'no-store' }).then((r) => r.json())
        .then((j: { data?: T }) => { if (!live) return; if (j.data) set(j.data); else if (n < 3) setTimeout(() => load(path, set, n + 1), 4000 * (n + 1)); })
        .catch(() => { if (live && n < 3) setTimeout(() => load(path, set, n + 1), 4000 * (n + 1)); });
    };
    load<TokenInfo>('tokeninfo', setInfo);
    load<Marks>('marks', setMarks);
    const id = setInterval(() => { if (document.visibilityState !== 'hidden') { load<TokenInfo>('tokeninfo', setInfo, 3); load<Marks>('marks', setMarks, 3); } }, 60_000);
    return () => { live = false; clearInterval(id); };
  }, [token]);

  const dev = marks?.dev;
  const tiles: { k: string; v: string; t?: string; hint: string }[] = [
    { k: 'Top 10', v: pct(info?.top10), t: tone(info?.top10, 30, 50), hint: 'Share of supply held by the 10 largest plain wallets (pools and contracts left out)' },
    { k: 'Dev', v: pct(info?.dev ?? dev?.holdsPct), t: tone(info?.dev ?? dev?.holdsPct, 5, 15), hint: 'Share the creator wallet holds now' },
    { k: 'Dev cluster', v: dev ? pct(dev.clusterPct) : '—', t: tone(dev?.clusterPct, 10, 25), hint: 'Creator plus its launch bundle and the wallets it handed tokens to' },
    { k: 'Dev wallets', v: dev ? String(dev.wallets) : '—', hint: 'Wallets in the dev cluster' },
    { k: 'Snipers', v: info ? `${pct(info.snipers)}${info.snipersCount ? ` · ${info.snipersCount}` : ''}` : '—', t: tone(info?.snipers, 5, 15), hint: 'Wallets that bought in the first 20 blocks: share they still hold, and how many' },
    { k: 'Bundlers', v: dev ? (dev.bundle.wallets ? `${pct(dev.bundle.pct)} · ${dev.bundle.wallets}` : 'none') : '—', t: dev?.bundle.wallets ? tone(dev.bundle.pct, 3, 10) : dev ? 'ok' : '', hint: 'Wallets the dev bought for in its own launch transactions: share they still hold, and how many' },
    { k: 'Holders', v: info ? info.holders.toLocaleString('en-US') : '—', hint: 'Wallets with a balance' },
    { k: 'Burned', v: pct(info?.burned), hint: 'Supply sent to the zero or dead address' },
    { k: 'Dex Paid', v: info ? (info.paid ? 'Paid' : 'Unpaid') : '—', t: info ? (info.paid ? 'ok' : 'warn') : '', hint: 'DexScreener token profile approved' },
  ];
  return (
    <section className="ti-panel" aria-label="Token info">
      <h3>Token info</h3>
      <dl>
        {tiles.map((x) => (
          <div key={x.k} className={`ti-tile ${x.t ?? ''}`} title={x.hint}><dt>{x.k}</dt><dd>{x.v}</dd></div>
        ))}
      </dl>
    </section>
  );
}
