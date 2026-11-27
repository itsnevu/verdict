import Link from 'next/link';
import { docLink, toolCatalog } from '@/lib/site-data';

/** One-line marquee of every MCP tool. The second copy only exists to loop and is hidden from assistive tech. */
export default function ToolMarquee() {
  const row = (hidden: boolean) => (
    <ul className="mq-list" style={{ display: 'flex' }} aria-hidden={hidden || undefined}>
      {toolCatalog.map((t) => (
        <li key={t.name}>
          <Link href={docLink(t.name)} className="mq-item" tabIndex={hidden ? -1 : undefined}><i aria-hidden />{t.name}</Link>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="mq" aria-label={`All ${toolCatalog.length} MCP tools`} role="region">
      <div className="mq-track">
        {row(false)}
        {row(true)}
      </div>
    </div>
  );
}
