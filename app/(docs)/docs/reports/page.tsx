import type { Metadata } from 'next';
import Link from 'next/link';
import DocArticle from '@/components/docs/DocArticle';
import { toolHref } from '@/lib/docs-nav';

export const metadata: Metadata = { title: 'Reports & badges' };

export default function ReportsDoc() {
  return (
    <DocArticle slug="/reports" toc={[{ id: 'report', label: 'Report page', level: 2 }, { id: 'badge', label: 'Live badge', level: 2 }, { id: 'record', label: 'Track record', level: 2 }]}>
      <section aria-labelledby="report">
        <h2 id="report">Report page</h2>
        <p>Every scanned token has a shareable report at <code>/report/:addr</code>: the score, label, confidence, flags and the signals behind them.</p>
      </section>
      <section aria-labelledby="badge">
        <h2 id="badge">Live badge</h2>
        <p>Embed <code>/badge/:addr.svg</code> anywhere. It always shows the token&rsquo;s current rating.</p>
      </section>
      <section aria-labelledby="record">
        <h2 id="record">Track record</h2>
        <p>The public accuracy of past ratings is at <code>/v1/track-record</code>, and your agent can read it with <Link href={toolHref('quarn_track_record')}>quarn_track_record</Link>.</p>
      </section>
    </DocArticle>
  );
}
