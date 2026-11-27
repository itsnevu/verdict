import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import Toc, { type TocItem } from '../doc/Toc';
import CopyButton from '../ui/CopyButton';
import { DOC_FLAT, neighbours } from '@/lib/docs-nav';
import { docsHref } from '@/lib/site-data';

/** One docs page: eyebrow, title, lead, body with an on-page TOC, and prev/next. */
export default function DocArticle({ slug, toc, children, title, lead }: { slug: string; toc: TocItem[]; children: ReactNode; title?: string; lead?: string }) {
  const me = DOC_FLAT.find((d) => d.slug === slug);
  const { prev, next } = neighbours(slug);
  return (
    <div className="dx-doc">
      <article className="prose dx-prose">
        <p className="dx-eyebrow">{me?.group}</p>
        <h1 className="dx-h1">{title ?? me?.title}</h1>
        <p className="dx-lead">{lead ?? me?.lead}</p>
        {children}
        <nav className="dx-pn" aria-label="Previous and next page">
          {prev ? <Link href={docsHref(prev.slug)}><small><ArrowLeft aria-hidden /> Previous</small><b>{prev.title}</b></Link> : <span />}
          {next ? <Link href={docsHref(next.slug)} className="next"><small>Next <ArrowRight aria-hidden /></small><b>{next.title}</b></Link> : <span />}
        </nav>
      </article>
      {toc.length > 0 && <Toc items={toc} />}
    </div>
  );
}

export function Code({ text, what }: { text: string; what: string }) {
  return <div className="code"><pre>{text}</pre><CopyButton text={text} what={what} /></div>;
}
