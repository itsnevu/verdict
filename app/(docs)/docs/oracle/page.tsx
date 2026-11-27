import type { Metadata } from 'next';
import Link from 'next/link';
import DocArticle, { Code } from '@/components/docs/DocArticle';
import { toolHref } from '@/lib/docs-nav';
import { oracle } from '@/lib/site-data';

export const metadata: Metadata = { title: 'QuarnOracle' };

export default function OracleDoc() {
  return (
    <DocArticle slug="/oracle" toc={[{ id: 'gate', label: 'Gate a contract', level: 2 }, { id: 'write', label: 'Write and check ratings', level: 2 }, { id: 'verify', label: 'Verify a rating', level: 2 }, { id: 'address', label: 'Contract address', level: 2 }]}>
      <section aria-labelledby="gate">
        <h2 id="gate">Gate a contract</h2>
        <p>{oracle.sub} Any contract can gate on <code>isHealthy(token, minScore, maxAge)</code>:</p>
        <Code text={oracle.solidity} what="Solidity snippet" />
      </section>
      <section aria-labelledby="write">
        <h2 id="write">Write and check ratings</h2>
        <p><Link href={toolHref('quarn_attest_token')}>quarn_attest_token</Link> writes the current rating; identical inputs already onchain send no transaction. <Link href={toolHref('quarn_scan_token')}>quarn_scan_token</Link> returns an <code>onchain</code> field that tells you whether the recorded rating matches the scan you just got.</p>
      </section>
      <section aria-labelledby="verify">
        <h2 id="verify">Verify a rating</h2>
        <ol className="nsteps" style={{ marginTop: 14 }}>
          {oracle.verify.map((v, i) => <li key={v.n}><span className="n" aria-hidden>{i + 1}</span><div><b>{v.n}</b><p>{v.d}</p></div></li>)}
        </ol>
      </section>
      <section aria-labelledby="address">
        <h2 id="address">Contract address</h2>
        <p className="notice">{oracle.notice}</p>
      </section>
    </DocArticle>
  );
}
