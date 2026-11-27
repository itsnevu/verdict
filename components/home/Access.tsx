import { Check } from 'lucide-react';
import Badge from '../ui/Badge';
import { ButtonLink } from '../ui/Button';
import { access } from '@/lib/site-data';

export default function Access() {
  return (
    <section className="frame sec ruled" aria-labelledby="access-h">
      <div className="wrap">
        <div className="sec-head center">
          <Badge tone="accent">{access.badge}</Badge>
          <h2 id="access-h" className="h2">{access.title}</h2>
          <p className="lede">{access.sub}</p>
        </div>
        <div className="plans">
          {access.plans.map((p, i) => (
            <article key={p.name} className={`plan ${p.featured ? 'featured' : ''}`} data-reveal={i} aria-labelledby={`plan-${i}`}>
              <div className="plan-h">
                <h3 id={`plan-${i}`}>{p.name}</h3>
                {p.featured && <Badge tone="accent" size="sm">Recommended</Badge>}
              </div>
              <div className="plan-price"><b>{p.price}</b><span>{p.unit}</span></div>
              <ul>{p.bullets.map((b) => <li key={b}><Check aria-hidden />{b}</li>)}</ul>
              <ButtonLink href={p.cta.href} variant={p.featured ? 'primary' : 'outline'} block>{p.cta.label}</ButtonLink>
            </article>
          ))}
        </div>
      </div>
      <p className="strip" aria-label="Summary">
        {access.footnote.split(' · ').map((x, i) => (
          <span key={x} style={{ display: 'contents' }}>{i > 0 && <span className="dot" aria-hidden />}<span>{x}</span></span>
        ))}
      </p>
    </section>
  );
}
