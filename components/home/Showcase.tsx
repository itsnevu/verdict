'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import Badge from '../ui/Badge';
import Icon from '../ui/Icon';
import { STEP_MOCKS } from '../mock/StepMocks';
import { showcase } from '@/lib/site-data';

/** One sticky section: steps scroll on the left, the mockup on the right follows the active step. */
export default function Showcase() {
  const [active, setActive] = useState(0);
  const [near, setNear] = useState(false);
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = root.current!;
    const steps = Array.from(el.querySelectorAll<HTMLElement>('.step'));
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) setActive(steps.indexOf(e.target as HTMLElement));
    }, { rootMargin: '-45% 0px -50% 0px' });
    steps.forEach((s) => io.observe(s));
    const vis = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: '200px 0px' });
    vis.observe(el);
    return () => { io.disconnect(); vis.disconnect(); };
  }, []);

  return (
    <section ref={root} className="frame" aria-label="What your agent can do">
      <div className="show">
        <div className="show-l">
          {showcase.map((s, i) => {
            const M = STEP_MOCKS[s.id as keyof typeof STEP_MOCKS];
            return (
              <article key={s.id} id={s.id} className="step" data-active={i === active || undefined} aria-labelledby={`${s.id}-h`}>
                <Badge tone={i === active ? 'accent' : 'neutral'}>{s.badge}</Badge>
                <h2 id={`${s.id}-h`} className="h2">{s.title}</h2>
                <p className="lede">{s.sub}</p>
                <div className="feat-cols">
                  {s.cols.map((c) => (
                    <div key={c.h}>
                      <h3 className="label">{c.h}</h3>
                      <ul className="feat">
                        {c.items.map((it) => (
                          <li key={it.t}>
                            <Link href={it.href}><Icon name={it.icon} />{it.t}<ArrowRight className="go" aria-hidden /></Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
                <div className="step-mock smock" aria-hidden><M on={near} /></div>
              </article>
            );
          })}
        </div>
        <div className="show-r hatch">
          <div className="show-stick">
            <nav className="steps-nav" aria-label="Steps">
              <ol>
                {showcase.map((s, i) => (
                  <li key={s.id} style={{ display: 'contents' }}>
                    {i > 0 && <span className="arr" aria-hidden>→</span>}
                    <a href={`#${s.id}`} aria-current={i === active ? 'step' : undefined}>{s.id}</a>
                  </li>
                ))}
              </ol>
            </nav>
            <div className="stage" aria-hidden>
              {showcase.map((s, i) => {
                const M = STEP_MOCKS[s.id as keyof typeof STEP_MOCKS];
                return <div key={s.id} className={`smock ${i === active ? 'on' : ''}`}><M on={near && i === active} /></div>;
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
