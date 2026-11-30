'use client';
import type { Marks } from '@/lib/marks';
import { useEffect, useRef, useState } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import { q, tool } from './api';

type Verdict = 'GO' | 'CAUTION' | 'NO';
type Line = { check: string; status: 'ok' | 'warn' | 'stop' | 'unknown'; text: string };
type Pre = { verdict: Verdict; stops: string[]; cautions: string[]; unknown: string[]; lines?: Line[] };
type Dev = Pick<NonNullable<Marks['dev']>, 'address' | 'holdsPct' | 'tokensBought' | 'tokensSold'> | null;
const pct = (v: number) => (v >= 10 ? `${Math.round(v)}%` : v >= 0.01 ? `${v.toFixed(2)}%` : '0%');
/** One plain line on whether the creator has sold (its trades against pools, from the chart markers). */
export function devLine(dev: Dev | undefined): Line {
  if (!dev) return { check: 'dev', status: 'unknown', text: 'Dev: launch wallet not found' };
  const held = dev.holdsPct ?? null;
  if (dev.tokensSold <= 0) return { check: 'dev', status: 'ok', text: `Dev: hasn't sold${held !== null ? `, holds ${pct(held)} of supply` : ''}` };
  if (held !== null && held < 0.01) return { check: 'dev', status: 'warn', text: 'Dev sold, holds 0% of supply now' };
  return { check: 'dev', status: 'warn', text: `Dev sold some${held !== null ? `, still holds ${pct(held)} of supply` : ''}` };
}
// one result per token for this page view, shared by every row and the token header
const memo = new Map<string, { at: number; v: Pre | { error: string } }>();
const MARK: Record<Line['status'], string> = { ok: '✓', warn: '!', stop: '✕', unknown: '–' };
const HEAD: Record<Verdict, string> = { GO: 'No red flags found', CAUTION: 'Some risks found', NO: 'Red flag found' };

/**
 * One-click preflight from a launch row: rating, contract, observed tax, pullable liquidity and bundled launch
 * wallets merged into GO / CAUTION / NO, with one line of data per check. Information, not advice.
 */
export default function QuickCheck({ token, compact = false }: { token: string; compact?: boolean }) {
  const key = token.toLowerCase();
  const [state, setState] = useState<Pre | { error: string } | 'busy' | null>(() => { const h = memo.get(key); return h && Date.now() - h.at < 120_000 ? h.v : null; });
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

  const run = async (e: React.MouseEvent) => {
    e.stopPropagation(); e.preventDefault();
    if (state === 'busy') return;
    if (state && !('error' in state)) { setOpen((o) => !o); return; }
    setState('busy');
    // the dev line comes from the chart markers (cached server-side), fetched alongside the preflight
    const marks = Promise.race([q<{ dev: Dev }>(`/marks/${key}`), new Promise<{ data?: undefined }>((ok) => setTimeout(() => ok({}), 4000))]); // never holds the verdict up
    const [r, m] = await Promise.all([tool<Pre>('quarn_preflight', { address: key }), marks]);
    const v = r.data ? { ...r.data, lines: [...(r.data.lines ?? []), ...(m.data ? [devLine(m.data.dev)] : [])] } : { error: r.error?.code === 'RATE_LIMITED' ? 'Busy, try again in a minute' : r.error?.message ?? 'Check failed' };
    memo.set(key, { at: Date.now(), v });
    setState(v); setOpen(true);
  };

  const done = state && state !== 'busy' && !('error' in state) ? state : null;
  // older API answers have no lines: fall back to the reason lists
  const lines: Line[] = done ? done.lines ?? [...done.stops.map((t) => ({ check: t, status: 'stop' as const, text: t })), ...done.cautions.map((t) => ({ check: t, status: 'warn' as const, text: t })), ...done.unknown.map((t) => ({ check: t, status: 'unknown' as const, text: t }))] : [];
  return (
    <span ref={box} className="qc" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <button type="button" className={`qc-btn ${done ? `v-${done.verdict.toLowerCase()}` : ''}`} onClick={run} aria-expanded={open} aria-busy={state === 'busy'}
        title={done ? `${done.verdict}: click for the data` : 'One-click check: rating, contract, tax, liquidity, launch wallets'}>
        {state === 'busy' ? <Loader2 aria-hidden className="db-spin" /> : !done ? <ShieldCheck aria-hidden /> : null}
        {done ? done.verdict : state === 'busy' ? (compact ? '' : 'Checking') : state && 'error' in state ? 'Retry' : compact ? 'Check' : 'Quick check'}
      </button>
      {open && (done || (state && state !== 'busy' && 'error' in state)) && (
        <span className="qc-pop" role="dialog" aria-label="Check result">
          {done ? <>
            <span className="qc-head"><b className={`v-${done.verdict.toLowerCase()}`}>{done.verdict}</b><span>{HEAD[done.verdict]}</span></span>
            <ul className="qc-lines">
              {lines.map((l) => <li key={l.check + l.text} className={`s-${l.status}`}><i aria-hidden>{MARK[l.status]}</i>{l.text}</li>)}
            </ul>
            <span className="qc-note">Onchain + DexScreener, just now. NFA: information, not financial advice.</span>
          </> : <span className="qc-note">{(state as { error: string }).error}</span>}
        </span>
      )}
    </span>
  );
}
