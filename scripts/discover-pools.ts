import fs from 'node:fs'
import { gtGet } from '../lib/gt'

type Manager = Record<string, string>

const managers: Manager = JSON.parse(
  fs.existsSync('data/managers.json') ? fs.readFileSync('data/managers.json', 'utf8') : '{}'
)

const out: any[] = []

for (let page = 1; page <= 3; page++) {
  const raw = await gtGet(`/networks/elysium/pools?page=${page}&sort=h24_volume_usd_desc`)
  const body = JSON.parse(raw)
  for (const p of body?.data ?? []) {
    const name: string = p?.attributes?.name ?? ''
    const dex: string = p?.relationships?.dex?.data?.id ?? ''
    const pool: string = p?.attributes?.address ?? ''
    const base: string = (p?.relationships?.base_token?.data?.id ?? '').replace(/^elysium_/, '')
    const quote: string = (p?.relationships?.quote_token?.data?.id ?? '').replace(/^elysium_/, '')
    const manager = managers[dex]
    if (!pool || !base || !quote) continue
    out.push({ pool, kind: 'v4', dex, manager: manager ?? null, base, quote })
  }
}

fs.mkdirSync('data', { recursive: true })
fs.writeFileSync('data/pools.raw.json', JSON.stringify(out, null, 2))
const noMgr = [...new Set(out.filter((r) => !r.manager).map((r) => r.dex))]
console.log(`pool ditemukan: ${out.length}`)
console.log(`dex tanpa manager (isi data/managers.json): ${noMgr.join(', ') || 'tidak ada'}`)
console.log('base/quote belum diurutkan, base_is_token0 belum diisi — lengkapi sebelum seed')
