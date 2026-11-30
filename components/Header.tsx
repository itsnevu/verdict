'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowUpRight } from 'lucide-react';
import Logo from './Logo';
import { ButtonLink } from './ui/Button';
import { appHref, brand, cta, nav } from '@/lib/site-data';

const XIcon = () => <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden><path fill="currentColor" d="M18.2 2h3.4l-7.4 8.5L23 22h-6.8l-5.3-7-6.1 7H1.4l7.9-9L1 2h7l4.8 6.4L18.2 2zm-1.2 18h1.9L7.1 4H5.1l11.9 16z" /></svg>;

export default function Header() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  // signed in on app.*: a readable hint cookie on .quarn.xyz holds the wallet (see lib/server/whohint.ts)
  const [who, setWho] = useState<string | null>(null);
  useEffect(() => { const m = document.cookie.match(/(?:^|; )qrn_who=(0x[0-9a-f]{40})/); setWho(m ? m[1] : null); }, []);
  const short = who ? `${who.slice(0, 6)}…${who.slice(-4)}` : null;
  const [scrolled, setScrolled] = useState(false);
  const burger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    addEventListener('scroll', on, { passive: true });
    return () => removeEventListener('scroll', on);
  }, []);

  useEffect(() => { setOpen(false); }, [path]);

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = 'hidden';
    panel.current?.querySelector<HTMLElement>('a')?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); burger.current?.focus(); } };
    addEventListener('keydown', key);
    return () => { document.body.style.overflow = ''; removeEventListener('keydown', key); };
  }, [open]);

  const current = (href: string) => (!href.includes('#') && (path === href || path.startsWith(`${href}/`)) ? 'page' : undefined);

  return (
    <>
      <div className={`hdr-fade ${scrolled || open ? 'on' : ''}`} aria-hidden />
      <header className="hdr">
        <div className="hdr-in">
          <Link href="/" className="brand" aria-label="Quarn home"><Logo /></Link>
          <nav className="hdr-nav" aria-label="Primary">
            {nav.map((n) => <Link key={n.href} href={n.href} aria-current={current(n.href)}>{n.label}</Link>)}
          </nav>
          <div className="hdr-cta">
            {brand.xUrl && <a href={brand.xUrl} target="_blank" rel="noreferrer" className="hdr-x" aria-label="Quarn on X (@QuarnAgent)" title="@QuarnAgent on X"><XIcon /></a>}
            {who ? <a href={appHref('/')} className="hdr-login hdr-who" title={who}><span className="hdr-dot" aria-hidden />{short}</a> : <Link href={appHref('/login')} className="hdr-login">Log in</Link>}
            <ButtonLink href={cta.docs.href} variant="outline" size="sm">{cta.docs.label}</ButtonLink>
            <ButtonLink href={cta.primary.href} size="sm">{cta.primary.label}</ButtonLink>
          </div>
          <button ref={burger} type="button" className="hdr-burger" aria-expanded={open} aria-controls="mnav" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen((o) => !o)}>
            <span aria-hidden /><span aria-hidden />
          </button>
        </div>
      </header>
      <nav id="mnav" ref={panel} className="mnav" aria-label="Mobile" hidden={!open}>
        <ul>
          {nav.map((n) => (
            <li key={n.href}><Link href={n.href} aria-current={current(n.href)} onClick={() => setOpen(false)}>{n.label}<ArrowUpRight aria-hidden /></Link></li>
          ))}
        </ul>
        <div className="cta-row" onClick={() => setOpen(false)}>
          <ButtonLink href={cta.primary.href} block>{cta.primary.label}</ButtonLink>
          <ButtonLink href={cta.docs.href} variant="outline" block>{cta.docs.label}</ButtonLink>
          <ButtonLink href={appHref(who ? '/' : '/login')} variant="ghost" block>{who ? `Dashboard · ${short}` : 'Log in'}</ButtonLink>
        </div>
        {brand.xUrl && <a href={brand.xUrl} target="_blank" rel="noreferrer" className="mnav-x"><XIcon /> Follow @QuarnAgent</a>}
      </nav>
    </>
  );
}
