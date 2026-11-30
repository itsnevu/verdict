'use client';
import { useState } from 'react';
import { Check } from 'lucide-react';
import Badge from '../ui/Badge';
import CopyButton from '../ui/CopyButton';
import { oracle as o } from '@/lib/site-data';

export default function Oracle() {
  const [s, setS] = useState(0);
  const done = s >= o.verify.length;
  return (
    <section id="oracle" className="frame" aria-labelledby="oracle-h">
      <div className="split">
        <div>
          <Badge tone="accent">{o.badge}</Badge>
          <h2 id="oracle-h" className="h2">{o.title}</h2>
          <p className="lede">{o.sub}</p>
          <p className="meta">{o.plannedNote}</p>
          <dl className="ofacts">
            {o.facts.map((f) => <div key={f.v}><dt className="sr-only">{f.v}</dt><dd style={{ margin: 0 }}><b>{f.k}</b><span>{f.v}</span></dd></div>)}
          </dl>
          <div className="notice">
            <span className="label" style={{ color: '#FFB572' }}>Contract address</span>
            <p>{o.notice}</p>
            <p><a href={o.explorer} target="_blank" rel="noreferrer" style={{ fontFamily: 'var(--mono)', wordBreak: 'break-all' }}>{o.address} ↗</a></p>
            <dl style={{ display: 'grid', gap: 8, margin: '8px 0 0' }}>
              {o.roles.map((r) => (
                <div key={r.k}><dt className="label">{r.k}</dt><dd style={{ margin: 0 }}><code style={{ wordBreak: 'break-all' }}>{r.v}</code><p className="meta" style={{ margin: '2px 0 0' }}>{r.d}</p></dd></div>
              ))}
            </dl>
            <span className="label" style={{ marginTop: 10, display: 'block' }}>Check a rating against the chain</span>
            <ol className="meta" style={{ margin: '4px 0 0', paddingLeft: 18, display: 'grid', gap: 4 }}>{o.howToCheck.map((h) => <li key={h}>{h}</li>)}</ol>
          </div>
        </div>
        <div>
          <span className="label">One line in your contract</span>
          <div className="code"><pre>{o.solidity}</pre><CopyButton text={o.solidity} what="Solidity snippet" /></div>
          <div className="card lg" style={{ padding: 18, display: 'grid', gap: 12 }}>
            <h3 style={{ font: '500 14px/1.3 var(--sans)', color: 'var(--text-primary)' }}>Check any rating yourself</h3>
            <ol className="vsteps">
              {o.verify.map((v, i) => (
                <li key={v.n} data-state={i < s ? 'done' : i === s ? 'cur' : undefined} aria-current={i === s ? 'step' : undefined}>
                  <span className="n" aria-hidden>{i < s ? <Check size={12} /> : i + 1}</span>
                  <div><b>{v.n}</b><p>{v.d}</p></div>
                </li>
              ))}
            </ol>
            <div role="status">{done && <p className="okline"><Check aria-hidden /> Match. This rating is exactly what its recorded inputs give.</p>}</div>
            <div><button type="button" className="btn btn-outline sm" onClick={() => setS((v) => (done ? 0 : v + 1))}>{done ? 'Restart' : `Step ${s + 1}: ${o.verify[s].n}`}</button></div>
          </div>
        </div>
      </div>
    </section>
  );
}
