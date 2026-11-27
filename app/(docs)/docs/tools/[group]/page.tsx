import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Badge from '@/components/ui/Badge';
import DocArticle from '@/components/docs/DocArticle';
import { TOOL_GROUPS } from '@/lib/docs-nav';
import { toolCatalog } from '@/lib/site-data';

export function generateStaticParams() {
  return TOOL_GROUPS.map((g) => ({ group: g.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ group: string }> }): Promise<Metadata> {
  const { group } = await params;
  const g = TOOL_GROUPS.find((x) => x.id === group);
  return g ? { title: `${g.title} tools`, description: g.lead } : {};
}

export default async function ToolGroupDoc({ params }: { params: Promise<{ group: string }> }) {
  const { group } = await params;
  const g = TOOL_GROUPS.find((x) => x.id === group);
  if (!g) notFound();
  const tools = toolCatalog.filter((t) => t.group === g.group);
  return (
    <DocArticle slug={`/tools/${g.id}`} title={`${g.title} tools`} toc={tools.map((t) => ({ id: t.name, label: t.name, level: 2 as const }))}>
      <p>{tools.length} {tools.length === 1 ? 'tool' : 'tools'}. Each entry is generated from the MCP server&rsquo;s own definition, so it says exactly what your agent sees. Link to any tool with its name as the anchor.</p>
      {tools.map((t) => (
        <div key={t.name} id={t.name} className="tool">
          <div className="tool-h">
            <h2 className="dx-tool-name">{t.name}</h2>
            <Badge size="sm" tone={t.cost === 'free' ? 'healthy' : 'neutral'}>{t.cost}</Badge>
            <a className="anchor" href={`#${t.name}`} aria-label={`Link to ${t.name}`}>#</a>
          </div>
          <p>{t.text}</p>
        </div>
      ))}
    </DocArticle>
  );
}
