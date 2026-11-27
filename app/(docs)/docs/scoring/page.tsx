import type { Metadata } from 'next';
import Badge from '@/components/ui/Badge';
import DocArticle from '@/components/docs/DocArticle';
import { SIGNALS } from '@/lib/docs-nav';

export const metadata: Metadata = { title: 'How the score works' };

export default function ScoringDoc() {
  return (
    <DocArticle slug="/scoring" toc={[{ id: 'signals', label: 'Nine signals', level: 2 }, { id: 'overrides', label: 'Overrides', level: 2 }, { id: 'labels', label: 'Labels', level: 2 }]}>
      <section aria-labelledby="signals">
        <h2 id="signals">Nine signals</h2>
        <p>Each signal is mapped through a piecewise-linear clamp and weighted. Missing signals are reported as unavailable and their weight is shared proportionally. The same inputs always give the same rating.</p>
        <div className="tbl-wrap">
          <table>
            <caption className="sr-only">Signal weights</caption>
            <thead><tr><th scope="col">Signal</th><th scope="col">Weight</th></tr></thead>
            <tbody>{SIGNALS.map(([s, w]) => <tr key={s}><td><code>{s}</code></td><td>{w}</td></tr>)}</tbody>
          </table>
        </div>
      </section>
      <section aria-labelledby="overrides">
        <h2 id="overrides">Overrides</h2>
        <p>Overrides then run in order: honeypot caps at 25, dev share over 50% caps at 35, liquidity under $3,000 caps at 30, no volume after 24 hours is DEAD, a bundled launch multiplies by 0.85, and wash trading lowers confidence by 0.2.</p>
      </section>
      <section aria-labelledby="labels">
        <h2 id="labels">Labels</h2>
        <ul>
          <li><Badge size="sm" tone="healthy">Healthy</Badge> 75 and above</li>
          <li><Badge size="sm" tone="watch">Watch</Badge> 55 to 74</li>
          <li><Badge size="sm" tone="decaying">Decaying</Badge> 35 to 54</li>
          <li><Badge size="sm" tone="bad">Collapsing</Badge> 20 to 34</li>
          <li><Badge size="sm" tone="bad">Dead</Badge> under 20</li>
        </ul>
      </section>
    </DocArticle>
  );
}
