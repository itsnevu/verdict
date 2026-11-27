import Badge from '../ui/Badge';
import PageHero from './PageHero';
import Progress from './Progress';
import Toc, { type TocItem } from './Toc';
import { fmtDate, slugify } from '@/lib/changelog';
import type { LegalDoc } from '@/lib/legal';

export default function LegalPage({ doc }: { doc: LegalDoc }) {
  const toc: TocItem[] = doc.sections.flatMap((s) => [
    { id: slugify(s.h), label: s.h, level: 2 as const },
    ...(s.subs ?? []).map((x) => ({ id: `${slugify(s.h)}-${slugify(x.h)}`, label: x.h, level: 3 as const })),
  ]);
  return (
    <>
      <Progress />
      <PageHero badge={<Badge tone="accent">Legal</Badge>} title={doc.title}>
        <div className="meta-row">
          <span>Last updated {fmtDate(doc.updated)}</span>
          {doc.draft && <Badge tone="new" size="sm">Draft</Badge>}
        </div>
        <p className="lede">{doc.intro}</p>
      </PageHero>
      <div className="frame">
        <div className="wrap doc">
          <article className="prose">
            {doc.sections.map((s, i) => (
              <section key={s.h} aria-labelledby={slugify(s.h)}>
                <h2 id={slugify(s.h)}><span className="label">{String(i + 1).padStart(2, '0')}</span>{s.h}</h2>
                {s.body.map((p) => <p key={p}>{p}</p>)}
                {s.subs?.map((x) => (
                  <div key={x.h}>
                    <h3 id={`${slugify(s.h)}-${slugify(x.h)}`}>{x.h}</h3>
                    {x.body.map((p) => <p key={p}>{p}</p>)}
                  </div>
                ))}
              </section>
            ))}
          </article>
          <Toc items={toc} />
        </div>
      </div>
    </>
  );
}
