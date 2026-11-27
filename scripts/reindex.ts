import { db } from '../lib/db'

const ok = db.prepare('SELECT count(*) AS n FROM pools WHERE start_block IS NOT NULL').get() as any
if (!ok.n) { console.log('no pool has a start_block yet'); process.exit(1) }

const run = db.transaction(() => {
  db.exec('DELETE FROM swaps')
  db.exec('DELETE FROM ohlcv')
  db.prepare('UPDATE pools SET last_indexed_block = start_block').run()
})
run()
console.log(`re-index queued for ${ok.n} pool(s)`)
