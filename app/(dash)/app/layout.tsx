import type { Metadata } from 'next';
import '../../dash.css';

export const metadata: Metadata = { title: { default: 'Dashboard', template: '%s | Quarn' }, robots: { index: false } };

/** The signed-in app. middleware.ts sends visitors without a session to /login. */
export default function DashLayout({ children }: { children: React.ReactNode }) {
  return <div className="db-page">{children}</div>;
}
