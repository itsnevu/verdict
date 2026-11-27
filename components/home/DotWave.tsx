'use client';
import { useEffect, useRef } from 'react';

/**
 * Dot matrix in a half-circle (centred on the bottom edge) with a slow wave running through it:
 * ripples travel outward from the base, crests brighten and lift a little, and everything fades
 * toward the rim. Decorative. Draws only while visible, ~30 fps; a still frame under reduced motion.
 */
export default function DotWave() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext('2d')!;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const LEVELS = 10; // dots are batched into brightness buckets: one fill per bucket per frame
    const MAX_ALPHA = 0.62; // finer dots need a touch more alpha to stay visible
    const DOT = 1.2;
    let w = 0, h = 0, R = 0, raf = 0, visible = false, lastTick = 0, t = 0;
    let pts: Float32Array = new Float32Array(0); // x, y, distance/R triples

    const build = () => {
      const gap = w < 768 ? 7 : 6;
      const cx = w / 2, cy = h;
      R = Math.min(w / 2, h);
      const out: number[] = [];
      for (let y = cy - gap / 2; y > cy - R; y -= gap) {
        for (let x = cx - Math.floor(R / gap) * gap; x <= cx + R; x += gap) {
          const d = Math.hypot(x - cx, y - cy);
          if (d < R) out.push(x, y, d / R);
        }
      }
      pts = new Float32Array(out);
    };

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      const buckets: number[][] = Array.from({ length: LEVELS }, () => []);
      for (let i = 0; i < pts.length; i += 3) {
        const x = pts[i], y = pts[i + 1], d = pts[i + 2];
        const phase = d * R * 0.028 - t * 1.35;              // ripple moving outward from the base
        const swell = Math.sin(x * 0.007 + t * 0.55) * 0.9;  // sideways swell bends the rings
        const wave = 0.5 + 0.5 * Math.sin(phase + swell);
        const rim = d < 0.45 ? 1 : 1 - (d - 0.45) / 0.55;    // fade toward the edge of the half-circle
        const a = rim * rim * (0.16 + 0.84 * wave * wave);
        const k = Math.min(LEVELS - 1, Math.floor(a * LEVELS));
        if (k <= 0) continue;
        buckets[k].push(x, y - wave * 1.8);                  // crests lift slightly
      }
      for (let k = 1; k < LEVELS; k++) {
        const b = buckets[k];
        if (!b.length) continue;
        ctx.fillStyle = `rgba(228, 222, 252, ${(((k + 0.5) / LEVELS) * MAX_ALPHA).toFixed(3)})`;
        ctx.beginPath();
        for (let i = 0; i < b.length; i += 2) ctx.rect(b[i] - DOT / 2, b[i + 1] - DOT / 2, DOT, DOT);
        ctx.fill();
      }
    };

    const size = () => {
      const r = cv.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = r.width; h = r.height;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      build();
      draw();
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - lastTick < 33) return;
      const dt = lastTick ? Math.min(0.1, (now - lastTick) / 1000) : 0;
      lastTick = now;
      t += dt;
      draw();
    };
    const start = () => { cancelAnimationFrame(raf); lastTick = 0; if (visible && !document.hidden && !reduce) raf = requestAnimationFrame(loop); };

    const ro = new ResizeObserver(size);
    ro.observe(cv);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; start(); });
    io.observe(cv);
    document.addEventListener('visibilitychange', start);
    size();
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', start); };
  }, []);

  return <canvas ref={ref} aria-hidden />;
}
