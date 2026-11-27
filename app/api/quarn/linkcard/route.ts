import { NextResponse } from 'next/server';
import { fail } from '@/lib/server/quarn';
import { limit } from '@/lib/server/ratelimit';
import { linkCard, parseLink, type LinkCard } from '@/lib/linkcard';

export const dynamic = 'force-dynamic';

/** Preview card for an X profile, an X post or a GitHub repo / user (hover cards on launch rows). ?u= is the link. */
export async function GET(req: Request) {
  const blocked = await limit('chain'); if (blocked) return blocked;
  const p = parseLink(new URL(req.url).searchParams.get('u'));
  if (!p) return fail(400, 'NOT_PREVIEWABLE', 'pass an x.com or github.com link');
  const c = await linkCard(p);
  if (!c) return fail(404, 'NO_PREVIEW', 'nothing public to show for this link');
  // every image goes through our proxy: the card never loads third-party URLs straight into the page
  const img = (u: string | null) => (u ? `/api/quarn/img?u=${encodeURIComponent(u)}` : null);
  const out: LinkCard = c.kind === 'x-profile' ? { ...c, avatar: img(c.avatar), banner: img(c.banner) }
    : c.kind === 'x-post' ? { ...c, image: img(c.image), author: { ...c.author, avatar: img(c.author.avatar) } }
    : { ...c, avatar: img(c.avatar) };
  return NextResponse.json({ data: out }, { headers: { 'cache-control': 'private, max-age=600' } });
}
