import { NextResponse } from 'next/server';

const RPC = process.env.ELYSIUM_RPC_URL ?? 'https://rpc.elysium.kinetiq.xyz';

/** Latest Elysium block, for the dashboard status bar. */
export async function GET() {
  try {
    const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] }), cache: 'no-store', signal: AbortSignal.timeout(6000) });
    const j = (await r.json()) as { result?: string };
    return NextResponse.json({ block: j.result ? parseInt(j.result, 16) : null }, { headers: { 'cache-control': 'no-store' } });
  } catch { return NextResponse.json({ block: null }); }
}
