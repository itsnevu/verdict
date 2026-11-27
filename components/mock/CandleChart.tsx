'use client';
import { useEffect, useRef } from 'react';

type Candle = { o: number; h: number; l: number; c: number };

// deterministic walk so server and client agree and the chart looks the same every visit
function seed(n: number) {
  let x = 0x9e3779b9;
  const rnd = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 0xffffffff; };
  const out: Candle[] = [];
  let p = 0.0412;
  for (let i = 0; i < n; i++) {
    const o = p;
    const drift = (rnd() - 0.47) * 0.0006;
    const c = Math.max(0.035, o + drift);
    const h = Math.max(o, c) + rnd() * 0.00025;
    const l = Math.min(o, c) - rnd() * 0.00025;
    out.push({ o, h, l, c });
    p = c;
  }
  return { out, rnd };
}

const MARKS = [{ at: 0.32, s: 58 }, { at: 0.58, s: 56 }, { at: 0.84, s: 55 }];

/** Candles on canvas, redrawn with rAF only while visible. Decorative. */
export default function CandleChart() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext('2d')!;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const N = 64;
    const { out: data, rnd } = seed(N);
    let target = data[N - 1].c;
    let w = 0, h = 0, dpr = 1, raf = 0, visible = false, lastTick = 0, lastCandle = 0;

    const size = () => {
      const r = cv.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = r.width; h = r.height;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    };

    const draw = () => {
      if (!w || !h) return;
      ctx.clearRect(0, 0, w, h);
      const padR = 64, padT = 16, padB = 30;
      const cw = w - padR;
      let lo = Infinity, hi = -Infinity;
      for (const k of data) { lo = Math.min(lo, k.l); hi = Math.max(hi, k.h); }
      const span = (hi - lo) || 1;
      lo -= span * 0.12; hi += span * 0.12;
      const y = (v: number) => padT + (1 - (v - lo) / (hi - lo)) * (h - padT - padB);

      // dashed grid + right axis
      ctx.font = '11px "IBM Plex Mono", ui-monospace, monospace';
      ctx.textBaseline = 'middle';
      ctx.setLineDash([2, 4]);
      ctx.strokeStyle = 'rgba(255,255,255,.06)';
      ctx.lineWidth = 1;
      for (let i = 0; i <= 5; i++) {
        const v = lo + ((hi - lo) * i) / 5;
        const yy = Math.round(y(v)) + 0.5;
        ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(cw, yy); ctx.stroke();
        ctx.fillStyle = 'rgba(174,179,186,.7)';
        ctx.fillText(`$${v.toFixed(4)}`, cw + 8, yy);
      }
      ctx.setLineDash([]);

      // candles
      const step = cw / N;
      const bw = Math.max(2, step * 0.56);
      data.forEach((k, i) => {
        const x = i * step + step / 2;
        const up = k.c >= k.o;
        ctx.strokeStyle = ctx.fillStyle = up ? '#2FE3AC' : '#F23645';
        ctx.globalAlpha = 0.9;
        ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, y(k.h)); ctx.lineTo(Math.round(x) + 0.5, y(k.l)); ctx.stroke();
        const top = y(Math.max(k.o, k.c)), bot = y(Math.min(k.o, k.c));
        ctx.fillRect(x - bw / 2, top, bw, Math.max(1, bot - top));
      });
      ctx.globalAlpha = 1;

      // rating bubbles: where the agent scanned
      MARKS.forEach((m) => {
        const i = Math.floor(m.at * (N - 1));
        const k = data[i];
        const x = i * step + step / 2, yy = y(k.h) - 18;
        ctx.fillStyle = '#11151A'; ctx.strokeStyle = 'rgba(156, 123, 255,.8)';
        ctx.beginPath(); ctx.arc(x, yy, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#FCFCFC'; ctx.textAlign = 'center';
        ctx.font = '500 10px "IBM Plex Mono", ui-monospace, monospace';
        ctx.fillText(String(m.s), x, yy + 0.5);
        ctx.textAlign = 'start';
      });

      // last price line + badge
      const last = data[N - 1].c;
      const ly = Math.round(y(last)) + 0.5;
      ctx.setLineDash([3, 3]); ctx.strokeStyle = 'rgba(156, 123, 255,.7)';
      ctx.beginPath(); ctx.moveTo(0, ly); ctx.lineTo(cw, ly); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#9C7BFF';
      const bx = cw + 2, bh = 18;
      ctx.beginPath(); ctx.roundRect(bx, ly - bh / 2, padR - 6, bh, 4); ctx.fill();
      ctx.fillStyle = '#08090A'; ctx.font = '500 11px "IBM Plex Mono", ui-monospace, monospace';
      ctx.fillText(`$${last.toFixed(4)}`, bx + 5, ly + 0.5);
    };

    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (t - lastTick < 33) return; // ~30 fps is plenty for a mock
      lastTick = t;
      const k = data[N - 1];
      if (t - lastCandle > 2600) {
        lastCandle = t;
        data.shift();
        data.push({ o: k.c, h: k.c, l: k.c, c: k.c });
        target = Math.max(0.035, k.c + (rnd() - 0.47) * 0.0006);
      } else if (rnd() < 0.08) {
        target = Math.max(0.035, k.o + (rnd() - 0.47) * 0.0006);
      }
      const cur = data[N - 1];
      cur.c += (target - cur.c) * 0.12;
      cur.h = Math.max(cur.h, cur.c); cur.l = Math.min(cur.l, cur.c);
      draw();
    };

    const ro = new ResizeObserver(size);
    ro.observe(cv);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting && !reduce;
      cancelAnimationFrame(raf);
      if (visible) raf = requestAnimationFrame(loop);
    });
    io.observe(cv);
    const vis = () => { cancelAnimationFrame(raf); if (!document.hidden && visible) raf = requestAnimationFrame(loop); };
    document.addEventListener('visibilitychange', vis);
    size();
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', vis); };
  }, []);

  return <canvas ref={ref} aria-hidden />;
}
