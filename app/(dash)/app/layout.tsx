import type { Metadata } from 'next';
import PwaRegister from '@/components/PwaRegister';
import { pwaMeta } from '@/lib/pwa';
import '../../dash.css';

export const metadata: Metadata = { ...pwaMeta, title: { default: 'Dashboard', template: '%s | Quarn' }, robots: { index: false } };

/** The signed-in app (installable: see lib/pwa.ts). middleware.ts sends visitors without a session to /login. */
export default function DashLayout({ children }: { children: React.ReactNode }) {
  return <div className="db-page">{children}<PwaRegister /></div>;
}
