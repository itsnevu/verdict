import type { Metadata } from 'next';
import SupportForm from '@/components/support/SupportForm';

export const metadata: Metadata = { title: 'Support', description: 'Report a problem or send feedback to the Quarn team.' };

/** app.quarn.xyz/support: anyone can write a ticket; sending it needs a wallet sign-in. */
export default function SupportPage() {
  return (
    <main id="main" className="auth-page sp-page">
      <SupportForm />
    </main>
  );
}
