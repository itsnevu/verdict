'use client';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import BrandLogo from '../BrandLogos';
import ChainLogo, { CHAINS } from '../ChainLogos';
import { brand } from '@/lib/site-data';

type Chain = { key: string; name: string; live: boolean; logo: React.ReactNode };

const NAMES: Record<string, string> = { robinhood: 'Robinhood', solana: 'Solana', ethereum: 'Ethereum', bnb: 'BNB Chain', base: 'Base' };
/** Elysium is the only live chain; the rest are listed so people see what is coming, and cannot be picked yet. */
const LIST: Chain[] = [
  { key: 'elysium', name: brand.chain, live: true, logo: <BrandLogo name="elysium" size={13} /> },
  // eslint-disable-next-line @next/next/no-img-element
  { key: 'hyperliquid', name: 'Hyperliquid', live: false, logo: <img src="/chains/hype.png" alt="" width={13} height={13} className="chain-img" /> },
  ...CHAINS.map((c) => ({ key: c, name: NAMES[c] ?? c, live: false, logo: <ChainLogo name={c} size={13} /> })),
];
export const LIVE_CHAINS = LIST.filter((c) => c.live).map((c) => c.key);
const LIVE = LIVE_CHAINS;

/**
 * Compact chain picker with bulk select: one button showing the selection, a menu with a checkbox per chain and
 * "All live chains". Chains that are not live yet are shown with Soon and cannot be ticked. At least one chain always
 * stays selected. The selection is owned by the dashboard, so the sidebar and header pickers always agree.
 * `side` lays the menu out under the button for the sidebar; the header opens it to the right.
 */
export default function ChainPicker({ sel, onChange, side = false }: { sel: string[]; onChange: (s: string[]) => void; side?: boolean }) {
  const setSel = (f: string[] | ((s: string[]) => string[])) => onChange(typeof f === 'function' ? f(sel) : f);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', out); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc); };
  }, [open]);

  const allLive = LIVE.every((k) => sel.includes(k));
  const toggle = (k: string) => setSel((s) => (s.includes(k) ? (s.length > 1 ? s.filter((x) => x !== k) : s) : [...s, k]));
  const first = LIST.find((c) => sel.includes(c.key))!;
  const soon = LIST.length - LIVE.length;

  return (
    <div className={`db-cpick ${side ? 'side' : ''}`} ref={ref}>
      <button type="button" className="db-cpick-btn" onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open} aria-label={`Chains: ${sel.length} selected`}>
        {first.logo}<span>{sel.length === 1 ? first.name : `${sel.length} chains`}</span>
        {side && <small>{LIVE.length} live · {soon} soon</small>}
        <ChevronDown className="cv" aria-hidden />
      </button>
      {open && (
        <div className="db-cpick-menu" role="listbox" aria-multiselectable="true" aria-label="Chains">
          <label className="bulk">
            <input type="checkbox" checked={allLive} disabled={allLive && LIVE.length === sel.length} onChange={() => setSel(allLive ? [LIVE[0]!] : [...new Set([...sel, ...LIVE])])} />
            <span>All live chains</span><small>{LIVE.length} live</small>
          </label>
          <ul>
            {LIST.map((c) => {
              const on = sel.includes(c.key);
              const locked = on && sel.length === 1;
              return (
                <li key={c.key} role="option" aria-selected={on} aria-disabled={!c.live}>
                  <label className={`${on ? 'on' : ''} ${c.live ? '' : 'off'}`} title={!c.live ? `${c.name} is coming soon` : locked ? 'At least one chain stays selected' : undefined}>
                    <input type="checkbox" checked={on} disabled={!c.live || locked} onChange={() => toggle(c.key)} />
                    {c.logo}<span>{c.name}</span>
                    {!c.live && <span className="auth-soon">Soon</span>}
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
