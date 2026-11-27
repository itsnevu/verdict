'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/** One IntersectionObserver for every [data-reveal] element. Runs once per element, then drops will-change. */
export default function Reveal() {
  const path = usePathname();
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]:not(.is-in)'));
    if (!('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('is-in', 'is-done')); return; }
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const el = e.target as HTMLElement;
        // siblings revealed together get a short stagger
        const i = Number(el.dataset.reveal || 0);
        el.style.transitionDelay = `${Math.min(i, 6) * 50}ms`;
        el.classList.add('is-in');
        el.addEventListener('transitionend', () => { el.classList.add('is-done'); el.style.transitionDelay = ''; }, { once: true });
        io.unobserve(el);
      }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    els.forEach((e) => io.observe(e));

    // dot fields animate only while on screen
    const dots = new IntersectionObserver((entries) => {
      for (const e of entries) (e.target as HTMLElement).toggleAttribute('data-live', e.isIntersecting);
    }, { rootMargin: '100px 0px' });
    document.querySelectorAll<HTMLElement>('.dots').forEach((d) => dots.observe(d));
    return () => { io.disconnect(); dots.disconnect(); };
  }, [path]);
  return null;
}
