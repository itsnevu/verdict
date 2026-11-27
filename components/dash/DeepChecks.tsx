'use client';
import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { tool } from './api';
import { tryLive } from '@/lib/site-data';

type Result = { key: string; label: string; target: string; brief?: string | null; facts: [string, string][]; error?: string };

/** Top-level scalar fields of a skill's data, for a compact readout (same reading as the landing's Try live). */
function facts(d: unknown): [string, string][] {
  if (!d || typeof d !== 'object') return [];
  return Object.entries(d as Record<string, unknown>)
    .filter(([, v]) => (v !== null && ['string', 'number', 'boolean'].includes(typeof v)) || (Array.isArray(v) && v.length > 0))
    .slice(0, 8)
    .map(([k, v]) => [k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' '), Array.isArray(v) ? (v.every((x) => typeof x === 'string') ? (v as string[]).slice(0, 3).join(' · ') : `${v.length} items`) : String(v)]);
}

const ADDR = /^0x[0-9a-fA-F]{40}$/;
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const TOKEN = tryLive.skills.filter((s) => s.for === 'token' || s.for === 'any');
const WALLET = tryLive.skills.filter((s) => s.for === 'wallet' || s.for === 'any');

/**
 * The landing's "Go deeper" checks inside the dashboard: token checks run on the open token,
 * wallet checks on any wallet (yours by default). Read-only tools; results are cached server-side.
 */
export default function DeepChecks({ token, sym, me }: { token: string; sym: string; me: string | null }) {
  const [wallet, setWallet] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [res, setRes] = useState<Result | null>(null);
  const w = (wallet.trim() || me || '').toLowerCase();

  const run = async (k: string, label: string, target: string, kind: 'token' | 'wallet' | 'any') => {
    if (!ADDR.test(target)) { setRes({ key: k, label, target, facts: [], error: 'Paste a full 0x address (40 hex characters).' }); return; }
    setBusy(`${k}:${target}`);
    const args = kind === 'wallet' ? { wallet: target } : { address: target };
    const r = await tool<unknown>(k, args);
    setRes(r.error ? { key: k, label, target, facts: [], error: r.error.message } : { key: k, label, target, brief: r.brief, facts: facts(r.data) });
    setBusy(null);
  };

  return (
    <div className="db-dc">
      <div className="db-dc-group">
        <span className="db-dc-h">This token <b>{sym}</b></span>
        <div className="db-dc-chips">
          {TOKEN.map((s) => (
            <button key={s.k} type="button" disabled={!!busy} onClick={() => run(s.k, s.l, token, s.for as 'token' | 'any')}>
              {busy === `${s.k}:${token}` ? <Loader2 className="db-spin" aria-hidden /> : null}{s.l}
            </button>
          ))}
        </div>
      </div>
      <div className="db-dc-group">
        <label className="db-dc-h" htmlFor="dc-wallet">Any wallet</label>
        <div className="db-dc-wallet">
          <input id="dc-wallet" value={wallet} onChange={(e) => setWallet(e.target.value)} placeholder={me ? `${short(me)} (you) · or paste 0x…` : 'Paste a wallet 0x…'} spellCheck={false} autoComplete="off" />
        </div>
        <div className="db-dc-chips">
          {WALLET.map((s) => (
            <button key={s.k} type="button" disabled={!!busy || !w} onClick={() => run(s.k, s.l, w, s.for as 'wallet' | 'any')}>
              {busy === `${s.k}:${w}` ? <Loader2 className="db-spin" aria-hidden /> : null}{s.l}
            </button>
          ))}
        </div>
      </div>

      <div className="db-dc-out" aria-live="polite">
        {!res && !busy && <p className="db-empty">Pick a check. Token checks run on {sym}; wallet checks on {wallet.trim() ? 'the pasted wallet' : 'your wallet'}.</p>}
        {busy && !res && <p className="db-empty">Reading {brandless(busy)}…</p>}
        {res && (
          <div className="db-dc-res">
            <p className="db-dc-title"><b>{res.label}</b> <span>{short(res.target)}</span></p>
            {res.error ? <p className="db-empty err">{res.error}</p> : <>
              {res.brief && <p className="db-dc-brief">{res.brief}</p>}
              {res.facts.length > 0 && <dl className="db-dc-facts">{res.facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
              {!res.brief && !res.facts.length && <p className="db-empty">No details returned.</p>}
            </>}
          </div>
        )}
      </div>
    </div>
  );
}

const brandless = (busyKey: string) => tryLive.skills.find((s) => busyKey.startsWith(`${s.k}:`))?.l.toLowerCase() ?? 'the chain';
