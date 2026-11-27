'use client';
import { useEffect, useState } from 'react';
import Image from 'next/image';
import { ChevronDown } from 'lucide-react';
import Badge, { labelTone } from '../ui/Badge';
import Icon from '../ui/Icon';
import { activity, short } from '@/lib/site-data';

type Row = { symbol: string | null; address: string; score: number | null; label: string | null };
type Item = { kind: string; detail: string; age: string; icon: string; tone: string; logo: string | null; label?: string | null };

/**
 * Auto-scrolling activity feed (one continuous upward loop, paused on hover).
 * Live ratings from the API when it answers; otherwise the labelled example session.
 */
export default function Activity() {
  const [live, setLive] = useState<Item[] | null>(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/quarn/tokens')
      .then((r) => r.json() as Promise<{ data: Row[] }>)
      .then((b) => {
        if (!alive || !b.data?.length) return;
        setLive(b.data.filter((t) => t.score !== null).map((t) => ({
          kind: 'Rated', detail: `${(t.symbol ?? 'Token').toUpperCase()} · ${t.score} · ${short(t.address)}`, age: 'just now', icon: 'gauge', tone: 'accent', logo: null, label: t.label,
        })));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const items: Item[] = live ?? activity.example;
  const row = (it: Item, i: number, hidden: boolean) => (
    <li key={`${hidden ? 'b' : 'a'}${i}`} className="tl-row" data-tone={it.tone} aria-hidden={hidden || undefined}>
      <span className="tl-ic"><Icon name={it.icon} className="" /></span>
      <span className="tl-k">{it.kind}</span>
      <span className="tl-d">
        {it.logo && <Image src={it.logo} alt="" width={16} height={16} className="tl-logo" />}
        <span>{it.detail}</span>
      </span>
      <span className="tl-a">{it.label ? <Badge size="sm" tone={labelTone(it.label)}>{it.label}</Badge> : it.age}</span>
      <ChevronDown className="tl-chev" aria-hidden />
    </li>
  );

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <p className="meta">{live ? 'Live · latest ratings' : 'Example session · the live feed appears when the API is reachable'}</p>
      <div className="tl2" role="region" aria-label={live ? 'Latest ratings' : 'Example activity'}>
        <ol className="tl2-track" style={{ animationDuration: `${Math.max(24, items.length * 3.2)}s` }}>
          {items.map((it, i) => row(it, i, false))}
          {items.map((it, i) => row(it, i, true))}
        </ol>
      </div>
    </div>
  );
}
