import type { Metadata } from 'next';
import Badge from '@/components/ui/Badge';
import PageHero from '@/components/doc/PageHero';
import ReleaseList from '@/components/changelog/ReleaseList';

export const metadata: Metadata = { title: 'Changelog', description: 'Every Quarn build: new tools, onchain contracts, security fixes and the smaller refinements.' };

export default function ChangelogPage() {
  return (
    <>
      <PageHero badge={<Badge tone="accent">Changelog</Badge>} title={<>What&rsquo;s new in Quarn.</>}
        side="New tools, onchain contracts, security fixes and the smaller refinements that make every rating easier to trust." />
      <div className="frame">
        <div className="wrap">
          <ReleaseList />
        </div>
      </div>
    </>
  );
}
