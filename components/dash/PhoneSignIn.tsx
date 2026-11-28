'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Loader2, RefreshCw, ShieldCheck, Smartphone, X } from 'lucide-react';

type Code = { id: string; url: string; qr: { size: number; d: string }; expiresIn: number };
type Status = 'pending' | 'claimed' | 'approved' | 'done' | 'denied' | 'expired';
type Device = { ref: string; device: string; signedInAt: number; expiresAt: number };

const post = (u: string, body?: unknown) => fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
const errOf = async (r: Response) => ((await r.json().catch(() => ({}))) as { error?: { message?: string } }).error?.message ?? 'Something went wrong. Try again.';
const ago = (t: number) => { const s = (Date.now() - t) / 1000; return s < 3600 ? `${Math.max(1, Math.round(s / 60))}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`; };
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * "Sign in on phone": shows a one-time QR code (2 minutes). When a phone scans it, this computer is asked to approve
 * that phone by name; only then does the phone get its own session. Also lists the phones signed in this way, each
 * with Sign out.
 */
export default function PhoneSignIn({ wallet }: { wallet: string | null }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState<Code | null>(null);
  const [status, setStatus] = useState<Status>('pending');
  const [device, setDevice] = useState<string | null>(null);
  const [deadline, setDeadline] = useState(0);
  const [left, setLeft] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [devices, setDevices] = useState<Device[] | null>(null);
  // the dialog lives on <body>, so the sidebar's own styles (its b, button) never reach it
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => setHost(document.body), []);

  const loadDevices = useCallback(async () => {
    const r = await fetch('/api/quarn/devices', { cache: 'no-store' }).catch(() => null);
    if (r?.ok) setDevices(((await r.json()) as { data: Device[] }).data);
  }, []);

  const newCode = useCallback(async () => {
    setErr(null); setCode(null); setStatus('pending'); setDevice(null);
    const r = await post('/api/quarn/pair').catch(() => null);
    if (!r?.ok) { setErr(r ? await errOf(r) : 'The dashboard is offline. Check your connection.'); return; }
    const c = ((await r.json()) as { data: Code }).data;
    setCode(c); setDeadline(Date.now() + c.expiresIn);
  }, []);

  const show = () => { setOpen(true); dlg.current?.showModal(); void newCode(); void loadDevices(); };
  // closing cancels a code nobody has finished with, so it cannot be used later
  const cancel = useCallback(() => { if (code && (status === 'pending' || status === 'claimed')) void post(`/api/quarn/pair/${code.id}`, { action: 'deny' }).catch(() => {}); }, [code, status]);
  const close = () => dlg.current?.close();

  // follow the pairing while the dialog is open: a phone claims it, then this computer approves, then the phone redeems
  useEffect(() => {
    if (!open || !code) return;
    let stop = false;
    let t: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const r = await fetch(`/api/quarn/pair/${code.id}`, { cache: 'no-store' }).catch(() => null);
      if (stop) return;
      if (r?.ok) {
        const s = ((await r.json()) as { data: { status: Status; device: string | null; expiresIn: number } }).data;
        setStatus(s.status); setDevice(s.device); setDeadline(Date.now() + s.expiresIn);
        if (s.status === 'done') { void loadDevices(); return; }
        if (s.status === 'denied' || s.status === 'expired') return;
      }
      t = setTimeout(tick, 1500);
    };
    t = setTimeout(tick, 1500);
    return () => { stop = true; clearTimeout(t); };
  }, [open, code, loadDevices]);

  useEffect(() => {
    if (!code) return;
    const f = () => setLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    f();
    const i = setInterval(f, 1000);
    return () => clearInterval(i);
  }, [code, deadline]);

  const decide = async (action: 'approve' | 'deny') => {
    if (!code) return;
    setBusy(true); setErr(null);
    const r = await post(`/api/quarn/pair/${code.id}`, { action }).catch(() => null);
    setBusy(false);
    if (!r?.ok) { setErr(r ? await errOf(r) : 'The dashboard is offline. Check your connection.'); return; }
    setStatus(action === 'approve' ? 'approved' : 'denied');
  };

  const signOut = async (ref: string) => {
    setErr(null);
    const r = await fetch(`/api/quarn/devices/${ref}`, { method: 'DELETE' }).catch(() => null);
    if (!r?.ok) { setErr(r ? await errOf(r) : 'The dashboard is offline. Check your connection.'); return; }
    setDevices((d) => d?.filter((x) => x.ref !== ref) ?? null);
  };

  const expired = status === 'expired' || ((status === 'pending' || status === 'claimed') && code !== null && left === 0);
  const short = wallet ? `${wallet.slice(0, 6)}…${wallet.slice(-4)}` : 'your wallet';

  return (
    <>
      <button type="button" className="db-phone" onClick={show}><Smartphone aria-hidden /> Sign in on phone</button>
      {host && createPortal(<dialog ref={dlg} className="pp" aria-labelledby="pp-h" onClose={() => { cancel(); setOpen(false); setCode(null); setErr(null); }}
        onClick={(e) => { if (e.target === dlg.current) close(); }}>
        <div className="pp-in">
          <header className="pp-head">
            <h2 id="pp-h"><Smartphone aria-hidden /> Sign in on your phone</h2>
            <button type="button" className="pp-x" onClick={close} aria-label="Close"><X aria-hidden /></button>
          </header>

          <div className="pp-body" aria-live="polite">
            {!code && !err && <p className="pp-wait"><Loader2 className="db-spin" aria-hidden /> Making a code…</p>}

            {code && expired && (
              <div className="pp-state">
                <p><b>This code expired.</b> Codes work for 2 minutes and only once.</p>
                <button type="button" className="pp-btn primary" onClick={() => void newCode()}><RefreshCw aria-hidden /> Show a new code</button>
              </div>
            )}

            {code && !expired && status === 'pending' && (
              <div className="pp-scan">
                <svg className="pp-qr" viewBox={`0 0 ${code.qr.size} ${code.qr.size}`} shapeRendering="crispEdges" role="img" aria-label="QR code that signs your phone in">
                  <rect width={code.qr.size} height={code.qr.size} fill="#fff" /><path d={code.qr.d} fill="#0B0C10" />
                </svg>
                <ol className="pp-steps">
                  <li>Open your phone&rsquo;s camera and point it at this code.</li>
                  <li>Tap the link it shows.</li>
                  <li>Approve the phone here when it asks.</li>
                </ol>
                <p className="pp-timer">Works once, for {mmss(left)}</p>
              </div>
            )}

            {code && !expired && status === 'claimed' && (
              <div className="pp-state">
                <p className="pp-ask">Sign in on <b>{device ?? 'a phone'}</b>?</p>
                <p className="pp-note">A phone just scanned your code. Approve only if it is yours: it gets this dashboard as {short} until you sign it out.</p>
                <div className="pp-row">
                  <button type="button" className="pp-btn primary" onClick={() => void decide('approve')} disabled={busy}>{busy ? <Loader2 className="db-spin" aria-hidden /> : <ShieldCheck aria-hidden />} Approve</button>
                  <button type="button" className="pp-btn" onClick={() => void decide('deny')} disabled={busy}>Deny</button>
                </div>
                <p className="pp-timer">{mmss(left)} left to decide</p>
              </div>
            )}

            {code && status === 'approved' && <p className="pp-wait"><Loader2 className="db-spin" aria-hidden /> Approved. Finishing on your phone…</p>}

            {code && status === 'done' && (
              <div className="pp-state">
                <p className="pp-ok"><CheckCircle2 aria-hidden /> <b>{device ?? 'Your phone'}</b> is signed in.</p>
                <button type="button" className="pp-btn" onClick={close}>Done</button>
              </div>
            )}

            {code && status === 'denied' && (
              <div className="pp-state">
                <p><b>Refused.</b> That phone was not signed in.</p>
                <button type="button" className="pp-btn" onClick={() => void newCode()}><RefreshCw aria-hidden /> Show a new code</button>
              </div>
            )}

            {err && <p className="pp-err" role="alert">{err}</p>}
          </div>

          <section className="pp-devs" aria-labelledby="pp-devs-h">
            <h3 id="pp-devs-h">Phones signed in this way</h3>
            {devices === null ? <p className="pp-muted">Loading…</p>
              : devices.length === 0 ? <p className="pp-muted">None yet.</p>
              : (
                <ul>
                  {devices.map((d) => (
                    <li key={d.ref}>
                      <Smartphone aria-hidden />
                      <span><b>{d.device}</b><small>signed in {ago(d.signedInAt)}</small></span>
                      <button type="button" className="pp-link" onClick={() => void signOut(d.ref)}>Sign out</button>
                    </li>
                  ))}
                </ul>
              )}
            <p className="pp-muted pp-warn">Only scan your own code, and don&rsquo;t show it to anyone else. Whoever scans it can ask to sign in as you; nothing happens until you approve.</p>
          </section>
        </div>
      </dialog>, host)}
    </>
  );
}
