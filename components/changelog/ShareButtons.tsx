'use client';
import CopyButton from '../ui/CopyButton';
import { fmtDate, type Release } from '@/lib/changelog';

/** Plain markdown of a release, for pasting into an AI chat. */
function toMarkdown(r: Release, url: string) {
  const lines = [`# ${r.title} (${r.version}, ${fmtDate(r.date)})`, '', r.summary, '', `Source: ${url}`, ''];
  r.sections.forEach((s, i) => {
    lines.push(`## ${String(i + 1).padStart(2, '0')} / ${s.type}: ${s.title}`, '', ...s.body, '');
    if (s.bullets) lines.push(...s.bullets.map((b) => `- ${b}`), '');
  });
  return lines.join('\n');
}

export default function ShareButtons({ r }: { r: Release }) {
  const url = `https://quarn.xyz/changelog/${r.slug}`;
  return (
    <div className="art-actions">
      <CopyButton text={url} label="Copy link" what="article link" className="copy" />
      <CopyButton text={toMarkdown(r, url)} label="Copy for AI" what="article as markdown" className="copy" />
    </div>
  );
}
