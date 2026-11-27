import { CHAINS, slugsOf } from '../lib/chains'

const chainKey = process.argv[2]
const pool = process.argv[3]
if (!chainKey || !pool) { console.log('usage: npx tsx scripts/probe-sources.ts <chain> <poolId>'); process.exit(1) }

const slugs = slugsOf(chainKey)
if (!slugs) { console.log(`chain "${chainKey}" is not in lib/chains.ts yet`); process.exit(1) }

const hit = async (name: string, url: string, headers: Record<string, string> = {}) => {
  const t0 = Date.now()
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(12_000) })
    console.log(`${res.ok ? 'OK  ' : 'HTTP'} ${name} ${res.status} (${Date.now() - t0}ms) ${(await res.text()).slice(0, 200)}`)
  } catch (e) {
    console.log(`FAILED ${name}: ${String((e as Error).message).slice(0, 160)}`)
  }
}

console.log('daftar chain:', Object.keys(CHAINS).join(', '))

if (slugs.dexpaprika) {
  await hit('dexpaprika', `https://api.dexpaprika.com/networks/${slugs.dexpaprika}/pools/${pool}/ohlcv?start=${Math.floor(Date.now() / 1000) - 3600}&end=${Math.floor(Date.now() / 1000)}&interval=1m&limit=60`)
} else console.log('SKIP dexpaprika: chain has no slug')

if (slugs.dexscreener) {
  await hit('dexscreener', `https://io.dexscreener.com/dex/chart/${process.env.DEXSCREENER_PATH ?? 'amm/v2'}/${slugs.dexscreener}/${pool}?res=1m&limit=60&cb=60`)
} else console.log('SKIP dexscreener: chain has no slug')

if (slugs.gt) {
  await hit('geckoterminal', `https://api.geckoterminal.com/api/v2/networks/${slugs.gt}/pools/${pool}/ohlcv/minute/1?aggregate=1&limit=5&currency=token`)
} else console.log('SKIP geckoterminal: chain has no slug')

if (process.env.GOLDRUSH_KEY && process.env.GOLDRUSH_OHLC_PATH && slugs.goldrush) {
  const path = process.env.GOLDRUSH_OHLC_PATH.replace('{chain}', slugs.goldrush).replace('{pool}', pool).replace('{tf}', '1m').replace('{limit}', '5')
  await hit('goldrush', `https://api.covalenthq.com/v1${path}`, { Authorization: `Bearer ${process.env.GOLDRUSH_KEY}` })
} else console.log('SKIP goldrush: env not set or chain has no slug')

await hit('dexpaprika networks', 'https://api.dexpaprika.com/networks')
