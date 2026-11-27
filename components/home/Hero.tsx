import { Lock } from 'lucide-react';
import { ButtonLink } from '../ui/Button';
import ProductView from './ProductView';
import ToolMarquee from './ToolMarquee';
import DotWave from './DotWave';
import ChainLogo, { CHAINS } from '../ChainLogos';
import BrandLogo, { logoTitle } from '../BrandLogos';
import { brand, cta, hero } from '@/lib/site-data';

export default function Hero() {
  return (
    <section className="hero" aria-labelledby="hero-h" id="top">
      {/* backgrounds bleed to the viewport edges; only content and rails stay in the frame */}
      <div className="bg-layer glow" aria-hidden data-parallax="0.3" data-parallax-from="top" />
      {/* hero copy aligns with the header, not with the 1280 frame */}
      <div className="hero-in">
        <div className="hero-copy">
          <h1 id="hero-h" className="h1">
            <span className="line">{hero.h1a}</span>
            <span className="line glow-text">{hero.h1b}</span>
          </h1>
          <p className="lede">{hero.sub}</p>
          <div className="cta-row">
            <ButtonLink href={cta.primary.href} pill>{cta.primary.label}</ButtonLink>
            <ButtonLink href={cta.docs.href} variant="outline" pill>{cta.docs.label}</ButtonLink>
          </div>
          <div className="hero-trust">
            <span className="ht">Chains
              <span className="logo-row">
                <BrandLogo name="elysium" label="Elysium" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/chains/hype.png" alt="Hyperliquid" title="Hyperliquid" width={16} height={16} className="chain-img" />
                {CHAINS.map((c) => <ChainLogo key={c} name={c} />)}
              </span>
            </span>
            <span className="sep" aria-hidden />
            <span className="ht">Works with
              <span className="logo-row">
                {(['claude', 'codex', 'cursor', 'openclaw', 'hermes', 'mcp'] as const).map((n) => <BrandLogo key={n} name={n} label={logoTitle(n)} />)}
              </span>
            </span>
            <span className="sep" aria-hidden />
            <span className="ht"><Lock aria-hidden /><b>{hero.trust}</b></span>
          </div>
        </div>
      </div>

      {/* the mockup is wider than the content: min(1440px, viewport - 160px) */}
      <div className="mock-sec" id="product">
        <div className="glow-band" aria-hidden />
        <div className="hero-dome" aria-hidden data-parallax="0.22" data-parallax-from="top"><DotWave /></div>
        <ProductView />
        {/* the frame rails start here, below the hero */}
        <div className="frame">
          <div className="big-band">
            <p className="big-num">{hero.bigNumber}</p>
            <p className="big-label">{hero.bigLabel}</p>
          </div>
          <ToolMarquee />
        </div>
      </div>
    </section>
  );
}
