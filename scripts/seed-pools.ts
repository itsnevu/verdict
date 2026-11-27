import fs from 'node:fs'
import { db } from '../lib/db'
import { migrate } from '../lib/db/migrate'

type Row = { pool: string; kind?: 'v4' | 'v2' | 'v3'; manager: string; pool_id?: string; token0: string; token1: string; base: string; quote: string; base_is_token0: 0 | 1; fee?: number }

const rows: Row[] = JSON.parse(fs.readFileSync('data/pools.json', 'utf8'))

migrate()
const stmt = db.prepare(`INSERT INTO pools (pool, kind, manager, pool_id, token0, token1, base, quote, base_is_token0, fee, last_indexed_block)
  VALUES (@pool, @kind, @manager, @pool_id, @token0, @token1, @base, @quote, @base_is_token0, @fee, @start)
  ON CONFLICT(pool) DO UPDATE SET manager = @manager, pool_id = @pool_id, base = @base, quote = @quote, base_is_token0 = @base_is_token0`)

for (const r of rows) {
  stmt.run({ kind: 'v4', pool_id: null, fee: null, start: 0, ...r })
}
console.log(`seed: ${rows.length} pool`)
