import type { Metadata } from 'next';
import LegalPage from '@/components/doc/LegalPage';
import { terms } from '@/lib/legal';

export const metadata: Metadata = { title: 'Terms of Service', description: 'Terms for the Quarn website, API, MCP server and browser extension.' };

export default function TermsPage() {
  return <LegalPage doc={terms} />;
}
