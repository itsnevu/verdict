import type { ReactNode } from 'react';

export default function PageHero({ badge, title, side, children }: { badge: ReactNode; title: ReactNode; side?: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-hero">
      <div className="bg-layer dots" aria-hidden data-parallax="0.25" data-parallax-from="top" />
      <div className="glow-band" aria-hidden data-parallax="0.15" data-parallax-from="top" />
      <div className="frame">
        <div className="wrap">
          <div className={`page-hero-in ${side ? 'two' : ''}`}>
            <div style={{ display: 'grid', gap: 20, justifyItems: 'start' }}>
              {badge}
              <h1 className="h1">{title}</h1>
              {children}
            </div>
            {side && <div className="lede">{side}</div>}
          </div>
        </div>
      </div>
    </header>
  );
}
