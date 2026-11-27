'use client';
import { useEffect, useRef, useState } from 'react';
import Badge from '../ui/Badge';
import { numbers } from '@/lib/site-data';

/** Renders the final value on the server; counts up once (<1.2s) the first time it is seen. Never resets. */
function Count({ to, suffix }: { to: number; suffix: string }) {
  const [v, setV] = useState(to);
  const el = useRef<HTMLElement>(null);
  useEffect(() => {
    if (to === 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const node = el.current!;
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now(), dur = 1100;
      const tick = (t: number) => {
        const p = Math.min(1, (t - t0) / dur);
        setV(Math.round(to * (1 - Math.pow(1 - p, 3))));
        if (p < 1) raf = requestAnimationFrame(tick);
      };
      setV(0);
      raf = requestAnimationFrame(tick);
    }, { threshold: 0.6 });
    // only animate if it starts off screen, so nobody sees a number drop to 0
    const r = node.getBoundingClientRect();
    if (r.top > innerHeight) io.observe(node);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [to]);
  return <b ref={el}>{v.toLocaleString('en-US')}{suffix}</b>;
}

export default function Numbers() {
  return (
    <section className="nums" aria-labelledby="nums-h">
      <div className="bg-layer dots" aria-hidden data-parallax="0.1" />
      <div className="glow-band" aria-hidden data-parallax="0.05" />
      <div className="frame sec ruled">
      <div className="wrap" style={{ position: 'relative' }}>
        <div className="sec-head center">
          <Badge tone="accent">{numbers.badge}</Badge>
          <h2 id="nums-h" className="h2">{numbers.title}</h2>
          <p className="lede">{numbers.sub}</p>
        </div>
        <dl className="nums-grid">
          {numbers.metrics.map((m) => (
            <div key={m.label} className="num">
              <dt className="sr-only">{m.label}</dt>
              <dd style={{ display: 'contents' }}><Count to={m.value} suffix={m.suffix} /><span aria-hidden>{m.label}</span></dd>
            </div>
          ))}
        </dl>
      </div>
      </div>
    </section>
  );
}
