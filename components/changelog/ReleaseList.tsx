'use client';
import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import Badge, { changeTone } from '../ui/Badge';
import { fmtDate, readMinutes, releases } from '@/lib/changelog';

const FIRST = 4;

export default function ReleaseList() {
  const [n, setN] = useState(FIRST);
  const shown = releases.slice(0, n);
  const left = releases.length - n;
  return (
    <>
      <ol className="cl" aria-label="Releases">
        {shown.map((r, i) => (
          <li key={r.slug} className="cl-i">
            <time className="cl-date" dateTime={r.date}>{fmtDate(r.date)}</time>
            <span className="cl-rail" aria-hidden />
            <article className="cl-card" aria-labelledby={`r-${r.slug}`}>
              <div className="cl-top">
                <Badge tone="accent">{r.version}</Badge>
                {i === 0 && <Badge tone="solid" size="sm">Latest</Badge>}
                <span className="meta">{readMinutes(r)} min read</span>
              </div>
              <h2 id={`r-${r.slug}`}><Link href={`/changelog/${r.slug}`}>{r.title}</Link></h2>
              <p className="cl-sum">{r.summary}</p>
              <div className="tags">
                {r.tags.slice(0, 4).map((t) => <span key={t.label} className="tag"><Badge size="sm" tone={changeTone(t.type)}>{t.type}</Badge>{t.label}</span>)}
                {r.tags.length > 4 && <Badge size="sm">+{r.tags.length - 4}</Badge>}
              </div>
              <Link href={`/changelog/${r.slug}`} className="arrow-link" aria-label={`Open article: ${r.title}`}>Open article <ArrowRight aria-hidden /></Link>
            </article>
          </li>
        ))}
      </ol>
      {left > 0 && (
        <div className="more" style={{ paddingBottom: 'var(--sec)', marginTop: -32 }}>
          <button type="button" className="btn btn-outline" onClick={() => setN(releases.length)}>Load older releases <Badge size="sm">{left}</Badge></button>
        </div>
      )}
    </>
  );
}
