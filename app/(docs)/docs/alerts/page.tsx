import type { Metadata } from 'next';
import Link from 'next/link';
import DocArticle from '@/components/docs/DocArticle';
import { toolHref } from '@/lib/docs-nav';

export const metadata: Metadata = { title: 'Alerts & stop-loss' };

export default function AlertsDoc() {
  return (
    <DocArticle slug="/alerts" toc={[{ id: 'alerts', label: 'Alerts', level: 2 }, { id: 'stop-loss', label: 'Stop-loss', level: 2 }]}>
      <section aria-labelledby="alerts">
        <h2 id="alerts">Alerts</h2>
        <p>Use <Link href={toolHref('quarn_watch_token')}>quarn_watch_token</Link> instead of polling. Watches are checked every 60 seconds and alert on four rules:</p>
        <ul>
          <li>the score drops more than 20 in an hour</li>
          <li><code>PUMP_EXHAUSTED</code> appears</li>
          <li>dev share rises more than 10 points</li>
          <li>liquidity falls more than 40% in an hour</li>
        </ul>
        <p>Alerts go to your webhook, Discord or Telegram. Watching needs a key with scope <code>watch</code>.</p>
      </section>
      <section aria-labelledby="stop-loss">
        <h2 id="stop-loss">Stop-loss</h2>
        <p>Pass <code>stopLossBelow</code> to <Link href={toolHref('quarn_watch_token')}>quarn_watch_token</Link>. When the rating falls under that score, the alert carries a prepared exit link. You still sign the exit yourself. Cost: 1 unit.</p>
      </section>
    </DocArticle>
  );
}
