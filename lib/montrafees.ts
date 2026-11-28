/**
 * What each Montra fee recipient has actually received, read from the chain. Montra's page data only totals holder
 * rewards (`rewardsReceived` is "0" for creator, wallet and splitter recipients), so the dashboard reads the claims.
 *
 * How Montra pays (checked on chain, 28 Nov 2026): every swap's fee is taken by the Montra hook
 * 0x6b1216a40b65c83e9c9e18a562c446697b8cf8ec as a Uniswap v4 claim and held there; the recipient claims it later.
 * Each claim emits hook event 0x8e516b1b… with topic1 = poolId, topic2 = recipient, data = amount in the pool's
 * quote asset (18 decimals: HYPE or KNTQ). Proof: a LiquidV claim of 49.249916 HYPE raised the creator's balance by
 * 49.249828 in that block (the difference is the gas they paid); BLOB's summed claims equal Montra's own
 * rewardsReceived to the last digit. One eth_getLogs (topic1 = every poolId) covers all pools and their whole history.
 */
const RPC = process.env.ELYSIUM_RPC_URL || 'https://rpc.elysium.kinetiq.xyz'
export const MONTRA_HOOK = '0x6b1216a40b65c83e9c9e18a562c446697b8cf8ec'
export const MONTRA_CLAIM = '0x8e516b1bd244658d81db3afcb0a968075b1d535a0e97d62254d5fb333e0e3ec7'

const g = globalThis as unknown as { __montraClaims?: { at: number; key: string; v: Map<string, bigint> } }

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  let last = 'rpc error'
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(15_000) })
      const j = (await r.json()) as { result?: T; error?: { message?: string } }
      if (j.result !== undefined) return j.result
      last = j.error?.message ?? `http ${r.status}`
      if (!/rate|limit|too many|capacity/i.test(last)) break
    } catch (e) { last = (e as Error).message }
    await new Promise((s) => setTimeout(s, 800 * (i + 1)))
  }
  throw new Error(last)
}

/** Pure: sum of claimed amounts per poolId (lowercase) from raw hook logs. */
export function sumClaims(logs: { topics: string[]; data: string }[]): Map<string, bigint> {
  const out = new Map<string, bigint>()
  for (const l of logs) {
    if (l.topics[0]?.toLowerCase() !== MONTRA_CLAIM || !l.topics[1] || l.data.length < 66) continue
    const pool = l.topics[1].toLowerCase()
    out.set(pool, (out.get(pool) ?? 0n) + BigInt('0x' + l.data.slice(2, 66)))
  }
  return out
}

/** Claimed so far per poolId, in the quote asset's smallest unit. Cached 10 minutes; the last good answer on failure. */
export async function montraClaims(poolIds: string[]): Promise<Map<string, bigint>> {
  const pools = [...new Set(poolIds.map((p) => p.toLowerCase()).filter((p) => /^0x[0-9a-f]{64}$/.test(p)))].sort()
  const key = pools.join(',')
  const hit = g.__montraClaims
  if (hit && hit.key === key && Date.now() - hit.at < 10 * 60_000) return hit.v
  if (!pools.length) return new Map()
  try {
    const head = await rpc<string>('eth_blockNumber', [])
    const logs = await rpc<{ topics: string[]; data: string }[]>('eth_getLogs', [{ address: MONTRA_HOOK, topics: [MONTRA_CLAIM, pools], fromBlock: '0x0', toBlock: head }])
    const v = sumClaims(logs)
    g.__montraClaims = { at: Date.now(), key, v }
    return v
  } catch {
    return hit?.v ?? new Map()
  }
}
