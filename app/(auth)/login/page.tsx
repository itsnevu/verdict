import type { Metadata } from 'next';
import LoginCard from '@/components/auth/LoginCard';
import DotWave from '@/components/home/DotWave';

export const metadata: Metadata = { title: 'Log in', description: 'Log in to Quarn.', robots: { index: false } };

/** Served at app.quarn.xyz/login (see middleware.ts). No site header or footer. */
export default function LoginPage() {
  return (
    <main id="main" className="auth-page">
      <div className="auth-bg" aria-hidden><div className="auth-wave"><DotWave /></div></div>
      <LoginCard />
    </main>
  );
}
