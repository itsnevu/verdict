'use client';
import { useEffect, useRef } from 'react';

type Props = {
  /** element whose CSS variable is changed (the dashboard root) */
  root: React.RefObject<HTMLElement | null>;
  /** CSS variable to set, e.g. --side-w */
  name: string;
  axis: 'x' | 'y';
  /** +1 grows when dragging right/down, -1 grows when dragging left/up */
  dir: 1 | -1;
  min: number;
  /** max in px, or a function of the viewport for limits like "65% of the screen" */
  max: number | (() => number);
  initial: number;
  /** 'px' (default) or '%' of the parent element's width */
  unit?: 'px' | '%';
  label: string;
  className?: string;
};

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Drag handle that resizes one dashboard area within limits; remembered per browser, double-click resets. */
export default function Resizer({ root, name, axis, dir, min, max, initial, unit = 'px', label, className }: Props) {
  const handle = useRef<HTMLDivElement>(null);
  const key = `quarn.size${name}`;
  const maxOf = () => (typeof max === 'function' ? max() : max);
  const apply = (v: number) => { const c = clamp(v, min, maxOf()); root.current?.style.setProperty(name, `${c}${unit}`); return c; };
  const read = () => { const s = root.current?.style.getPropertyValue(name); return s ? parseFloat(s) : initial; };
  const save = (v: number) => { try { localStorage.setItem(key, String(v)); } catch { /* private mode */ } };

  useEffect(() => {
    let v = initial;
    try { const s = localStorage.getItem(key); if (s) v = Number(s); } catch { /* ignore */ }
    if (Number.isFinite(v) && v !== initial) apply(v);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onDown = (e: React.PointerEvent) => {
    e.preventDefault();
    const start = read();
    const p0 = axis === 'x' ? e.clientX : e.clientY;
    const parentW = handle.current?.parentElement?.getBoundingClientRect().width ?? 1;
    document.body.classList.add(axis === 'x' ? 'db-resizing-x' : 'db-resizing-y');
    let last = start;
    const move = (ev: PointerEvent) => {
      const d = ((axis === 'x' ? ev.clientX : ev.clientY) - p0) * dir;
      last = apply(start + (unit === '%' ? (d / parentW) * 100 : d));
    };
    const up = () => {
      document.body.classList.remove('db-resizing-x', 'db-resizing-y');
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      save(last);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const onKey = (e: React.KeyboardEvent) => {
    const step = unit === '%' ? 2 : 16;
    const grow = axis === 'x' ? (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0) : (e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0);
    if (!grow) return;
    e.preventDefault();
    save(apply(read() + grow * dir * step));
  };
  const reset = () => { root.current?.style.removeProperty(name); try { localStorage.removeItem(key); } catch { /* ignore */ } };

  return (
    <div
      ref={handle}
      className={`db-rz db-rz-${axis} ${className ?? ''}`}
      role="separator"
      aria-orientation={axis === 'x' ? 'vertical' : 'horizontal'}
      aria-label={`${label}: drag to resize, double-click to reset`}
      title={`Drag to resize · double-click to reset`}
      tabIndex={0}
      onPointerDown={onDown}
      onDoubleClick={reset}
      onKeyDown={onKey}
    />
  );
}
