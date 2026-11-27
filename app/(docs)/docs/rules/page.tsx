import type { Metadata } from 'next';
import Link from 'next/link';
import DocArticle, { Code } from '@/components/docs/DocArticle';
import { QUARN_MD, toolHref } from '@/lib/docs-nav';

export const metadata: Metadata = { title: 'QUARN.md rules' };

export default function RulesDoc() {
  return (
    <DocArticle slug="/rules" toc={[{ id: 'how', label: 'How it works', level: 2 }, { id: 'example', label: 'Example', level: 2 }, { id: 'rules', label: 'Rules you can write', level: 2 }]}>
      <section aria-labelledby="how">
        <h2 id="how">How it works</h2>
        <p>Put a <code>QUARN.md</code> in your project. Your agent checks every action against it with <Link href={toolHref('quarn_check_policy')}>quarn_check_policy</Link> before anything is prepared, and <Link href={toolHref('quarn_prepare_swap')}>quarn_prepare_swap</Link> refuses when a rule says no. Revokes are always allowed, because they only reduce risk.</p>
      </section>
      <section aria-labelledby="example">
        <h2 id="example">Example</h2>
        <Code text={QUARN_MD} what="example QUARN.md" />
      </section>
      <section aria-labelledby="rules">
        <h2 id="rules">Rules you can write</h2>
        <ul>
          <li>minimum score: <code>never buy below score 55</code></li>
          <li>maximum per transaction: <code>max 100 USDC per swap</code></li>
          <li>no unlimited approvals</li>
          <li>allowed venues: <code>only swap through uniswap</code></li>
          <li>minimum token age: <code>younger than 1h</code> or <code>2d</code></li>
          <li>blocked addresses: <code>block 0x…</code></li>
        </ul>
      </section>
    </DocArticle>
  );
}
