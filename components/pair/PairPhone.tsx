'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Loader2, Lock, Monitor, ScanLine } from 'lucide-react';
import { Mark } from '../Logo';
import QrScanner from './QrScanner';

type Step = 'intro' | 'scan' | 'claiming' | 'waiting' | 'signing' | 'done' | 'error';

const call = async (body: Record<string, string>) => {
  const r = await fetch('/api/quarn/auth/pair', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' });
  const j = (await r.json().catch(() => ({}))) as { data?: Record<string, string>; error?: { message?: string } };
  return { ok: r.ok, data: j.data, message: j.error?.message ?? 'Something went wrong. Try again.' };
};

/** The code inside a scanned Quarn sign-in link (…/pair#<code>), if it is one for this site. */
function codeOf(text: string): { code: string } | { error: string } {
  let u: URL;
  try { u = new URL(text.trim()); } catch { return { error: 'That QR code is not a Quarn sign-in code.' }; }
  const code = u.hash.slice(1);
  if (u.pathname !== '/pair' || !/^[A-Za-z0-9_-]{43}$/.test(code)) return { error: 'That QR code is not a Quarn sign-in code.' };
  if (u.origin !== location.origin) return { error: `That code is for ${u.host}. Open ${u.host} on this phone and scan it there.` };
  return { code };
}

/**
 * Phone: sign in with a code shown on a computer that is already signed in. The code arrives in the URL fragment
 * (camera app) or from the in-page scanner (an installed app). The computer must approve this phone by name; then
 * this phone gets its own session and opens the dashboard.
 */
export default function PairPhone() {
  const [step, setStep] = useState<Step>('intro');
  const [err, setErr] = useState<string | null>(null);
  const claim = useRef<string | null>(null);

  const run = useCallback(async (code: string) => {
    setErr(null); setStep('claiming');
    const c = await call({ op: 'claim', code }).catch(() => null);
    if (!c?.ok || !c.data?.claim) { setErr(c?.message ?? 'No connection. Check your internet and scan again.'); setStep('error'); return; }
    claim.current = c.data.claim;
    setStep('waiting');
  }, []);

  // a code in the link: take it out of the address bar and history first, then use it
  useEffect(() => {
    const code = location.hash.slice(1);
    if (!code) return;
    history.replaceState(null, '', location.pathname);
    if (/^[A-Za-z0-9_-]{43}$/.test(code)) void run(code);
    else { setErr('That link is not a complete sign-in code. Scan the QR code again.'); setStep('error'); }
  }, [run]);

  // waiting for the computer: ask every 2 s; on approval take the session (once) and open the dashboard
  useEffect(() => {
    if (step !== 'waiting' || !claim.current) return;
    let stop = false;
    let t: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const s = await call({ op: 'status', claim: claim.current! }).catch(() => null);
      if (stop) return;
      const st = s?.data?.status;
      if (st === 'approved') {
        setStep('signing');
        const r = await call({ op: 'redeem', claim: claim.current! }).catch(() => null);
        claim.current = null;
        if (r?.ok) { setStep('done'); location.replace('/app'); }
        else { setErr(r?.message ?? 'No connection. Scan a new code.'); setStep('error'); }
        return;
      }
      if (st === 'denied') { setErr('Your computer refused this sign-in.'); setStep('error'); return; }
      if (st === 'expired' || st === 'done' || (s && !s.ok && s.data === undefined && !/Too many/.test(s.message))) {
        setErr(st === 'expired' ? 'The computer did not approve in time. Show a new code there and scan again.' : s?.message ?? 'Scan a new code.');
        setStep('error'); return;
      }
      t = setTimeout(tick, 2000);
    };
    t = setTimeout(tick, 1200);
    return () => { stop = true; clearTimeout(t); };
  }, [step]);

  const scanned = useCallback((text: string) => {
    const c = codeOf(text);
    if ('error' in c) { setErr(c.error); setStep('error'); return; }
    void run(c.code);
  }, [run]);

  return (
    <div className="auth pair">
      <Link href="/login" className="auth-mark" aria-label="Back to log in"><Mark size={40} priority /></Link>

      {(step === 'intro' || step === 'scan') && (
        <>
          <div>
            <h1 className="auth-h">Sign in with your computer</h1>
            <p className="auth-sub">On a computer where you&rsquo;re signed in to Quarn, open the dashboard and choose <b>Sign in on phone</b>. Then scan the code it shows.</p>
          </div>
          {step === 'scan' ? <QrScanner onText={scanned} /> : (
            <div className="auth-stack">
              <button type="button" className="auth-btn primary" onClick={() => setStep('scan')}><ScanLine aria-hidden />Scan the code</button>
              <p className="auth-sub pair-alt">Or point your phone&rsquo;s camera app at the code.</p>
            </div>
          )}
        </>
      )}

      {step === 'claiming' && <p className="pair-wait"><Loader2 className="auth-spin" aria-hidden /> Checking the code…</p>}

      {step === 'waiting' && (
        <div className="pair-state">
          <Monitor aria-hidden className="pair-ico" />
          <h1 className="auth-h">Approve on your computer</h1>
          <p className="auth-sub">Your computer is asking whether to sign this phone in. Choose <b>Approve</b> there.</p>
          <p className="pair-wait"><Loader2 className="auth-spin" aria-hidden /> Waiting for approval…</p>
        </div>
      )}

      {(step === 'signing' || step === 'done') && (
        <div className="pair-state">
          {step === 'done' ? <CheckCircle2 aria-hidden className="pair-ico ok" /> : <Loader2 aria-hidden className="pair-ico auth-spin" />}
          <h1 className="auth-h">{step === 'done' ? 'Signed in' : 'Signing in…'}</h1>
          <p className="auth-sub">Opening your dashboard.</p>
        </div>
      )}

      {step === 'error' && (
        <div className="auth-stack">
          <p className="auth-err" role="alert">{err}</p>
          <button type="button" className="auth-btn primary" onClick={() => { setErr(null); setStep('scan'); }}><ScanLine aria-hidden />Scan again</button>
          <Link href="/login" className="auth-btn">Use a wallet instead</Link>
        </div>
      )}

      <p className="auth-trust"><Lock aria-hidden />This phone gets its own session</p>
    </div>
  );
}
