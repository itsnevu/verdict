'use client';
import { useEffect, useState } from 'react';
import Badge, { labelTone } from '../ui/Badge';
import Icon from '../ui/Icon';
import { short } from '@/lib/site-data';

type Row = { symbol: string | null; address: string; score: number | null; label: string | null; confidence?: number; scannedAt?: string };

const ago = (iso?: string) => {
  if (!iso) return '';
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  return s < 90 ? 'just now' : s < 5400 ? `${Math.round(s / 60)}m ago` : s < 129600 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`;
};

/**
 * Latest stored ratings, straight from the API: real scores, real rating times, each one linked to the exact inputs
 * behind it (/v1/ratings/<token>). No example data: when the API does not answer, the feed says so.
 */
export default function Activity() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [down, setDown] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch('/api/quarn/tokens')
      .then((r) => r.json() as Promise<{ data: Row[] }>)
      .then((b) => { if (!alive) return; const d = (b.data ?? []).filter((t) => t.score !== null).sort((x, y) => (y.scannedAt ?? '').localeCompare(x.scannedAt ?? '')); setRows(d); setDown(!d.length); })
      .catch(() => { if (alive) setDown(true); });
    return () => { alive = false; };
  }, []);

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <p className="meta">{rows?.length ? 'Live · latest stored ratings · open one to see the inputs behind it' : down ? 'Live feed unavailable right now' : 'Loading latest ratings…'}</p>
      <div className="tl2 tl2-static" role="region" aria-label="Latest ratings">
        <ol className="tl2-list">
          {(rows ?? []).map((t) => (
            <li key={t.address} className="tl-row" data-tone="accent">
              <span className="tl-ic"><Icon name="gauge" className="" /></span>
              <span className="tl-k">Rated</span>
              <span className="tl-d">
                <a href={`/v1/ratings/${t.address}`} target="_blank" rel="noreferrer" title={`Inputs, hash and re-run for ${t.address}`}>
                  {t.symbol ? t.symbol.toUpperCase() : short(t.address)} · {t.score}{typeof t.confidence === 'number' ? ` · conf ${t.confidence.toFixed(2)}` : ''} · {ago(t.scannedAt)}
                </a>
              </span>
              <span className="tl-a">{t.label && <Badge size="sm" tone={labelTone(t.label)}>{t.label}</Badge>}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
