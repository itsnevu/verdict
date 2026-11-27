'use client';
import { useEffect, useRef, useState } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import { tool } from './api';

type Verdict = 'GO' | 'CAUTION' | 'NO';
type Pre = { verdict: Verdict; stops: string[]; cautions: string[]; unknown: string[] };
// one result per token for this page view, shared by every row and the token header
const memo = new Map<string, { at: number; v: Pre | { error: string } }>();

/**
 * One-click preflight from a launch row: rating, contract, observed tax, pullable liquidity and bundled launch
 * wallets merged into GO / CAUTION / NO. The answer stays on the row as a chip; hover or focus it for the reasons.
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
    const r = await tool<Pre>('quarn_preflight', { address: key });
    const v = r.data ? r.data : { error: r.error?.code === 'RATE_LIMITED' ? 'Busy, try again in a minute' : r.error?.message ?? 'Check failed' };
    memo.set(key, { at: Date.now(), v });
    setState(v); setOpen(true);
  };

  const done = state && state !== 'busy' && !('error' in state) ? state : null;
  const why = done ? (done.verdict === 'NO' ? done.stops : done.cautions.length ? done.cautions : done.unknown) : [];
  return (
    <span ref={box} className="qc" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <button type="button" className={`qc-btn ${done ? `v-${done.verdict.toLowerCase()}` : ''}`} onClick={run} aria-expanded={open} aria-busy={state === 'busy'}
        title={done ? `${done.verdict}: click for the reasons` : 'One-click check: rating, contract, tax, liquidity, bundlers'}>
        {state === 'busy' ? <Loader2 aria-hidden className="db-spin" /> : !done ? <ShieldCheck aria-hidden /> : null}
        {done ? done.verdict : state === 'busy' ? (compact ? '' : 'Checking') : state && 'error' in state ? 'Retry' : compact ? 'Check' : 'Quick check'}
      </button>
      {open && (done || (state && state !== 'busy' && 'error' in state)) && (
        <span className="qc-pop" role="dialog" aria-label="Quick check result">
          {done ? <>
            <b className={`v-${done.verdict.toLowerCase()}`}>{done.verdict === 'GO' ? 'GO: no red flags found' : done.verdict === 'CAUTION' ? 'CAUTION: buy small, watch it' : 'NO: do not buy'}</b>
            {why.length ? <ul>{why.slice(0, 5).map((x) => <li key={x}>{x}</li>)}</ul> : <span className="qc-note">Rating, contract, tax, liquidity and launch wallets all checked.</span>}
            {done.verdict !== 'NO' && done.unknown.length > 0 && done.cautions.length > 0 && <span className="qc-note">Could not check: {done.unknown.join('; ')}</span>}
          </> : <span className="qc-note">{(state as { error: string }).error}</span>}
        </span>
      )}
    </span>
  );
}
