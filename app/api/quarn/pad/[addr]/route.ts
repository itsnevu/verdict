import { NextResponse } from 'next/server';
import { fail } from '@/lib/server/quarn';
import { limit } from '@/lib/server/ratelimit';
import { launchpadOf } from '@/lib/padchain';
import { montraMeta, proxied } from '@/lib/montra';

/** Launchpad that minted a token (traced onchain, cached). */
export async function GET(_req: Request, { params }: { params: Promise<{ addr: string }> }) {
  const blocked = await limit('chain'); if (blocked) return blocked;
  const { addr } = await params;
  if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) return fail(400, 'INVALID_ADDRESS', 'paste a 0x + 40 hex address');
  const [chainPad, meta] = await Promise.all([launchpadOf(addr), montraMeta(addr)]);
  const pad = meta.onMontra ? { name: 'Montra', short: 'M', color: '#E8E2D0', icon: 'https://montramarkets.xyz/icon.svg' } : chainPad;
  const taxPct = meta.onMontra ? meta.taxPct ?? null : null;
  return NextResponse.json({ data: pad ? { ...pad, icon: proxied(pad.icon), taxPct } : null }, { headers: { 'cache-control': 'public, max-age=600' } });
}
