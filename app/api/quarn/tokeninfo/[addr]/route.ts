import { NextResponse } from 'next/server';
import { fail } from '@/lib/server/quarn';
import { tokenInfo } from '@/lib/tokeninfo';
import { limit } from '@/lib/server/ratelimit';

/** Top 10 / dev / snipers share and DexScreener "Paid" status for one token. */
export async function GET(req: Request, { params }: { params: Promise<{ addr: string }> }) {
  // 'chain' (120/min), not 'heavy' (20/min): a feed shows 60+ rows, and almost every answer comes from the cache
  const blocked = await limit('chain'); if (blocked) return blocked;
  const { addr } = await params;
  if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) return fail(400, 'INVALID_ADDRESS', 'paste a 0x + 40 hex address');
  const sp = new URL(req.url).searchParams;
  const born = Number(sp.get('born')) || null;
  const creator = /^0x[0-9a-fA-F]{40}$/.test(sp.get('creator') ?? '') ? sp.get('creator') : null;
  try {
    return NextResponse.json({ data: await tokenInfo(addr, { bornAt: born, creator }) }, { headers: { 'cache-control': 'public, max-age=30' } });
  } catch {
    return fail(503, 'RPC_BUSY', 'token facts are not reachable right now');
  }
}
