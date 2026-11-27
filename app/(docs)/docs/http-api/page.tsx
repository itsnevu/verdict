import type { Metadata } from 'next';
import DocArticle from '@/components/docs/DocArticle';
import { ROUTES } from '@/lib/docs-nav';

export const metadata: Metadata = { title: 'HTTP API' };

export default function HttpApiDoc() {
  return (
    <DocArticle slug="/http-api" toc={[{ id: 'envelope', label: 'Envelope', level: 2 }, { id: 'routes', label: 'Routes', level: 2 }]}>
      <section aria-labelledby="envelope">
        <h2 id="envelope">Envelope</h2>
        <p>Every tool has an HTTP route. Responses share one envelope with <code>data</code>, <code>brief</code> and <code>_meta</code> (engine version, sources, confidence, cost, degraded). Errors keep the same shape with <code>error: {'{code, message, retryable, fix}'}</code>, for example <code>SCOPE_REQUIRED</code>, <code>INVALID_ADDRESS</code>, <code>BUDGET_EXHAUSTED</code> or <code>RATE_LIMITED</code>.</p>
      </section>
      <section aria-labelledby="routes">
        <h2 id="routes">Routes</h2>
        <div className="tbl-wrap">
          <table>
            <caption className="sr-only">HTTP routes</caption>
            <thead><tr><th scope="col">Route</th><th scope="col">Tool</th><th scope="col">Limits</th></tr></thead>
            <tbody>{ROUTES.map(([r, t, l]) => <tr key={r}><td><code>{r}</code></td><td>{t}</td><td>{l}</td></tr>)}</tbody>
          </table>
        </div>
      </section>
    </DocArticle>
  );
}
