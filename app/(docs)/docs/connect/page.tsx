import type { Metadata } from 'next';
import Link from 'next/link';
import DocArticle, { Code } from '@/components/docs/DocArticle';
import { connect, docsHref, toolCatalog } from '@/lib/site-data';

export const metadata: Metadata = { title: 'Connect your agent' };

const id = (s: string) => s.toLowerCase().replace(/\s+/g, '-');

export default function ConnectDoc() {
  return (
    <DocArticle slug="/connect" toc={[{ id: 'steps', label: 'Three steps', level: 2 }, { id: 'ask', label: 'Let your agent do it', level: 2 }, ...connect.clients.map((c) => ({ id: id(c.id), label: c.id, level: 2 as const }))]}>
      <section aria-labelledby="steps">
        <h2 id="steps">Three steps</h2>
        <ol className="nsteps" style={{ marginTop: 14 }}>
          {connect.steps.map((s, i) => <li key={s.t}><span className="n" aria-hidden>{i + 1}</span><div><b>{s.t}</b><p>{s.d}</p></div></li>)}
        </ol>
        <p className="notice" style={{ marginTop: 18 }}>{connect.readOnly} See <Link href={docsHref('/keys')}>Keys &amp; quotas</Link>.</p>
      </section>
      <section aria-labelledby="ask">
        <h2 id="ask">Let your agent do it</h2>
        <p>{connect.askNote}</p>
        <Code text={connect.askPrompt} what="setup prompt" />
      </section>
      {connect.clients.map((c) => (
        <section key={c.id} aria-labelledby={id(c.id)}>
          <h2 id={id(c.id)}>{c.id}</h2>
          <Code text={c.cmd} what={`${c.id} command`} />
          <p style={{ marginTop: 10 }}>{c.note} Then ask your agent to &ldquo;list the quarn tools&rdquo;: you should see {toolCatalog.length}.</p>
        </section>
      ))}
    </DocArticle>
  );
}
