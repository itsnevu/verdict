import fs from 'node:fs'
import { db } from '../lib/db'
import { migrate } from '../lib/db/migrate'
import { ethCall } from '../lib/rpc/proxy'
import { guardUpstreams } from '../lib/rpc/upstreams'

type Row = { pool: string; kind?: 'v4' | 'v2' | 'v3'; manager: string; pool_id?: string; token0: string; token1: string; base: string; quote: string; base_is_token0: 0 | 1; fee?: number; start?: number }

const rows: Row[] = JSON.parse(fs.readFileSync('data/pools.json', 'utf8'))

/** decimals() via eth_call (selector 0x313ce567); native HYPE (zero address) is 18; unknown stays null. */
const decCache = new Map<string, number | null>()
async function decimalsOf(token: string): Promise<number | null> {
  const t = token.toLowerCase()
  if (/^0x0{40}$/.test(t)) return 18
  if (decCache.has(t)) return decCache.get(t)!
  let v: number | null = null
  try {
    const raw = await ethCall(t, '0x313ce567')
    const n = raw && raw !== '0x' ? Number(BigInt(raw)) : NaN
    v = Number.isInteger(n) && n >= 0 && n <= 36 ? n : null
  } catch { v = null }
  decCache.set(t, v)
  return v
}

async function main() {
  migrate()
  // outside the Next server nothing has verified the RPC upstreams yet; without this every call is refused
  await guardUpstreams()
  const stmt = db.prepare(`INSERT INTO pools (pool, kind, manager, pool_id, token0, token1, base, quote, base_is_token0, fee, last_indexed_block, dec_base, dec_quote, start_block)
    VALUES (@pool, @kind, @manager, @pool_id, @token0, @token1, @base, @quote, @base_is_token0, @fee, @start, @dec_base, @dec_quote, @start)
    ON CONFLICT(pool) DO UPDATE SET manager = @manager, pool_id = @pool_id, base = @base, quote = @quote, base_is_token0 = @base_is_token0,
      dec_base = @dec_base, dec_quote = @dec_quote, start_block = @start`)

  for (const r of rows) {
    const [dec_base, dec_quote] = await Promise.all([decimalsOf(r.base), decimalsOf(r.quote)])
    stmt.run({ kind: 'v4', pool_id: null, fee: null, ...r, dec_base, dec_quote, start: r.start ?? 0 })
  }
  const unknown = [...decCache.entries()].filter(([, v]) => v === null).map(([k]) => k)
  console.log(`seed: ${rows.length} pool`)
  if (unknown.length) console.log(`decimals tidak terbaca (dipakai 18): ${unknown.join(', ')}`)
}

main().catch((e) => { console.error(e); process.exit(1) })
