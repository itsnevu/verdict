'use client';
import { useState } from 'react';
import Badge from '../ui/Badge';
import CopyButton from '../ui/CopyButton';
import { brand, connect as c } from '@/lib/site-data';
import { rove } from '@/lib/rove';
import BrandLogo, { type LogoName } from '../BrandLogos';

// names without a logo (Droid, HTTP API, SDK, Other) render as text only
const LOGO_FOR: Record<string, LogoName> = { 'Claude Code': 'claude', Codex: 'codex', Cursor: 'cursor', OpenClaw: 'openclaw', 'Hermes Agent': 'hermes', 'Any MCP client': 'mcp', Other: 'mcp' };
const logo = (name: string, size = 16) => (LOGO_FOR[name] ? <BrandLogo name={LOGO_FOR[name]} size={size} /> : null);

export default function Connect() {
  const ids = c.clients.map((x) => x.id);
  const [i, setI] = useState(0);
  const client = c.clients[i];
  const live = brand.launched;

  return (
    <section id="connect" className="frame" aria-labelledby="connect-h">
      <div className="split">
        <div>
          <Badge tone="accent">{c.badge}</Badge>
          <h2 id="connect-h" className="h2">{c.title}</h2>
          <p className="lede">{c.sub}</p>
          <ol className="nsteps">
            {c.steps.map((s, j) => (
              <li key={s.t}><span className="n" aria-hidden>{j + 1}</span><div><b>{s.t}</b><p>{s.d}</p></div></li>
            ))}
          </ol>
          <p className="notice" style={{ borderLeftColor: 'var(--accent)', background: 'rgba(156, 123, 255,.05)' }}>{c.readOnly}</p>
          <div>
            <span className="label">Works where you work</span>
            <ul className="works" style={{ marginTop: 12, justifyContent: 'flex-start' }}>
              {c.works.map((w) => <li key={w}>{logo(w)}{w}</li>)}
            </ul>
          </div>
        </div>

        <div>
          <span className="label">Or set it up yourself</span>
          <div className="tabs" role="tablist" aria-label="Agent">
            {ids.map((id, j) => (
              <button key={id} id={`cn-tab-${j}`} type="button" role="tab" className="tab" aria-selected={j === i} aria-controls="cn-panel" tabIndex={j === i ? 0 : -1}
                onClick={() => setI(j)} onKeyDown={(e) => rove(e, i, ids.length, setI)}>{logo(id, 14)}{id}</button>
            ))}
          </div>
          <div id="cn-panel" role="tabpanel" aria-labelledby={`cn-tab-${i}`} style={{ display: 'grid', gap: 12 }}>
            <div className="code">
              <pre>{client.cmd}</pre>
              {live ? <CopyButton text={client.cmd} what={`${client.id} command`} /> : <span className="copy" style={{ position: 'absolute', top: 8, right: 8 }}>At launch</span>}
            </div>
            <p className="body">{client.note}</p>
          </div>
          <div className="card lg" style={{ padding: 18, display: 'grid', gap: 10 }}>
            <h3 style={{ font: '500 14px/1.3 var(--sans)', color: 'var(--text-primary)' }}>{c.askTitle}</h3>
            <p className="body">{c.askNote}</p>
            <div className="code">
              <pre style={{ whiteSpace: 'pre-wrap' }}>{c.askPrompt}</pre>
              {live ? <CopyButton text={c.askPrompt} label="Copy" what="setup prompt" className="copy" /> : null}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
