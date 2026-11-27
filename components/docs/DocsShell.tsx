'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Menu, Search, X } from 'lucide-react';
import { Mark } from '../Logo';
import Icon from '../ui/Icon';
import { DOC_FLAT, DOC_GROUPS, toolHref } from '@/lib/docs-nav';
import { docsHref, siteHref, toolCatalog } from '@/lib/site-data';

type Hit = { title: string; sub: string; href: string };

/** Docs chrome: top bar, grouped sidebar with search (⌘K / Ctrl K), content area. */
export default function DocsShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  // pathname is /docs/... both locally and behind docs.quarn.xyz (the middleware rewrites)
  const slug = path.replace(/^\/docs/, '').replace(/\/$/, '');
  useEffect(() => { setOpen(false); setQ(''); }, [path]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(true); input.current?.focus(); }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);

  const hits: Hit[] = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    const pages = DOC_FLAT.filter((d) => `${d.title} ${d.lead}`.toLowerCase().includes(s)).map((d) => ({ title: d.title, sub: d.group, href: docsHref(d.slug) }));
    const tools = toolCatalog.filter((t) => `${t.name} ${t.text}`.toLowerCase().includes(s)).map((t) => ({ title: t.name, sub: `Tool · ${t.group}`, href: toolHref(t.name) }));
    return [...pages, ...tools].slice(0, 9);
  }, [q]);
  useEffect(() => { setSel(0); }, [q]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { setQ(''); (e.target as HTMLElement).blur(); }
    if (!hits.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((i) => (i + 1) % hits.length); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setSel((i) => (i - 1 + hits.length) % hits.length); }
    if (e.key === 'Enter') { e.preventDefault(); router.push(hits[sel].href); }
  };

  return (
    <div className="dx">
      <a href="#main" className="skip-link">Skip to content</a>
      <header className="dx-top">
        <button type="button" className="dx-burger" aria-label={open ? 'Close navigation' : 'Open navigation'} aria-expanded={open} aria-controls="dx-side" onClick={() => setOpen((o) => !o)}>
          {open ? <X aria-hidden /> : <Menu aria-hidden />}
        </button>
        <Link href={docsHref('')} className="dx-brand"><Mark size={24} priority /><span>Documentation</span></Link>
        <nav className="dx-topnav" aria-label="Quarn">
          <Link href={siteHref('/#product')}>Product</Link>
          <Link href={siteHref('/changelog')}>Changelog</Link>
          <Link href={docsHref('/connect')} className="btn btn-primary sm">Connect your agent</Link>
        </nav>
      </header>

      <aside id="dx-side" className={`dx-side ${open ? 'open' : ''}`} aria-label="Documentation">
        <div className="dx-search" role="search">
          <Search aria-hidden />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder="Search" aria-label="Search the docs"
            aria-controls="dx-hits" aria-expanded={hits.length > 0} role="combobox" aria-autocomplete="list" aria-activedescendant={hits.length ? `dx-hit-${sel}` : undefined} />
          <span className="kbd" aria-hidden>⌘K</span>
        </div>
        {q.trim() && (
          <ul id="dx-hits" className="dx-hits" role="listbox" aria-label="Results">
            {hits.length ? hits.map((h, i) => (
              <li key={h.href} id={`dx-hit-${i}`} role="option" aria-selected={i === sel}>
                <Link href={h.href} onMouseEnter={() => setSel(i)}><b>{h.title}</b><small>{h.sub}</small></Link>
              </li>
            )) : <li className="dx-none">No results for &ldquo;{q.trim()}&rdquo;</li>}
          </ul>
        )}
        <nav className="dx-nav" aria-label="Pages">
          {DOC_GROUPS.map((g) => (
            <div key={g.title}>
              <h2>{g.title}</h2>
              <ul>
                {g.items.map((it) => (
                  <li key={it.slug}>
                    <Link href={docsHref(it.slug)} aria-current={slug === it.slug ? 'page' : undefined}><Icon name={it.icon} />{it.title}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <p className="dx-side-foot">
          <Link href={siteHref('/')}>quarn.xyz</Link><Link href={siteHref('/terms')}>Terms</Link><Link href={siteHref('/privacy')}>Privacy</Link>
        </p>
      </aside>
      {open && <button type="button" className="dx-scrim" aria-label="Close navigation" onClick={() => setOpen(false)} />}

      <main id="main" tabIndex={-1} className="dx-main">{children}</main>
    </div>
  );
}
