/**
 * Which launchpad minted a token, read from the chain: the contract called by the transaction that first minted
 * it (the factory). Known factories get their launchpad name; others use their verified contract name from the
 * explorer. A token deployed without a factory is "Direct deploy". Results are cached for the life of the process.
 */
import type { Pad } from './launchpads'

const RPC = process.env.ELYSIUM_RPC_URL ?? 'https://rpc.elysium.kinetiq.xyz'
const EXPLORER = process.env.ELYSIUM_EXPLORER_API_URL ?? 'https://elysium.kinetiq.xyz/explorer/api'
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'
const ZERO32 = '0x' + '0'.repeat(64)
const UNI = 'https://coin-images.coingecko.com/coins/images/12504/large/uni.jpg'

/** Factories seen on Elysium (traced from real launches, Nov 2026). */
const KNOWN: Record<string, Pad> = {
  '0x38d3ef3a06d18fa3286fb5deafe611be725fcd15': { name: 'Montra', short: 'M', color: '#E8E2D0', icon: 'https://montramarkets.xyz/icon.svg' },
  '0x1b8748756b2f4f56dcadcd5366e90b8c59b4609e': { name: 'HookLaunchpad', short: 'H', color: '#7FB2FF', icon: null },
  '0xca111dcdd2ce924c3378d6514fdcbc46217bca16': { name: 'Tax RWA Launchpad', short: 'T', color: '#C9A15B', icon: null },
  '0x5dc84e4cb0f9082246e92a5585c5395592b1af1f': { name: 'Bridged from HyperEVM', short: 'B', color: '#97FCE4', icon: 'https://coin-images.coingecko.com/coins/images/50882/large/hyperliquid.jpg' },
  '0x3ab88ddc3cf2a012af88b60828edb4553697e5dc': { name: 'Uniswap v4', short: 'U', color: '#FF007A', icon: UNI },
}
export const UNISWAP_ICON = UNI

const g = globalThis as unknown as { __padchain?: Map<string, Pad | null>; __padnames?: Map<string, string | null> }
const cache = (g.__padchain ??= new Map())
const names = (g.__padnames ??= new Map())

const rpc = async (method: string, params: unknown[]) => {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(10_000) })
  return ((await r.json()) as { result?: unknown }).result
}

async function contractName(addr: string): Promise<string | null> {
  if (names.has(addr)) return names.get(addr)!
  let n: string | null = null
  try {
    const j = (await (await fetch(`${EXPLORER}?module=contract&action=getsourcecode&address=${addr}`, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; quarn)' }, signal: AbortSignal.timeout(8000) })).json()) as { result?: { ContractName?: string }[] }
    n = j.result?.[0]?.ContractName || null
  } catch { /* unverified or unreachable */ }
  names.set(addr, n)
  return n
}

const pretty = (n: string) => n.replace(/(Factory|Launcher|Deployer)$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').trim()

export async function launchpadOf(token: string, hintFromBlock?: number): Promise<Pad | null> {
  const t = token.toLowerCase()
  if (cache.has(t)) return cache.get(t)!
  let pad: Pad | null = null
  try {
    const head = parseInt(String(await rpc('eth_blockNumber', [])), 16)
    const step = 2_000_000
    // walk back window by window and keep the earliest mint; stop at the first empty window before it
    let first: { transactionHash: string } | null = null
    for (let to = head; to > 0; to -= step) {
      const from = Math.max(hintFromBlock ?? 0, to - step + 1)
      const logs = (await rpc('eth_getLogs', [{ address: t, topics: [TRANSFER, ZERO32], fromBlock: '0x' + from.toString(16), toBlock: '0x' + to.toString(16) }])) as { transactionHash: string }[] | undefined
      if (Array.isArray(logs) && logs.length) first = logs[0]!
      else if (first) break
      if (from <= (hintFromBlock ?? 0)) break
    }
    if (first) {
      const tx = (await rpc('eth_getTransactionByHash', [first.transactionHash])) as { to: string | null } | null
      const f = tx?.to?.toLowerCase() ?? null
      if (!f || f === t) pad = { name: 'Direct deploy', short: 'D', color: '#5A6072', icon: null }
      else if (KNOWN[f]) pad = KNOWN[f]!
      else if (String(await rpc('eth_getCode', [f, 'latest'])).length <= 2) pad = null // a wallet, not a factory
      else {
        const n = await contractName(f)
        pad = n && !/proxy|positionmanager|multicall|router/i.test(n)
          ? { name: pretty(n), short: n[0]!.toUpperCase(), color: '#9C7BFF', icon: null }
          : { name: `Factory ${f.slice(0, 6)}…${f.slice(-4)}`, short: 'F', color: '#8A8FA0', icon: null }
      }
    }
  } catch { return null }
  cache.set(t, pad)
  return pad
}
