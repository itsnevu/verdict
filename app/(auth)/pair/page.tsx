import type { Metadata } from 'next';
import PairPhone from '@/components/pair/PairPhone';
import DotWave from '@/components/home/DotWave';

export const metadata: Metadata = { title: 'Sign in on phone', description: 'Sign in to Quarn on your phone with a code from your computer.', robots: { index: false } };

/** app.quarn.xyz/pair#<code>: where a phone lands after scanning the computer's QR code. */
export default function PairPage() {
  return (
    <main id="main" className="auth-page">
      <div className="auth-bg" aria-hidden><div className="auth-wave"><DotWave /></div></div>
      <PairPhone />
    </main>
  );
}
