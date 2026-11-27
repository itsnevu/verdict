import type { Metadata } from 'next';
import Keys from '@/components/dash/Keys';

export const metadata: Metadata = { title: 'API keys' };

export default function KeysPage() {
  return <Keys />;
}
