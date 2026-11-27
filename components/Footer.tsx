import Link from 'next/link';
import { Github } from 'lucide-react';
import Logo from './Logo';
import { brand, footer } from '@/lib/site-data';

function XLogo() {
  return <svg viewBox="0 0 24 24" aria-hidden><path fill="currentColor" d="M18.2 2h3.4l-7.4 8.5L23 22h-6.8l-5.3-7-6.1 7H1.4l7.9-9L1 2h7l4.8 6.4L18.2 2zm-1.2 18h1.9L7.1 4H5.1l11.9 16z" /></svg>;
}

export default function Footer() {
  return (
    <footer className="ftr">
      <div className="bg-layer dots bottom" aria-hidden />
      <div className="glow-band" aria-hidden />
      <div className="frame">
        <div className="wrap">
          <div className="ftr-grid">
            <div className="ftr-brand">
              <Link href="/" className="brand" aria-label="Quarn home"><Logo /></Link>
              <p>{brand.tagline}</p>
              {/* social icons appear only once real profiles exist (brand.xUrl, brand.repo) */}
              {(brand.xUrl || brand.repo) && (
                <div className="ftr-social">
                  {brand.xUrl && <a href={brand.xUrl} target="_blank" rel="noreferrer" aria-label="Quarn on X"><XLogo /></a>}
                  {brand.repo && <a href={`https://${brand.repo}`} target="_blank" rel="noreferrer" aria-label="Source code on GitHub"><Github aria-hidden /></a>}
                </div>
              )}
            </div>
            {footer.cols.map((c) => (
              <div key={c.h}>
                <h2>{c.h}</h2>
                <ul>{c.l.map((l) => <li key={l.t}><Link href={l.href}>{l.t}</Link></li>)}</ul>
              </div>
            ))}
          </div>
          <div className="ftr-bottom">
            <span>{footer.legal}</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
