'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { BadgeCheck, Bookmark, CalendarDays, ExternalLink, GitFork, Globe, Heart, MessageCircle, Repeat2, Star, TriangleAlert } from 'lucide-react';
import type { LinkCard } from '@/lib/linkcard';

/** previewable: X profiles and posts, GitHub repos and users, and any other website (its domain age) */
export const previewable = (u: string | null | undefined) => !!u && /^(https?:\/\/)?[a-z0-9.-]+\.[a-z]{2,}(\/|$|\?)/i.test(u.trim()) && !/^(https?:\/\/)?(www\.)?t\.me\//i.test(u.trim());

const memo = new Map<string, Promise<LinkCard | null>>();
/** A found card is kept for the page's life; a miss is forgotten, so the next hover asks again. Gives up after 10 s. */
const load = (u: string) => {
  let p = memo.get(u);
  if (!p) {
    p = fetch(`/api/quarn/linkcard?u=${encodeURIComponent(u)}`, { signal: AbortSignal.timeout(10_000) })
      .then((r) => r.json()).then((j: { data?: LinkCard }) => j.data ?? null).catch(() => null)
      .then((v) => { if (!v) memo.delete(u); return v; });
    memo.set(u, p);
  }
  return p;
};
const hostOf = (u: string) => { try { return new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, ''); } catch { return u; } };
const n = (v: number | null | undefined) => (v == null ? '—' : v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : String(v));
const month = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : null);
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : null);
const ago = (iso: string | null) => { if (!iso) return null; const s = (Date.now() - Date.parse(iso)) / 1000; return s < 3600 ? `${Math.max(1, Math.round(s / 60))}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`; };
const X = () => <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden><path d="M18.9 2H22l-7.6 8.7L23.3 22h-7l-5.5-7.2L4.5 22H1.4l8.1-9.3L1 2h7.2l5 6.6zm-1.2 18h1.7L7.4 3.9H5.6z" /></svg>;
const GH = () => <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden><path d="M8 0C3.6 0 0 3.6 0 8c0 3.5 2.3 6.5 5.5 7.6.4.1.5-.2.5-.4v-1.4c-2.2.5-2.7-1-2.7-1-.4-.9-.9-1.2-.9-1.2-.7-.5.1-.5.1-.5.8.1 1.2.8 1.2.8.7 1.3 1.9.9 2.4.7.1-.5.3-.9.5-1.1-1.8-.2-3.6-.9-3.6-4 0-.9.3-1.6.8-2.1-.1-.2-.4-1 .1-2.1 0 0 .7-.2 2.2.8.6-.2 1.3-.3 2-.3s1.4.1 2 .3c1.5-1 2.2-.8 2.2-.8.4 1.1.2 1.9.1 2.1.5.6.8 1.3.8 2.1 0 3.1-1.9 3.7-3.6 3.9.3.3.5.8.5 1.5v2.2c0 .2.1.5.6.4C13.7 14.5 16 11.5 16 8c0-4.4-3.6-8-8-8z" /></svg>;

function Card({ c }: { c: LinkCard }) {
  if (c.kind === 'x-profile') return (
    <>
      {c.banner ? <img className="lh-banner" src={c.banner} alt="" /> : <span className="lh-banner lh-banner-empty" />}
      <div className="lh-body">
        {c.avatar && <img className="lh-av lh-av-over" src={c.avatar} alt="" />}
        <div className="lh-name"><b>{c.name}</b>{c.verified && <BadgeCheck className="lh-ver" aria-label="Verified" />}<X /></div>
        <div className="lh-handle">@{c.handle}</div>
        {c.bio && <p className="lh-text">{c.bio}</p>}
        {c.joined && <div className="lh-meta"><CalendarDays aria-hidden /> Joined {month(c.joined)}</div>}
        <div className="lh-stats"><span><b>{n(c.following)}</b> Following</span><span><b>{n(c.followers)}</b> Followers</span></div>
        <span className="lh-cta">See profile on X</span>
      </div>
    </>
  );
  if (c.kind === 'x-post') return (
    <div className="lh-body">
      <div className="lh-row">
        {c.author.avatar && <img className="lh-av" src={c.author.avatar} alt="" />}
        <div><div className="lh-name"><b>{c.author.name}</b>{c.author.verified && <BadgeCheck className="lh-ver" aria-label="Verified" />}<X /></div>
          <div className="lh-handle">@{c.author.handle}{c.author.followers != null ? ` · ${n(c.author.followers)} followers` : ''}{c.at ? ` · ${ago(c.at)}` : ''}</div></div>
      </div>
      <p className="lh-text">{c.text}</p>
      {c.image && <img className="lh-media" src={c.image} alt="" />}
      <div className="lh-meta">{when(c.at)}{c.views != null ? <> · <b>{n(c.views)}</b> views</> : null}</div>
      <div className="lh-stats lh-icons">
        <span><Heart aria-hidden />{n(c.likes)}</span><span><Repeat2 aria-hidden />{n(c.reposts)}</span><span><MessageCircle aria-hidden />{n(c.replies)}</span><span><Bookmark aria-hidden />{n(c.bookmarks)}</span>
      </div>
      <span className="lh-cta">Read more on X</span>
    </div>
  );
  if (c.kind === 'site') {
    const fresh = c.ageDays !== null && c.ageDays < 30;
    const age = c.ageDays === null ? null : c.ageDays < 1 ? 'today' : c.ageDays < 60 ? `${c.ageDays} days ago` : c.ageDays < 730 ? `${Math.round(c.ageDays / 30)} months ago` : `${(c.ageDays / 365).toFixed(1)} years ago`;
    return (
      <div className="lh-body">
        <div className="lh-name"><Globe aria-hidden /><b>{c.domain}</b></div>
        {c.registered ? (
          <div className={`lh-age ${fresh ? 'warn' : ''}`}>{fresh && <TriangleAlert aria-hidden />}Registered {age}{c.registrar ? ` · ${c.registrar}` : ''}</div>
        ) : <div className="lh-age unknown">Domain age unknown: this registry publishes no date</div>}
        {c.registered && <div className="lh-meta"><CalendarDays aria-hidden /> {when(c.registered)?.split(',').slice(0, 2).join(',')}{c.expires ? ` · expires ${month(c.expires)}` : ''}</div>}
        {fresh && <p className="lh-text lh-warn-text">A domain under 30 days old: common for fresh launches, and also for rugs.</p>}
        <span className="lh-cta">Open website</span>
      </div>
    );
  }
  if (c.kind === 'gh-repo') return (
    <div className="lh-body">
      <div className="lh-row">{c.avatar && <img className="lh-av sq" src={c.avatar} alt="" />}<div><div className="lh-name"><GH /><b>{c.name}</b></div>{c.pushedAt && <div className="lh-handle">updated {ago(c.pushedAt)}</div>}</div></div>
      {c.description && <p className="lh-text">{c.description}</p>}
      <div className="lh-stats lh-icons"><span><Star aria-hidden />{n(c.stars)}</span><span><GitFork aria-hidden />{n(c.forks)}</span>{c.language && <span>{c.language}</span>}</div>
      <span className="lh-cta">Open on GitHub</span>
    </div>
  );
  return (
    <div className="lh-body">
      <div className="lh-row">{c.avatar && <img className="lh-av" src={c.avatar} alt="" />}<div><div className="lh-name"><GH /><b>{c.name ?? c.login}</b></div><div className="lh-handle">{c.login}{c.org ? ' · organization' : ''}</div></div></div>
      {c.bio && <p className="lh-text">{c.bio}</p>}
      <div className="lh-stats"><span><b>{n(c.repos)}</b> repos</span><span><b>{n(c.followers)}</b> followers</span>{c.createdAt && <span>since {month(c.createdAt)}</span>}</div>
      <span className="lh-cta">Open on GitHub</span>
    </div>
  );
}

/**
 * Wraps a link on a launch row: hovering (or focusing) it for a moment shows what is behind it, an X profile,
 * an X post or a GitHub repo / user, without leaving the dashboard. Clicking still opens the link.
 */
export default function LinkHover({ href, label, children }: { href: string; label: string; children: ReactNode }) {
  const a = useRef<HTMLAnchorElement>(null);
  const [card, setCard] = useState<LinkCard | null | 'loading' | 'none'>(null);
  const [pos, setPos] = useState<{ left: number; top: number; up: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const over = useRef(false);
  const ok = previewable(href);

  const place = () => {
    const r = a.current?.getBoundingClientRect();
    if (!r) return;
    const w = 300, h = 360;
    const up = r.bottom + h + 12 > window.innerHeight && r.top > h;
    setPos({ left: Math.max(8, Math.min(r.left - 20, window.innerWidth - w - 8)), top: up ? r.top - 8 : r.bottom + 8, up });
  };
  const show = () => {
    if (!ok) return;
    over.current = true;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      place();
      setCard((c) => (c && c !== 'loading' && c !== 'none' ? c : 'loading'));
      void load(href).then((v) => { if (over.current) setCard(v ?? 'none'); });
    }, 280);
  };
  const hide = () => {
    over.current = false;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { if (!over.current) { setCard(null); setPos(null); } }, 160);
  };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  useEffect(() => {
    if (!pos) return;
    const off = () => { over.current = false; setCard(null); setPos(null); };
    window.addEventListener('scroll', off, true);
    return () => window.removeEventListener('scroll', off, true);
  }, [pos]);

  return (
    <>
      <a ref={a} href={href} target="_blank" rel="noreferrer" aria-label={label} onClick={(e) => e.stopPropagation()}
        onPointerEnter={show} onPointerLeave={hide} onFocus={show} onBlur={hide}>{children}</a>
      {pos && card && typeof document !== 'undefined' && createPortal(
        <a className={`lh ${pos.up ? 'up' : ''}`} href={card === 'loading' || card === 'none' ? href : card.url} target="_blank" rel="noreferrer" style={{ left: pos.left, top: pos.top }}
          onPointerEnter={() => { over.current = true; if (timer.current) clearTimeout(timer.current); }} onPointerLeave={hide} onClick={(e) => e.stopPropagation()}>
          {card === 'loading' ? <div className="lh-body"><span className="lh-load" /><span className="lh-load short" /></div>
            : card === 'none' ? <div className="lh-body"><div className="lh-name"><b>{hostOf(href)}</b></div><p className="lh-meta">No preview available right now.</p><span className="lh-cta">Open link</span></div>
            : <Card c={card} />}
          <ExternalLink className="lh-out" aria-hidden />
        </a>,
        document.body,
      )}
    </>
  );
}
