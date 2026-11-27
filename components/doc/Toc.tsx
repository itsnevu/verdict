'use client';
import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';

export type TocItem = { id: string; label: string; level: 2 | 3 };

/** Sticky table of contents with scroll-spy (desktop) and a collapsible list (mobile). */
export default function Toc({ items, title = 'On this page' }: { items: TocItem[]; title?: string }) {
  const [active, setActive] = useState(items[0]?.id);

  useEffect(() => {
    const els = items.map((i) => document.getElementById(i.id)).filter(Boolean) as HTMLElement[];
    const onScroll = () => {
      const line = innerHeight * 0.3;
      let cur = els[0]?.id;
      for (const el of els) if (el.getBoundingClientRect().top <= line) cur = el.id;
      // at the very bottom the last section wins even if it is short
      if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) cur = els[els.length - 1]?.id;
      setActive(cur);
    };
    onScroll();
    addEventListener('scroll', onScroll, { passive: true });
    return () => removeEventListener('scroll', onScroll);
  }, [items]);

  const list = (cls?: string) => (
    <ol>
      {items.map((i) => (
        <li key={i.id}><a href={`#${i.id}`} className={`${i.level === 3 ? 'sub' : ''} ${cls ?? ''}`} aria-current={active === i.id ? 'true' : undefined}>{i.label}</a></li>
      ))}
    </ol>
  );

  return (
    <>
      <details className="toc-m">
        <summary>{title}<ChevronDown size={16} aria-hidden /></summary>
        {list()}
      </details>
      <nav className="toc" aria-label={title}>
        <span className="label">{title}</span>
        {list()}
      </nav>
    </>
  );
}
