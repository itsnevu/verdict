import type { Metadata } from 'next';
import PwaRegister from '@/components/PwaRegister';
import { pwaMeta } from '@/lib/pwa';

export const metadata: Metadata = pwaMeta;

/** Login and phone sign-in: installable as the Quarn app, like the dashboard. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <>{children}<PwaRegister /></>;
}
