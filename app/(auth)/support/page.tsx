import type { Metadata } from 'next';
import SupportForm from '@/components/support/SupportForm';
import DotWave from '@/components/home/DotWave';

export const metadata: Metadata = { title: 'Support', description: 'Report a problem or send feedback to the Quarn team.' };

/** app.quarn.xyz/support: anyone can write a ticket; sending it needs a wallet sign-in. */
export default function SupportPage() {
  return (
    <main id="main" className="auth-page sp-page">
      <div className="auth-bg" aria-hidden><div className="auth-wave"><DotWave /></div></div>
      <SupportForm />
    </main>
  );
}
