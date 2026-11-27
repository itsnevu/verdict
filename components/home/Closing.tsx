import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import Badge from '../ui/Badge';
import { ButtonLink } from '../ui/Button';
import { Mark } from '../Logo';
import { closing, cta, docLink } from '@/lib/site-data';

export default function Closing() {
  return (
    <section className="frame" aria-labelledby="closing-h">
      <div className="closing">
        <div>
          <div className="bg-layer hatch" aria-hidden />
          <Badge>{closing.left.badge}</Badge>
          <h2 className="h2" style={{ position: 'relative' }}>{closing.left.title}</h2>
          <p className="lede">{closing.left.sub}</p>
          <Link href={docLink("quarn_prepare_swap")} className="arrow-link" style={{ position: 'relative' }}>How prepared transactions work <ArrowRight aria-hidden /></Link>
        </div>
        <div>
          <div className="bg-layer dots bottom" aria-hidden />
          <div className="glow-band" aria-hidden />
          <span className="mark-bg" aria-hidden data-parallax="-0.12"><Mark size={300} /></span>
          <Badge tone="accent">{closing.right.badge}</Badge>
          <h2 id="closing-h" className="h2">{closing.right.title}</h2>
          <p className="lede">{closing.right.sub}</p>
          <div className="cta-row">
            <ButtonLink href={cta.primary.href} pill>{cta.primary.label}</ButtonLink>
            <ButtonLink href={cta.docs.href} variant="outline" pill>{cta.docs.label}</ButtonLink>
          </div>
        </div>
      </div>
    </section>
  );
}
