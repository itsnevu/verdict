'use client';
import { useEffect, useRef } from 'react';

export type Point = { ts: string; score: number | null; label: string | null };

const BANDS = [
  { from: 75, to: 100, color: 'rgba(47, 227, 172, .055)', name: 'HEALTHY' },
  { from: 55, to: 75, color: 'rgba(156, 123, 255, .05)', name: 'WATCH' },
  { from: 35, to: 55, color: 'rgba(255, 170, 70, .045)', name: 'DECAYING' },
  { from: 0, to: 35, color: 'rgba(255, 92, 92, .045)', name: 'COLLAPSING' },
];

/**
 * Stored rating history, drawn as a line over the label bands. Ratings, not prices:
 * every point is one evaluation the engine stored (a scan, or a watch tick).
 */
export default function ScoreChart({ points, hours }: { points: Point[]; hours: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const draw = () => {
      const { width: w, height: h } = cv.getBoundingClientRect();
      if (!w || !h) return;
      const dpr = Math.min(2, devicePixelRatio || 1);
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      const g = cv.getContext('2d')!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const padL = 12, padR = 44, padT = 16, padB = 34;
      const cw = w - padL - padR, ch = h - padT - padB;
      const y = (s: number) => padT + ch * (1 - s / 100);
      const end = Date.now(), start = end - hours * 3_600_000;
      const x = (t: number) => padL + cw * Math.min(1, Math.max(0, (t - start) / (end - start)));

      for (const b of BANDS) { g.fillStyle = b.color; g.fillRect(padL, y(b.to), cw, y(b.from) - y(b.to)); }
      g.font = '500 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      g.textBaseline = 'middle';
      for (const v of [35, 55, 75]) {
        g.strokeStyle = 'rgba(255,255,255,.07)'; g.setLineDash([3, 4]);
        g.beginPath(); g.moveTo(padL, y(v) + .5); g.lineTo(padL + cw, y(v) + .5); g.stroke();
        g.setLineDash([]); g.fillStyle = 'rgba(255,255,255,.38)'; g.fillText(String(v), padL + cw + 10, y(v));
      }
      // time ticks
      g.fillStyle = 'rgba(255,255,255,.38)'; g.textBaseline = 'alphabetic';
      for (let i = 0; i <= 4; i++) {
        const t = start + ((end - start) * i) / 4;
        const d = new Date(t);
        const s = hours <= 24 ? d.toISOString().slice(11, 16) : d.toISOString().slice(5, 10);
        const tx = x(t);
        g.textAlign = i === 0 ? 'left' : i === 4 ? 'right' : 'center';
        g.fillText(s, tx, h - 12);
      }
      g.textAlign = 'left';

      const pts = points.filter((p) => p.score !== null).map((p) => ({ px: x(Date.parse(p.ts)), py: y(p.score!) }));
      if (!pts.length) return;
      // area
      const grad = g.createLinearGradient(0, padT, 0, padT + ch);
      grad.addColorStop(0, 'rgba(156,123,255,.22)'); grad.addColorStop(1, 'rgba(156,123,255,0)');
      g.beginPath(); g.moveTo(pts[0].px, padT + ch);
      for (const p of pts) g.lineTo(p.px, p.py);
      g.lineTo(pts[pts.length - 1].px, padT + ch); g.closePath(); g.fillStyle = grad; g.fill();
      // line (stepped: a rating holds until the next one)
      g.beginPath(); g.moveTo(pts[0].px, pts[0].py);
      for (let i = 1; i < pts.length; i++) { g.lineTo(pts[i].px, pts[i - 1].py); g.lineTo(pts[i].px, pts[i].py); }
      g.strokeStyle = '#9C7BFF'; g.lineWidth = 1.6; g.stroke();
      for (const p of pts) { g.beginPath(); g.arc(p.px, p.py, 2.4, 0, Math.PI * 2); g.fillStyle = '#C9B8FF'; g.fill(); }
      const last = pts[pts.length - 1];
      g.beginPath(); g.arc(last.px, last.py, 6, 0, Math.PI * 2); g.fillStyle = 'rgba(156,123,255,.25)'; g.fill();
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(cv);
    return () => ro.disconnect();
  }, [points, hours]);

  return <canvas ref={ref} role="img" aria-label={`Score history, last ${hours} hours, ${points.length} stored rating${points.length === 1 ? '' : 's'}`} />;
}
