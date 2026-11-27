import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import Badge, { changeTone } from '@/components/ui/Badge';
import PageHero from '@/components/doc/PageHero';
import Progress from '@/components/doc/Progress';
import Toc from '@/components/doc/Toc';
import ShareButtons from '@/components/changelog/ShareButtons';
import { fmtDate, readMinutes, releases, slugify } from '@/lib/changelog';

export function generateStaticParams() {
  return releases.map((r) => ({ slug: r.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const r = releases.find((x) => x.slug === slug);
  return r ? { title: `${r.title} | ${r.version}`, description: r.summary } : {};
}

export default async function ReleasePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const i = releases.findIndex((x) => x.slug === slug);
  if (i < 0) notFound();
  const r = releases[i];
  const older = releases[i + 1];
  const newer = releases[i - 1];
  const id = (t: string, j: number) => `${String(j + 1).padStart(2, '0')}-${slugify(t)}`;

  return (
    <>
      <Progress />
      <PageHero badge={<Link href="/changelog" className="arrow-link" style={{ color: 'var(--text-soft)' }}><ArrowLeft aria-hidden /> All releases</Link>} title={r.title}>
        <div className="meta-row">
          <Badge tone="accent">{r.version}</Badge>
          <time dateTime={r.date}>{fmtDate(r.date)}</time>
          <span aria-hidden>·</span>
          <span>{readMinutes(r)} min read</span>
        </div>
        <p className="lede">{r.summary}</p>
        <div className="tags">{r.tags.map((t) => <span key={t.label} className="tag"><Badge size="sm" tone={changeTone(t.type)}>{t.type}</Badge>{t.label}</span>)}</div>
        <ShareButtons r={r} />
      </PageHero>
      <div className="frame">
        <div className="wrap doc">
          <article className="prose">
            {r.sections.map((s, j) => (
              <section key={s.title} aria-labelledby={id(s.title, j)}>
                <h2 id={id(s.title, j)}>
                  <span className="sec-num"><Badge size="sm" tone={changeTone(s.type)}>{s.type}</Badge></span>
                  {s.title}
                </h2>
                {s.body.map((p) => <p key={p}>{p}</p>)}
                {s.bullets && <ul>{s.bullets.map((b) => <li key={b}>{b}</li>)}</ul>}
              </section>
            ))}
            <nav aria-label="More releases" style={{ display: 'flex', justifyContent: 'space-between', gap: 16, marginTop: 56, paddingTop: 24, borderTop: '1px solid var(--border-hair)' }}>
              {older ? <Link href={`/changelog/${older.slug}`} className="arrow-link"><ArrowLeft aria-hidden /> {older.version}: {older.title}</Link> : <span />}
              {newer && <Link href={`/changelog/${newer.slug}`} className="arrow-link">{newer.version}: {newer.title} <ArrowRight aria-hidden /></Link>}
            </nav>
          </article>
          <Toc items={r.sections.map((s, j) => ({ id: id(s.title, j), label: s.title, level: 2 as const }))} />
        </div>
      </div>
    </>
  );
}
