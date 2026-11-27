'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, Copy, KeyRound, Trash2 } from 'lucide-react';
import { Mark } from '../Logo';
import Badge from '../ui/Badge';
import { q } from './api';
import { docsHref, urls } from '@/lib/site-data';

type Key = { id: string; label: string; prefix: string; scopes: string[]; createdAt: string; revokedAt: string | null };

/** Create and revoke the account's API keys. Keys can read, watch and use the registry; never attest. */
export default function Keys() {
  const [keys, setKeys] = useState<Key[] | null>(null);
  const [label, setLabel] = useState('');
  const [fresh, setFresh] = useState<{ key: string; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await q<Key[]>('/me/keys');
    if (r.data) setKeys(r.data); else setError(r.error?.message ?? 'Could not load keys');
  }, []);
  useEffect(() => { load(); }, [load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    const r = await q<Key & { key: string }>('/me/keys', { method: 'POST', body: JSON.stringify({ label: label.trim() || undefined }) });
    setBusy(false);
    if (r.data) { setFresh({ key: r.data.key, label: r.data.label }); setLabel(''); load(); }
    else setError(r.error?.message ?? 'Could not create a key');
  }

  async function revoke(k: Key) {
    if (!confirm(`Revoke "${k.label}"? Agents using it stop working immediately.`)) return;
    const r = await q(`/me/keys/${k.id}`, { method: 'DELETE' });
    if (r.error) setError(r.error.message); else load();
  }

  const copy = (text: string, id: string) => { navigator.clipboard?.writeText(text); setCopied(id); setTimeout(() => setCopied(null), 1400); };
  const mcp = `${(urls.site || 'https://quarn.xyz').replace(/\/$/, '')}/mcp`;
  const cmd = fresh ? `claude mcp add --transport http quarn ${mcp} --header "Authorization: Bearer ${fresh.key}"` : '';
  const live = keys?.filter((k) => !k.revokedAt) ?? [];
  const old = keys?.filter((k) => k.revokedAt) ?? [];

  return (
    <div className="kp">
      <header className="kp-top">
        <Link href="/app" className="cm-logo"><Mark size={18} /> Quarn</Link>
        <Link href="/app" className="kp-back"><ArrowLeft aria-hidden /> Dashboard</Link>
      </header>
      <main id="main" className="kp-main">
        <div>
          <h1 className="kp-h">API keys</h1>
          <p className="kp-sub">Give one to your agent so it can scan, watch tokens and use the registry under your account. Keys never attest onchain and never sign anything. <a href={docsHref('/keys')}>How keys work</a></p>
        </div>

        {fresh && (
          <section className="kp-fresh" aria-live="polite">
            <p><b>{fresh.label}</b> is ready. Copy it now: it is shown only once.</p>
            <div className="kp-code"><code>{fresh.key}</code><button type="button" onClick={() => copy(fresh.key, 'key')}>{copied === 'key' ? <Check aria-hidden /> : <Copy aria-hidden />}{copied === 'key' ? 'Copied' : 'Copy'}</button></div>
            <p className="kp-small">Claude Code, in your project folder:</p>
            <div className="kp-code"><code>{cmd}</code><button type="button" onClick={() => copy(cmd, 'cmd')}>{copied === 'cmd' ? <Check aria-hidden /> : <Copy aria-hidden />}{copied === 'cmd' ? 'Copied' : 'Copy'}</button></div>
            <p className="kp-small">Other agents: <a href={docsHref('/connect')}>connect guide</a>.</p>
            <button type="button" className="kp-done" onClick={() => setFresh(null)}>I saved it</button>
          </section>
        )}

        <form className="kp-new" onSubmit={create}>
          <label className="auth-field kp-field"><KeyRound aria-hidden /><span className="sr-only">Key name</span><input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Name, e.g. Claude on laptop" maxLength={60} /></label>
          <button type="submit" className="auth-btn primary" disabled={busy}>{busy ? 'Creating…' : 'Create key'}</button>
        </form>
        {error && <p className="auth-err" role="alert">{error}</p>}

        <section aria-label="Your keys" className="kp-list">
          {keys === null ? <p className="kp-small">Loading…</p> : !live.length ? <p className="kp-small">No live keys yet.</p> : live.map((k) => (
            <div key={k.id} className="kp-row">
              <div><b>{k.label}</b><small><code>{k.prefix}…</code> · created {k.createdAt.slice(0, 10)}</small></div>
              <div className="kp-scopes">{k.scopes.map((s) => <Badge key={s} size="sm" tone="neutral">{s}</Badge>)}</div>
              <button type="button" className="kp-rev" onClick={() => revoke(k)} aria-label={`Revoke ${k.label}`}><Trash2 aria-hidden /> Revoke</button>
            </div>
          ))}
          {old.length > 0 && <p className="kp-small">{old.length} revoked key{old.length === 1 ? '' : 's'} hidden.</p>}
        </section>
      </main>
    </div>
  );
}
