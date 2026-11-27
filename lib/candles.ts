import { db } from './db'

export type Candle = { t: number; o: number; h: number; l: number; c: number; v: number }

export const TFS: Record<string, number> = {
  '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, D: 86400,
}

export function fromDb(chain: string, pool: string, tf: string, limit: number): Candle[] {
  const rows = db.prepare(
    `SELECT bucket_ts AS t, o, h, l, c, v FROM ohlcv
     WHERE chain = ? AND pool = ? AND tf = ? ORDER BY bucket_ts DESC LIMIT ?`
  ).all(chain, pool, tf, limit) as Candle[]
  return rows.reverse()
}

export function merge(base: Candle[], extra: Candle[]): Candle[] {
  const map = new Map(base.map((c) => [c.t, c]))
  for (const c of extra) {
    if (!Number.isFinite(c.t) || !Number.isFinite(c.c)) continue
    if (!map.has(c.t)) map.set(c.t, c)
  }
  return [...map.values()].sort((a, b) => a.t - b.t)
}

const ins = () => db.prepare(`INSERT INTO ohlcv (chain, pool, tf, bucket_ts, o, h, l, c, v, source)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'own')
  ON CONFLICT(pool, tf, bucket_ts) DO UPDATE SET
    o = excluded.o, h = excluded.h, l = excluded.l, c = excluded.c,
    v = excluded.v, source = 'own', chain = excluded.chain`)

export function rebuildBuckets(chain: string, pool: string, stamps: number[]) {
  if (!stamps.length) return
  const stmt = ins()
  const run = db.transaction((list: number[]) => {
    for (const ts of list) {
      for (const [tf, sec] of Object.entries(TFS)) {
        const bucket = Math.floor(ts / sec) * sec
        const rows = db.prepare(
          `SELECT price_quote AS p, amount0 FROM swaps
           WHERE chain = ? AND pool = ? AND ts >= ? AND ts < ? AND price_quote IS NOT NULL ORDER BY ts`
        ).all(chain, pool, bucket, bucket + sec) as { p: number; amount0: string }[]

        if (!rows.length) continue
        const px = rows.map((r) => r.p)
        const v = rows.reduce((s, r) => s + Math.abs(Number(r.amount0)) / 1e18, 0)
        stmt.run(chain, pool, tf, bucket, px[0], Math.max(...px), Math.min(...px), px[px.length - 1], v)
      }
    }
  })
  run([...new Set(stamps)])
}
