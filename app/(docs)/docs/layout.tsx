import type { Metadata } from 'next';
import DocsShell from '@/components/docs/DocsShell';
import { inter } from '@/lib/fonts';
import '../../docs.css';

export const metadata: Metadata = { title: { default: 'Documentation', template: '%s | Quarn Docs' } };

/** Served at docs.quarn.xyz (see middleware.ts); /docs on the main domain. */
export default function DocsLayout({ children }: { children: React.ReactNode }) {
  return <div className={inter.variable}><DocsShell>{children}</DocsShell></div>;
}
