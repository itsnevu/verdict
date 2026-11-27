import { NextResponse } from 'next/server';
import { fail } from '@/lib/server/quarn';
import { limit } from '@/lib/server/ratelimit';

export const dynamic = 'force-dynamic';

const RPC = process.env.ELYSIUM_RPC_URL ?? 'https://rpc.elysium.kinetiq.xyz';

/** A wallet's native HYPE balance on Elysium (the gas coin, which no Transfer log ever shows). */
export async function GET(req: Request) {
  const blocked = await limit('chain'); if (blocked) return blocked;
  const a = (new URL(req.url).searchParams.get('address') ?? '').toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(a)) return fail(400, 'INVALID_ADDRESS', 'paste a 0x + 40 hex address');
  try {
    const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getBalance', params: [a, 'latest'] }), signal: AbortSignal.timeout(8000), cache: 'no-store' });
    const j = (await r.json()) as { result?: string };
    if (!j.result) throw new Error('no result');
    return NextResponse.json({ data: { symbol: 'HYPE', amount: Number(BigInt(j.result)) / 1e18 } }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return fail(503, 'RPC_BUSY', 'the Elysium RPC did not answer');
  }
}
