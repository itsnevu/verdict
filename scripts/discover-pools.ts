import fs from 'node:fs'
import { gtGet } from '../lib/gt'

/**
 * Builds data/pools.json for `npm run seed`.
 * Pools come from GeckoTerminal (top by 24h volume). For Uniswap v4 the GT "address" is the poolId;
 * the PoolManager that owns it is learned on-chain from recent Swap logs, and token0 is the lower
 * of the two currency addresses (v4 sorts them), which gives base_is_token0.
 */
const RPC = process.env.ELYSIUM_RPC_URL || 'https://rpc.elysium.kinetiq.xyz'
const V4_SWAP = '0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f'
const LOOKBACK = Number(process.env.LOOKBACK ?? 20_000)
const PAGES = Number(process.env.PAGES ?? 3)

async function rpc(method: string, params: unknown[]) {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })
    const j: any = await r.json().catch(() => null)
    if (j?.result !== undefined) return j.result
    await new Promise((s) => setTimeout(s, 1500 * (i + 1)))
  }
  throw new Error(`rpc ${method} failed`)
}

let latest = 0
async function managersById(): Promise<Map<string, string>> {
  latest = Number(await rpc('eth_blockNumber', []))
  const out = new Map<string, string>()
  for (let to = latest; to > latest - LOOKBACK; to -= 2000) {
    const from = Math.max(0, to - 1999)
    const logs: any[] = await rpc('eth_getLogs', [{ fromBlock: '0x' + from.toString(16), toBlock: '0x' + to.toString(16), topics: [V4_SWAP] }])
    for (const l of logs) if (!out.has(l.topics[1])) out.set(String(l.topics[1]).toLowerCase(), String(l.address).toLowerCase())
  }
  return out
}

async function gtPage(page: number) {
  for (let i = 0; i < 5; i++) {
    try { return JSON.parse(await gtGet(`/networks/elysium/pools?page=${page}&sort=h24_volume_usd_desc`)) } catch { await new Promise((s) => setTimeout(s, 15_000)) }
  }
  throw new Error(`gt page ${page} failed`)
}

async function main() {
  const byId = await managersById()
  console.log(`v4 pools seen on-chain (last ${LOOKBACK} blocks): ${byId.size}`)
  const out: any[] = []
  const skipped: string[] = []
  for (let page = 1; page <= PAGES; page++) {
    const body = await gtPage(page)
    for (const p of body?.data ?? []) {
      const pool = String(p?.attributes?.address ?? '').toLowerCase()
      const dex = String(p?.relationships?.dex?.data?.id ?? '')
      const base = String(p?.relationships?.base_token?.data?.id ?? '').replace(/^elysium_/, '').toLowerCase()
      const quote = String(p?.relationships?.quote_token?.data?.id ?? '').replace(/^elysium_/, '').toLowerCase()
      if (!pool || !base || !quote) continue
      if (!/^0x[0-9a-f]{64}$/.test(pool)) { skipped.push(`${p?.attributes?.name} (${dex}, not v4)`); continue }
      const manager = byId.get(pool)
      if (!manager) { skipped.push(`${p?.attributes?.name} (${dex}, no recent swaps)`); continue }
      const [token0, token1] = BigInt(base) < BigInt(quote) ? [base, quote] : [quote, base]
      out.push({ pool, kind: 'v4', manager, pool_id: pool, token0, token1, base, quote, base_is_token0: base === token0 ? 1 : 0, start: latest - LOOKBACK, name: p?.attributes?.name, dex })
    }
  }
  fs.mkdirSync('data', { recursive: true })
  fs.writeFileSync('data/pools.json', JSON.stringify(out, null, 2))
  console.log(`pools.json: ${out.length} pool`)
  if (skipped.length) console.log(`skipped ${skipped.length}:\n  ${skipped.join('\n  ')}`)
}

main().catch((e) => { console.error(e); process.exit(1) })
