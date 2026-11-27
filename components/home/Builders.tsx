import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import Badge from '../ui/Badge';
import { ButtonLink } from '../ui/Button';
import { toolHref } from '@/lib/docs-nav';
import { brand, builders as b } from '@/lib/site-data';

/** CTA for people who build skills, MCP servers and SDKs that connect agents to a blockchain. */
export default function Builders() {
  return (
    <section id="builders" className="frame" aria-labelledby="builders-h">
      <div className="split">
        <div>
          <Badge tone="accent">{b.badge}</Badge>
          <h2 id="builders-h" className="h2">{b.title}</h2>
          <p className="lede">{b.sub}</p>
          <div>
            <span className="label">{b.reqTitle}</span>
            <ul className="bld-req">
              {b.requirements.map((r) => <li key={r.t}><Check aria-hidden /><span><b>{r.t}</b>{r.d}</span></li>)}
            </ul>
          </div>
          <div className="cta-row">
            <ButtonLink href={toolHref('quarn_register_mcp')} pill>{b.ctaList}</ButtonLink>
            {brand.collabUrl
              ? <ButtonLink href={brand.collabUrl} variant="outline" pill>{b.ctaTalk}</ButtonLink>
              : <Link href={toolHref('quarn_registry_search')} className="arrow-link">{b.ctaBrowse} <ArrowRight aria-hidden /></Link>}
          </div>
        </div>

        <div>
          <div className="bld-card" aria-hidden>
            <div className="bld-top">
              <span className="bld-url">your-tool.xyz/mcp</span>
              <Badge size="sm" tone="healthy">Listed</Badge>
            </div>
            <div className="bld-score"><b>86</b><span>trust score</span></div>
            <ul className="bld-parts">
              {b.parts.map((p) => (
                <li key={p.k}><span>{p.k}</span><span className="bar"><i style={{ transform: `scaleX(${p.v})` }} /></span><span className="w">{p.w}</span></li>
              ))}
            </ul>
            <div className="bld-tools">
              {b.tools.map((t) => <span key={t.n} className="bld-tool"><code>{t.n}</code><Badge size="sm" tone={t.write ? 'decaying' : 'neutral'}>{t.write ? 'write' : 'read'}</Badge></span>)}
            </div>
            <p className="bld-note">Example entry. Write tools declare the contracts they touch.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
