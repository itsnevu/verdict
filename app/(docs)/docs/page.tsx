import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Mark } from '@/components/Logo';
import Icon from '@/components/ui/Icon';
import { DOC_FLAT, TOOL_GROUPS } from '@/lib/docs-nav';
import { docsHref, siteHref, toolCatalog } from '@/lib/site-data';

export const metadata: Metadata = {
  title: { absolute: 'Quarn Documentation' },
  description: `Connect Quarn to your agent and look up all ${toolCatalog.length} MCP tools, QUARN.md rules, the HTTP API and QuarnOracle.`,
};

const GUIDES = TOOL_GROUPS.filter((g) => g.id !== 'account');
const REFS = ['/rules', '/http-api', '/oracle', '/scoring', '/extension'].map((s) => DOC_FLAT.find((d) => d.slug === s)!);

/** Static skeleton art for a guide card: tilted rows of text-free cards. Decorative. */
function CardArt({ icon }: { icon: string }) {
  return (
    <div className="dx-card-art" aria-hidden>
      <div className="dx-card-grid">
        {Array.from({ length: 5 }, (_, r) => (
          <div key={r} className="sm2-row">
            {Array.from({ length: 3 }, (_, c) => (
              <div key={c} className="sk"><span className="sk-ic"><Icon name={icon} className="" /></span><span className="sk-l"><i style={{ width: `${55 + ((r + c) % 3) * 14}%` }} /><i style={{ width: '36%' }} /></span><i className="sk-r" /></div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function DocsHome() {
  return (
    <div className="dx-home">
      <p className="dx-home-label"><Mark size={22} /> Documentation</p>
      <h1 className="dx-home-h1">Your guide to Quarn.</h1>
      <p className="dx-home-lead">Connect your agent and get a rating before every onchain action.</p>
      <div className="cta-row">
        <Link href={docsHref('/connect')} className="btn btn-primary sm">Connect your agent</Link>
        <Link href={docsHref('/tools/judge')} className="arrow-link">Tool reference <ArrowRight aria-hidden /></Link>
      </div>

      <h2 className="dx-home-h2">Explore the guides</h2>
      <div className="dx-cards">
        {GUIDES.map((g) => (
          <Link key={g.id} href={docsHref(`/tools/${g.id}`)} className="dx-card">
            <CardArt icon={g.icon} />
            <span className="dx-card-body">
              <Icon name={g.icon} className="dx-card-ic" />
              <b>{g.title}</b>
              <span>{g.lead} {toolCatalog.filter((t) => t.group === g.group).length} tools.</span>
            </span>
            <ArrowRight className="dx-card-go" aria-hidden />
          </Link>
        ))}
      </div>

      <h2 className="dx-home-h2">Useful references</h2>
      <ul className="dx-refs">
        {REFS.map((r) => (
          <li key={r.slug}><Link href={docsHref(r.slug)}><Icon name={r.icon} /><span><b>{r.title}</b><small>{r.lead}</small></span><ArrowRight aria-hidden className="go" /></Link></li>
        ))}
        <li><Link href={siteHref('/changelog')}><Icon name="history" /><span><b>Changelog</b><small>Every build and what changed.</small></span><ArrowRight aria-hidden className="go" /></Link></li>
      </ul>
    </div>
  );
}
