import { NextResponse } from 'next/server';

const RPC = process.env.ELYSIUM_RPC_URL ?? 'https://rpc.elysium.kinetiq.xyz';
const TTL = 3_000;

const g = globalThis as unknown as { __block?: { at: number; v: number | null }; __blockJob?: Promise<number | null> };

/**
 * Latest Elysium block, for the dashboard status bar. One RPC read per 3 s shared by every viewer (every open dashboard
 * asks every 8 s; uncached, a crowd of viewers would spend the RPC quota the charts and token facts need).
 */
export async function GET() {
  const c = g.__block;
  if (c && Date.now() - c.at < TTL) return NextResponse.json({ block: c.v }, { headers: { 'cache-control': 'no-store' } });
  g.__blockJob ??= fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] }), cache: 'no-store', signal: AbortSignal.timeout(6000) })
    .then((r) => r.json() as Promise<{ result?: string }>)
    .then((j) => { const v = j.result ? parseInt(j.result, 16) : null; if (v) g.__block = { at: Date.now(), v }; return v; })
    .catch(() => null)
    .finally(() => { g.__blockJob = undefined; });
  const v = await g.__blockJob;
  return NextResponse.json({ block: v ?? c?.v ?? null }, { headers: { 'cache-control': 'no-store' } });
}
