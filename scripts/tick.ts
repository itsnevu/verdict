import { db } from '../lib/db'
import { fetchLogs } from '../lib/logsource'
import { rawCall } from '../lib/rpc/proxy'
import { rebuildBuckets } from '../lib/candles'
import { batch } from '../lib/rpcbatch'

const V4_SWAP = '0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f'
const V2_SWAP = '0xd78ad95fa46c994b6551d0da85fc275fe613ce37657fb8d5e3d130840159d822'
const MIN_SPAN = 100
const MAX_SPAN = 1000

const g = globalThis as any
if (!g.__tick) g.__tick = { running: false, span: new Map<string, number>(), started: false }

export function startTick() {
  if (g.__tick.started) return
  g.__tick.started = true
  setInterval(() => { void tick() }, 10_000).unref?.()
  // its own loop: a tick that is catching up on 44 pools behind the shared RPC queue can run for minutes
  setInterval(() => { void fillLoop() }, 5_000).unref?.()
}

let filling = false
async function fillLoop() {
  if (filling) return
  filling = true
  try { await fillTraders() } catch { /* next round */ } finally { filling = false }
}

async function tick() {
  if (g.__tick.running) return
  g.__tick.running = true
  try {
    const pools = db.prepare(
      'SELECT chain, pool, kind, manager, pool_id, base_is_token0, last_indexed_block, dec_base, dec_quote FROM pools WHERE manager IS NOT NULL'
    ).all() as { chain: string; pool: string; kind: string; manager: string; pool_id: string | null; base_is_token0: number | null; last_indexed_block: number; dec_base: number | null; dec_quote: number | null }[]

    if (!pools.length) return
    const latest = Number(await rawCall('eth_blockNumber', [], 'bg'))

    for (const p of pools) {
      try {
        let from = p.last_indexed_block + 1
        let span = g.__tick.span.get(p.pool) ?? MAX_SPAN
        const isV4 = p.kind === 'v4'

        while (from <= latest) {
          const to = Math.min(from + span - 1, latest)
          const logs = await fetchLogs({
            address: p.manager,
            topic0: isV4 ? V4_SWAP : V2_SWAP,
            topic1: isV4 && p.pool_id ? p.pool_id : undefined,
            from, to,
          })
          await ensureBlocks(logs)
          insertLogs(p, logs)
          rebuildBuckets(p.chain, p.pool, logs.map((l: any) => Number(l.__ts)).filter(Boolean))
          db.prepare('UPDATE pools SET last_indexed_block = ? WHERE pool = ?').run(to, p.pool)
          from = to + 1
          span = Math.min(MAX_SPAN, Math.round(span * 1.5))
          g.__tick.span.set(p.pool, span)
        }
      } catch (e) {
        const span = g.__tick.span.get(p.pool) ?? MAX_SPAN
        g.__tick.span.set(p.pool, Math.max(MIN_SPAN, Math.floor(span / 2)))
        db.prepare('INSERT INTO index_errors (ts, pool, reason) VALUES (?, ?, ?)')
          .run(Date.now(), p.pool, String((e as Error).message).slice(0, 200))
      }
    }
  } catch {
    // retried on the next tick
  } finally {
    g.__tick.running = false
  }
}

// background lookups go to a second RPC so they never spend the primary's rate limit (Kinetiq answers 429 on bursts)
const BG_RPC = process.env.ELYSIUM_BG_RPC_URL || 'https://elysium-rpc.publicnode.com'

/** Trader of each swap = sender of its transaction. Newest first, 300 transactions per tick, batched. */
async function fillTraders() {
  const txs = (db.prepare('SELECT DISTINCT tx_hash FROM swaps WHERE trader IS NULL ORDER BY block DESC LIMIT 300').all() as { tx_hash: string }[]).map((r) => r.tx_hash)
  if (!txs.length) return
  const got = await batch(txs.map((h) => ({ method: 'eth_getTransactionByHash', params: [h] })), BG_RPC)
  const set = db.prepare('UPDATE swaps SET trader = ? WHERE tx_hash = ?')
  db.transaction(() => {
    txs.forEach((h, i) => {
      const from = (got[i] as { from?: string } | null)?.from
      if (from) set.run(from.toLowerCase(), h)
    })
  })()
}

async function ensureBlocks(logs: any[]) {
  const blocks = [...new Set(logs.map((l) => Number(l.blockNumber)))]
  const missing = blocks.filter((b) => !db.prepare('SELECT 1 FROM blocks WHERE block = ?').get(b))
  const insB = db.prepare('INSERT OR IGNORE INTO blocks (block, ts) VALUES (?, ?)')
  const tsOf = db.prepare('SELECT ts FROM blocks WHERE block = ?')

  for (const b of missing) {
    try {
      const blk: any = await rawCall('eth_getBlockByNumber', ['0x' + b.toString(16), false], 'bg')
      insB.run(b, Number(blk.timestamp))
    } catch {
      insB.run(b, Math.floor(Date.now() / 1000))
    }
  }
  for (const l of logs) l.__ts = (tsOf.get(Number(l.blockNumber)) as any)?.ts ?? Math.floor(Date.now() / 1000)
}

const word = (d: string, i: number) => BigInt('0x' + d.slice(2 + i * 64, 2 + (i + 1) * 64))
const signed256 = (v: bigint) => (v >= 1n << 255n ? v - (1n << 256n) : v)

function priceFromSqrt(sqrt: bigint, baseIsToken0: boolean) {
  const Q96 = 1n << 96n
  const scaled = (sqrt * sqrt * 10n ** 18n) / (Q96 * Q96)
  const raw = Number(scaled) / 1e18
  return baseIsToken0 ? raw : 1 / raw
}

function insertLogs(p: { chain: string; pool: string; kind: string; base_is_token0: number | null; dec_base: number | null; dec_quote: number | null }, logs: any[]) {
  if (!logs.length) return
  const stmt = db.prepare(`INSERT OR IGNORE INTO swaps
    (chain, tx_hash, log_index, block, ts, pool, sender, side, amount0, amount1, price_quote)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)

  const run = db.transaction((rows: any[]) => {
    for (const l of rows) {
      const d = String(l.data)
      const sender = '0x' + String(l.topics?.[2] ?? '').slice(26).toLowerCase()
      let a0: bigint, a1: bigint, price: number | null = null

      if (p.kind === 'v4') {
        a0 = signed256(word(d, 0))
        a1 = signed256(word(d, 1))
        const sqrt = word(d, 2)
        if (sqrt > 0n) price = priceFromSqrt(sqrt, p.base_is_token0 === 1)
        if (price !== null) price = price * 10 ** ((p.dec_base ?? 18) - (p.dec_quote ?? 18))
      } else {
        const i0 = word(d, 0), i1 = word(d, 1), o0 = word(d, 2), o1 = word(d, 3)
        a0 = i0 > 0n ? i0 : -o0
        a1 = i1 > 0n ? i1 : -o1
      }

      stmt.run(p.chain, l.transactionHash, Number(l.logIndex), Number(l.blockNumber), Number(l.__ts),
        p.pool, sender, a0 > 0n ? 'in0' : 'in1', a0.toString(), a1.toString(), price)
    }
  })
  run(logs)
}
