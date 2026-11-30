'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BookOpen, Fingerprint, KeyRound, Loader2, Lock, Mail, ScanLine, ScrollText, Wallet } from 'lucide-react';
import { Mark } from '../Logo';
import { docsHref, siteHref } from '@/lib/site-data';
import { discoverWallets, ethereum, requestAccount, useWallet, type Announced } from '@/lib/wallet';

type Signed = { message: string; signature: string };
type Step = 'start' | 'invite' | 'busy';

/** EIP-4361 message, built by hand so nothing heavy ships to the browser. The server parses and checks it. */
function siweMessage(address: string, nonce: string, chainId: number) {
  const now = new Date();
  const exp = new Date(now.getTime() + 10 * 60_000);
  return [
    `${location.host} wants you to sign in with your Ethereum account:`,
    address,
    '',
    'Sign in to the Quarn dashboard. This signature costs no gas and approves nothing.',
    '',
    `URI: ${location.origin}`,
    'Version: 1',
    `Chain ID: ${chainId}`,
    `Nonce: ${nonce}`,
    `Issued At: ${now.toISOString()}`,
    `Expiration Time: ${exp.toISOString()}`,
  ].join('\n');
}

const ERR: Record<string, string> = {
  INVITE_INVALID: 'That invite code is not valid, or it has been used up.',
  NONCE_INVALID: 'This sign-in request expired. Try again.',
  EXPIRED: 'This sign-in request expired. Try again.',
  SIGNATURE_INVALID: 'The signature did not match the wallet address.',
  WRONG_DOMAIN: 'This sign-in was made for another site.',
  API_UNAVAILABLE: 'The Quarn API is not reachable right now. Try again in a minute.',
};

// public launch, same moment as PUBLIC_OPEN_AT on the API (already passed: public from the deploy on): from then on no invite talk on this page.
// The API decides who may sign up; this only changes the copy.
const PUBLIC_OPEN_AT = Date.parse('2026-11-30T00:00:00Z');

const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));

/** Wallet apps' documented links that open a page inside their built-in browser (where window.ethereum exists). */
const WALLET_APPS: { name: string; logo: string; link: (url: string) => string }[] = [
  { name: 'MetaMask', logo: 'metamask', link: (u) => `https://metamask.app.link/dapp/${u.replace(/^https?:\/\//, '')}` },
  { name: 'Phantom', logo: 'phantom', link: (u) => `https://phantom.app/ul/browse/${encodeURIComponent(u)}?ref=${encodeURIComponent(new URL(u).origin)}` },
  { name: 'OKX Wallet', logo: 'okx', link: (u) => `okx://wallet/dapp/url?dappUrl=${encodeURIComponent(u)}` },
  { name: 'Trust Wallet', logo: 'trust', link: (u) => `https://link.trustwallet.com/open_url?coin_id=60&url=${encodeURIComponent(u)}` },
  { name: 'Coinbase Wallet', logo: 'coinbase', link: (u) => `https://go.cb-w.com/dapp?cb_url=${encodeURIComponent(u)}` },
];

/**
 * Wallet sign-in (Sign-In with Ethereum). The dashboard is invite-only: a new wallet needs a code,
 * a wallet that already has an account signs in without one.
 */
export default function LoginCard() {
  const [step, setStep] = useState<Step>('start');
  const [invite, setInvite] = useState('');
  const [signed, setSigned] = useState<Signed | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [soon, setSoon] = useState<string | null>(null);
  const [openIn, setOpenIn] = useState(false);
  // read the clock after mount (the server-rendered HTML is the invite-only copy), and flip at the launch moment
  const [open, setOpen] = useState(false);
  // installed wallet extensions, each with its own name and logo
  const [wallets, setWallets] = useState<Announced[]>([]);
  useEffect(() => discoverWallets(setWallets), []);
  useEffect(() => {
    const left = PUBLIC_OPEN_AT - Date.now();
    if (left <= 0) { setOpen(true); return; }
    const id = setTimeout(() => setOpen(true), Math.min(left, 2 ** 31 - 1));
    return () => clearTimeout(id);
  }, []);

  async function submit(s: Signed, code?: string) {
    const r = await fetch('/api/quarn/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...s, ...(code ? { invite: code } : {}) }) });
    const j = (await r.json().catch(() => ({}))) as { error?: { code: string; message: string } };
    if (r.ok) {
      // back to the page that sent the visitor here (e.g. /support with an unsent ticket); same-site paths only
      const next = new URLSearchParams(location.search).get('next') ?? '/';
      location.assign(/^\/(?!\/)[\w\-/]*$/.test(next) ? next : '/'); return;
    }
    const c = j.error?.code ?? 'API_UNAVAILABLE';
    if (c === 'INVITE_REQUIRED') { setSigned(s); setStep('invite'); return; }
    // the server spent this signature's nonce, so the next try signs again
    if (c === 'INVITE_INVALID') { setSigned(null); setStep('invite'); setError(ERR[c]); return; }
    if ((c === 'NONCE_INVALID' || c === 'EXPIRED') && code) { setSigned(null); await signIn(code); return; }
    setSigned(null); setStep('start'); setError(ERR[c] ?? j.error?.message ?? 'Sign-in failed. Try again.');
  }

  async function signIn(code?: string, w?: Announced) {
    setError(null); setSoon(null);
    if (w) useWallet(w.provider);
    if (!ethereum()) {
      // a phone browser (Safari, Chrome, the X or Telegram in-app browser) has no wallet: offer to reopen this page in a wallet app's browser
      if (isMobile()) { setOpenIn(true); return; }
      setError('No wallet found in this browser. Install a wallet extension such as Rabby or MetaMask, then reload.'); return;
    }
    setStep('busy');
    try {
      const address = await requestAccount();
      const n = await fetch('/api/quarn/auth/nonce', { cache: 'no-store' });
      const nj = (await n.json()) as { data?: { nonce: string; chainId: number }; error?: { code: string } };
      if (!nj.data) throw Object.assign(new Error(), { code: nj.error?.code ?? 'API_UNAVAILABLE' });
      const message = siweMessage(address, nj.data.nonce, nj.data.chainId);
      const signature = (await ethereum()!.request({ method: 'personal_sign', params: [message, address] })) as string;
      await submit({ message, signature }, code);
    } catch (e) {
      const err = e as { code?: number | string; message?: string };
      setStep(code ? 'invite' : 'start');
      setError(err.code === 4001 ? 'You declined in your wallet. Nothing was signed.' : ERR[String(err.code)] ?? 'Sign-in failed. Try again.');
    }
  }

  async function useInvite(e: React.FormEvent) {
    e.preventDefault();
    const code = invite.trim().toUpperCase();
    if (!/^QRN-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) { setError('Invite codes look like QRN-XXXX-XXXX.'); return; }
    setError(null);
    // the first signature is still usable while its nonce is unspent; otherwise sign again
    if (signed) { setStep('busy'); await submit(signed, code).catch(() => { setStep('invite'); setError(ERR.API_UNAVAILABLE); }); }
    else await signIn(code);
  }

  const busy = step === 'busy';
  return (
    <div className="auth">
      <Link href={siteHref('/')} className="auth-mark" aria-label="Quarn home"><Mark size={40} priority /></Link>

      {step === 'invite' ? (
        <form className="auth-notice" onSubmit={useInvite}>
          <div>
            <h1 className="auth-h">Enter your invite code</h1>
            <p className="auth-sub">The dashboard is invite-only for now. Your code is used once, for this wallet.</p>
          </div>
          <label className="auth-field">
            <span className="sr-only">Invite code</span>
            <KeyRound aria-hidden />
            <input value={invite} onChange={(e) => setInvite(e.target.value)} placeholder="QRN-XXXX-XXXX" autoComplete="off" spellCheck={false} autoFocus maxLength={13} aria-invalid={Boolean(error)} aria-describedby={error ? 'auth-err' : undefined} />
          </label>
          <button type="submit" className="auth-btn primary" disabled={busy}>Continue</button>
          <button type="button" className="auth-link" onClick={() => { setStep('start'); setSigned(null); setError(null); }}>Use another wallet</button>
        </form>
      ) : (
        <>
          <div>
            <h1 className="auth-h">Log in to Quarn</h1>
            <p className="auth-sub">{open ? 'Sign in with your wallet. New here? Your account is made on first sign-in.' : <>Sign in with your wallet. New here? You&rsquo;ll need an invite code.</>}</p>
          </div>
          <div className="auth-stack">
            {wallets.length ? wallets.map((w) => (
              <button key={w.info.rdns} type="button" className="auth-btn auth-wallet" onClick={() => signIn(undefined, w)} disabled={busy} aria-busy={busy}>
                {w.info.icon ? <img src={w.info.icon} alt="" width={20} height={20} /> : <Wallet aria-hidden />}{busy ? 'Check your wallet…' : w.info.name}
              </button>
            )) : (
              <button type="button" className="auth-btn primary" onClick={() => signIn()} disabled={busy} aria-busy={busy}>
                {busy ? <Loader2 className="auth-spin" aria-hidden /> : <Wallet aria-hidden />}{busy ? 'Check your wallet…' : 'Continue with a Wallet'}
              </button>
            )}
            <p className="auth-or"><span>or</span></p>
            {/* a phone without a wallet: scan the code a signed-in computer shows (Sign in on phone) */}
            <Link href="/pair" className="auth-btn"><ScanLine aria-hidden />Scan a code from your computer</Link>
            <button type="button" className="auth-btn" onClick={() => setSoon('Email sign-in')} disabled={busy}><Mail aria-hidden />Continue with Email<span className="auth-soon">Soon</span></button>
            <button type="button" className="auth-btn" onClick={() => setSoon('Passkeys')} disabled={busy}><Fingerprint aria-hidden />Continue with Passkey<span className="auth-soon">Soon</span></button>
          </div>
          {openIn && (
            <div className="auth-stack" role="region" aria-label="Open in a wallet app">
              <p className="auth-sub">No wallet in this browser. Open Quarn inside your wallet app to sign in:</p>
              {WALLET_APPS.map((w) => (
                <a key={w.name} className="auth-btn auth-wallet" href={w.link(window.location.href)}><img src={`/wallets/${w.logo}.png`} alt="" width={20} height={20} />Open in {w.name}</a>
              ))}
              <button type="button" className="auth-link" onClick={() => { void navigator.clipboard?.writeText(window.location.href).then(() => setSoon('Link copied: paste it in your wallet app’s browser.')).catch(() => {}); }}>Other wallet? Copy the link</button>
            </div>
          )}
          {soon && <p className="auth-sub" role="status">{soon} isn&rsquo;t available yet. Use a wallet for now.</p>}
          {!open && <p className="auth-switch">Have an invite code? <button type="button" onClick={() => { setError(null); setStep('invite'); }}>Enter it</button></p>}
        </>
      )}

      {error && <p id="auth-err" className="auth-err" role="alert">{error}</p>}

      <p className="auth-trust"><Lock aria-hidden />Signing in costs no gas and approves nothing</p>
      <nav className="auth-foot" aria-label="Quarn links">
        <Link href={docsHref('')} aria-label="Documentation"><BookOpen aria-hidden /></Link>
        <Link href={siteHref('/changelog')} aria-label="Changelog"><ScrollText aria-hidden /></Link>
        <Link href={siteHref('/terms')}>Terms</Link>
        <Link href={siteHref('/privacy')}>Privacy</Link>
      </nav>
    </div>
  );
}
