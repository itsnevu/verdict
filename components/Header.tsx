'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowUpRight } from 'lucide-react';
import Logo from './Logo';
import { ButtonLink } from './ui/Button';
import { appHref, cta, nav } from '@/lib/site-data';

export default function Header() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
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
            <Link href={appHref('/login')} className="hdr-login">Log in</Link>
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
          <ButtonLink href={appHref('/login')} variant="ghost" block>Log in</ButtonLink>
        </div>
      </nav>
    </>
  );
}
