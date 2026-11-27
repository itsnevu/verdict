/**
 * Which launchpad minted a token, read from the chain: the contract called by the transaction that first minted
 * it (the factory). Known factories get their launchpad name; others use their verified contract name from the
 * explorer. A token deployed without a factory is "Wallet deploy". Results are cached for the life of the process.
 */
import { padOf, type Pad } from './launchpads'

const RPC = process.env.ELYSIUM_RPC_URL ?? 'https://rpc.elysium.kinetiq.xyz'
const EXPLORER = process.env.ELYSIUM_EXPLORER_API_URL ?? 'https://elysium.kinetiq.xyz/explorer/api'
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'
const ZERO32 = '0x' + '0'.repeat(64)
const UNI = 'https://coin-images.coingecko.com/coins/images/12504/large/uni.jpg'

const many = (pad: Pad, addrs: string[]) => Object.fromEntries(addrs.map((a) => [a, pad]))

/**
 * Factories seen on Elysium, traced from real launch transactions (Nov 2026). Sources: each launchpad's own app
 * (Volta's bundle, Boxa's /api/config, Ascend's indexer) and Bitquery's Elysium launchpad docs (Eleos).
 * 0x3ab8…e5dc is verified on the explorer as "PositionManager" but it is Volta's launcher and hook, not Uniswap's.
 */
const KNOWN: Record<string, Pad> = {
  '0x38d3ef3a06d18fa3286fb5deafe611be725fcd15': padOf('montra')!,
  ...many(padOf('ascend')!, ['0x63f6a8a8d0257c0363251a50cde8a8b1046e4d19', '0xbdb8d64452191041c4daa3ad0f64be4380fea0b1', '0xe0def4221b9840a610d4e7d55812a79a6431a8ec']),
  '0x3ab88ddc3cf2a012af88b60828edb4553697e5dc': padOf('volta')!,
  ...many(padOf('boxa')!, [
    '0xf3bae49a2019ab9dcfd43fe7b11c6f01340209c5', '0x5da7caf3bf626802f5348dde0db9dc02c72a03ed', '0x14ca5ef513a1688de9ea4981c3287a0f71cc1208',
    '0x5999c897033a2425aac81ab2a2de85e5c6350194', '0x00d4c904f74f74c6920c95e3ee807ab3c52dd205', '0xa9f082af704a8b2e0087cca2edb41e3ebf665e42',
    '0x4cd0ca25d89f3ce6510f41cecf012cd909a321f2', '0x8ca88b12bc89b58034c583f1a5df02f7e67d62e1', '0x56f810328a4e42e983f7f487f34776680d6cd7ab',
    '0xd5a7c10820446c58868a204b8979b8cc9cb2a1a3', '0xe83aabbd2e326ceaae3bdcb605b3af94ac3cf883',
  ]),
  '0x9c73d179b2911e89a4edc47cfd78765990bc6761': padOf('eleos')!,
  '0x1b8748756b2f4f56dcadcd5366e90b8c59b4609e': { name: 'HookLaunchpad', short: 'H', color: '#7FB2FF', icon: null },
  '0xca111dcdd2ce924c3378d6514fdcbc46217bca16': { name: 'Tax RWA Launchpad', short: 'T', color: '#C9A15B', icon: null },
  '0x5dc84e4cb0f9082246e92a5585c5395592b1af1f': { name: 'Bridged from HyperEVM', short: 'B', color: '#97FCE4', icon: 'https://coin-images.coingecko.com/coins/images/50882/large/hyperliquid.jpg' },
}
/** label for a factory address (null when unknown) */
export const knownFactory = (addr: string): Pad | null => KNOWN[addr.toLowerCase()] ?? null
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
      // no factory in between: a wallet deployed (or first minted) the token itself, outside any launchpad
      if (!f || f === t) pad = { name: 'Wallet deploy', short: 'W', color: '#5A6072', icon: null }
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
