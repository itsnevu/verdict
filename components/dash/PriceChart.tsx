'use client';
import { useEffect, useRef } from 'react';

export type Candle = { t: number; o: number; h: number; l: number; c: number; v: number };

const fmt = (n: number) => (n >= 1 ? n.toFixed(n >= 100 ? 1 : 3) : n.toPrecision(3));

/** Real USD candles with volume bars and a live last-price line. Redrawn on new data or resize. */
export default function PriceChart({ candles, hours }: { candles: Candle[]; hours: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const draw = () => {
      const { width: w, height: h } = cv.getBoundingClientRect();
      if (!w || !h || !candles.length) return;
      const dpr = Math.min(2, devicePixelRatio || 1);
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      const g = cv.getContext('2d')!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const padL = 12, padR = 70, padT = 40, padB = 30, volH = 46;
      const cw = w - padL - padR, ch = h - padT - padB - volH;
      let lo = Infinity, hi = -Infinity, vmax = 0;
      for (const k of candles) { lo = Math.min(lo, k.l); hi = Math.max(hi, k.h); vmax = Math.max(vmax, k.v); }
      const pad = (hi - lo) * 0.08 || hi * 0.01;
      lo -= pad; hi += pad;
      const y = (p: number) => padT + ch * (1 - (p - lo) / (hi - lo));
      const step = cw / candles.length;
      const bw = Math.max(1.5, Math.min(9, step * 0.62));
      g.font = '500 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      g.textBaseline = 'middle';
      for (let i = 0; i <= 4; i++) {
        const p = lo + ((hi - lo) * i) / 4, yy = y(p);
        g.strokeStyle = 'rgba(255,255,255,.05)'; g.beginPath(); g.moveTo(padL, yy + .5); g.lineTo(padL + cw, yy + .5); g.stroke();
        g.fillStyle = 'rgba(255,255,255,.4)'; g.fillText(`$${fmt(p)}`, padL + cw + 8, yy);
      }
      candles.forEach((k, i) => {
        const x = padL + step * i + step / 2;
        const up = k.c >= k.o;
        const col = up ? '#2FE3AC' : '#FF5C6C';
        g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 1;
        g.beginPath(); g.moveTo(x + .5, y(k.h)); g.lineTo(x + .5, y(k.l)); g.stroke();
        const top = y(Math.max(k.o, k.c)), bot = y(Math.min(k.o, k.c));
        g.fillRect(x - bw / 2, top, bw, Math.max(1, bot - top));
        // volume
        const vh = vmax ? (k.v / vmax) * (volH - 6) : 0;
        g.globalAlpha = .28; g.fillRect(x - bw / 2, h - padB - vh, bw, vh); g.globalAlpha = 1;
      });
      // last price line + tag
      const last = candles[candles.length - 1]!;
      const ly = y(last.c);
      g.setLineDash([3, 3]); g.strokeStyle = 'rgba(156,123,255,.8)'; g.beginPath(); g.moveTo(padL, ly + .5); g.lineTo(padL + cw, ly + .5); g.stroke(); g.setLineDash([]);
      const tag = `$${fmt(last.c)}`;
      const tw = g.measureText(tag).width + 12;
      g.fillStyle = '#9C7BFF'; g.beginPath(); g.roundRect(padL + cw + 4, ly - 9, tw, 18, 4); g.fill();
      g.fillStyle = '#0D0A1A'; g.fillText(tag, padL + cw + 10, ly);
      // time axis
      g.fillStyle = 'rgba(255,255,255,.38)'; g.textBaseline = 'alphabetic';
      for (let i = 0; i <= 4; i++) {
        const k = candles[Math.min(candles.length - 1, Math.round(((candles.length - 1) * i) / 4))]!;
        const d = new Date(k.t);
        const s = hours <= 24 ? d.toISOString().slice(11, 16) : d.toISOString().slice(5, 10);
        g.textAlign = i === 0 ? 'left' : i === 4 ? 'right' : 'center';
        g.fillText(s, padL + (cw * i) / 4, h - 10);
      }
      g.textAlign = 'left';
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(cv);
    return () => ro.disconnect();
  }, [candles, hours]);
  return <canvas ref={ref} role="img" aria-label={`Price candles, ${candles.length} bars`} />;
}
