'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Scroll parallax for decorative layers. Mark an element with data-parallax="k":
 *  - k > 0 lags behind the scroll (reads as further away), k < 0 runs ahead.
 *  - data-parallax-from="top": offset starts at 0 and grows once the enclosing section passes the top
 *    of the viewport (for layers at the top of a page, so nothing shifts on load).
 *  - otherwise the offset is measured from the viewport centre (keep k small: ≤ 0.12).
 * The parent's rect is measured (never the moved element), so there is no feedback loop.
 * Desktop (≥768px) only, off under prefers-reduced-motion.
 */
export default function Parallax() {
  const path = usePathname();
  useEffect(() => {
    const mq = matchMedia('(min-width: 768px) and (prefers-reduced-motion: no-preference)');
    type Item = { el: HTMLElement; k: number; top: boolean; ref: HTMLElement };
    let items: Item[] = [];
    let raf = 0;

    const update = () => {
      raf = 0;
      const vh = innerHeight;
      for (const it of items) {
        const r = it.ref.getBoundingClientRect();
        if (r.bottom < -300 || r.top > vh + 300) continue;
        const d = it.top ? Math.min(Math.max(-r.top, 0), r.height) : -((r.top + r.height / 2) - vh / 2);
        it.el.style.transform = `translate3d(0, ${(d * it.k).toFixed(1)}px, 0)`;
      }
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    const stop = () => {
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', onScroll);
      cancelAnimationFrame(raf); raf = 0;
      items.forEach((it) => { it.el.style.transform = ''; });
    };
    const start = () => {
      stop();
      items = Array.from(document.querySelectorAll<HTMLElement>('[data-parallax]')).flatMap((el) => {
        const k = parseFloat(el.dataset.parallax || '0');
        const top = el.dataset.parallaxFrom === 'top';
        // "top" layers count from their whole section (the hero starts at 0), not from a nested wrapper
        const ref = (top ? el.parentElement?.closest<HTMLElement>('section, header, footer') : null) ?? el.parentElement;
        return ref && k ? [{ el, k, top, ref }] : [];
      });
      if (!mq.matches || !items.length) return;
      addEventListener('scroll', onScroll, { passive: true });
      addEventListener('resize', onScroll);
      update();
    };

    start();
    mq.addEventListener('change', start);
    return () => { mq.removeEventListener('change', start); stop(); };
  }, [path]);
  return null;
}
