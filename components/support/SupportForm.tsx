'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, Loader2, Send, Wallet } from 'lucide-react';
import { Mark } from '../Logo';
import { siteHref } from '@/lib/site-data';
import type { Ticket } from '@/app/api/quarn/support/route';

const KINDS = [
  { id: 'bug', label: 'Problem' },
  { id: 'feedback', label: 'Feedback' },
  { id: 'question', label: 'Question' },
  { id: 'other', label: 'Other' },
] as const;
type Draft = { kind: string; subject: string; body: string; token: string; contact: string };
const EMPTY: Draft = { kind: 'bug', subject: '', body: '', token: '', contact: '' };
const KEY = 'quarn-support-draft';

// the draft survives the trip to /login and back (browser storage can be off: then it is simply not kept)
const loadDraft = (): Draft | null => { try { const v = localStorage.getItem(KEY); return v ? { ...EMPTY, ...JSON.parse(v) } : null; } catch { return null; } };
const saveDraft = (d: Draft) => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch {} };
const dropDraft = () => { try { localStorage.removeItem(KEY); } catch {} };

const when = (ms: number) => new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/**
 * Anyone can open the page and write; sending needs a wallet sign-in. Without one, the draft is kept,
 * the visitor signs in (which makes their account) and comes back here with the draft filled in.
 */
export default function SupportForm() {
  const [d, setD] = useState<Draft>(EMPTY);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState<number | null>(null);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [owner, setOwner] = useState(false);

  const loadTickets = async () => {
    const r = await fetch('/api/quarn/support', { cache: 'no-store' });
    if (r.status === 401 || r.status === 403) { setSignedIn(false); return; }
    const j = (await r.json().catch(() => ({}))) as { data?: { owner: boolean; tickets: Ticket[] } };
    if (j.data) { setSignedIn(true); setOwner(j.data.owner); setTickets(j.data.tickets); }
  };
  useEffect(() => { const k = loadDraft(); if (k) setD(k); void loadTickets(); }, []);

  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const next = { ...d, [k]: e.target.value }; setD(next); saveDraft(next);
  };

  async function send(e: React.FormEvent) {
    e.preventDefault(); setErr(null);
    if (d.subject.trim().length < 3) { setErr('Add a short subject.'); return; }
    if (d.body.trim().length < 10) { setErr('Tell us a bit more (at least 10 characters).'); return; }
    saveDraft(d);
    if (signedIn === false) { location.assign('/login?next=/support'); return; }
    setBusy(true);
    try {
      const r = await fetch('/api/quarn/support', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d) });
      if (r.status === 401) { location.assign('/login?next=/support'); return; }
      const j = (await r.json().catch(() => ({}))) as { data?: { id: number }; error?: { message: string } };
      if (!r.ok || !j.data) { setErr(j.error?.message ?? 'Could not send. Try again.'); return; }
      dropDraft(); setD(EMPTY); setSent(j.data.id); void loadTickets();
    } catch { setErr('Could not send. Check your connection and try again.'); }
    finally { setBusy(false); }
  }

  async function setStatus(t: Ticket, status: 'open' | 'closed') {
    await fetch('/api/quarn/support', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: t.id, status }) });
    void loadTickets();
  }

  return (
    <div className="sp">
      <Link href={siteHref('/')} className="auth-mark" aria-label="Quarn home"><Mark size={36} /></Link>
      <div>
        <h1 className="auth-h">Support</h1>
        <p className="auth-sub">Hit a problem or have an idea? Tell us. We read every ticket.</p>
      </div>

      {sent !== null ? (
        <div className="sp-done" role="status">
          <Check aria-hidden /><div><b>Ticket #{sent} sent</b><span>Thanks. We will look at it soon.</span></div>
          <button type="button" className="auth-link" onClick={() => setSent(null)}>Send another</button>
        </div>
      ) : (
        <form className="sp-form" onSubmit={send}>
          <div className="sp-kinds" role="radiogroup" aria-label="Type">
            {KINDS.map((k) => (
              <button key={k.id} type="button" role="radio" aria-checked={d.kind === k.id} className={d.kind === k.id ? 'on' : ''}
                onClick={() => { const n = { ...d, kind: k.id }; setD(n); saveDraft(n); }}>{k.label}</button>
            ))}
          </div>
          <label className="sp-l">Subject<input value={d.subject} onChange={set('subject')} maxLength={120} placeholder="e.g. Scan shows the wrong liquidity" /></label>
          <label className="sp-l">What happened?<textarea value={d.body} onChange={set('body')} maxLength={4000} rows={6} placeholder="What you did, what you expected, what you got." /></label>
          <label className="sp-l"><span>Token address <small>optional</small></span><input value={d.token} onChange={set('token')} maxLength={42} placeholder="0x…" spellCheck={false} /></label>
          <label className="sp-l"><span>How to reach you <small>optional</small></span><input value={d.contact} onChange={set('contact')} maxLength={120} placeholder="Telegram or X handle" /></label>
          <button type="submit" className="auth-btn primary" disabled={busy} aria-busy={busy}>
            {busy ? <Loader2 className="auth-spin" aria-hidden /> : signedIn === false ? <Wallet aria-hidden /> : <Send aria-hidden />}
            {busy ? 'Sending…' : signedIn === false ? 'Sign in with wallet to send' : 'Send ticket'}
          </button>
          {signedIn === false && <p className="auth-sub sp-note">Your message is kept while you sign in. Signing in is free and makes your Quarn account.</p>}
          {err && <p className="auth-err" role="alert">{err}</p>}
        </form>
      )}

      {signedIn && tickets.length > 0 && (
        <section className="sp-list" aria-label={owner ? 'All tickets' : 'Your tickets'}>
          <h2>{owner ? `All tickets (${tickets.filter((t) => t.status === 'open').length} open)` : 'Your tickets'}</h2>
          {tickets.map((t) => (
            <article key={t.id} className={`sp-t ${t.status}`}>
              <header><span className="sp-kind">{KINDS.find((k) => k.id === t.kind)?.label ?? t.kind}</span><b>#{t.id} {t.subject}</b><span className="sp-st">{t.status}</span></header>
              <p>{t.body}</p>
              <footer>
                <span>{when(t.createdAt)}</span>
                {owner && <span title={t.wallet}>{short(t.wallet)}</span>}
                {t.token && <span title={t.token}>token {short(t.token)}</span>}
                {owner && t.contact && <span>{t.contact}</span>}
                {owner && <button type="button" className="auth-link" onClick={() => setStatus(t, t.status === 'open' ? 'closed' : 'open')}>{t.status === 'open' ? 'Close' : 'Reopen'}</button>}
              </footer>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
