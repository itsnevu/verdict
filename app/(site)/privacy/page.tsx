import type { Metadata } from 'next';
import LegalPage from '@/components/doc/LegalPage';
import { privacy } from '@/lib/legal';

export const metadata: Metadata = { title: 'Privacy Policy', description: 'What Quarn processes, why, and what it does not.' };

export default function PrivacyPage() {
  return <LegalPage doc={privacy} />;
}
