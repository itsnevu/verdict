import { createPublicClient, custom, defineChain, type PublicClient } from 'viem';
import { RpcLayer, splitUrls, type RpcLayerOptions } from '../rpc/client.js';

/** Multicall3 lives at the same address on every chain Quarn reads (checked on Elysium: 3 808 bytes of code). */
export const MULTICALL3 = '0xcA11bde05977b3631167028862bE2a173976CA11' as const;

/** Public Elysium endpoints (kinetiq keeps history; publicnode caps getLogs at 50 000 blocks, no archive). */
export const ELYSIUM_PUBLIC_RPCS = 'https://rpc.elysium.kinetiq.xyz,https://elysium-rpc.publicnode.com';

export interface ChainInfo { key: string; id: number; name: string; rpc: string; explorer: string; archiveRpc?: string; wideLogsRpc?: string }

/** EVM chains Quarn can read. Elysium uses RPC_URL when set. Public endpoints, no keys. */
export function chainTable(primaryRpc?: string, primaryArchive?: string): Record<string, ChainInfo> {
  return {
    // Elysium (Kinetiq): Arbitrum Orbit L2 settling to HyperEVM, gas in HYPE. Public RPC from the official docs;
    // set RPC_URL / ARCHIVE_RPC_URL to a provider endpoint (e.g. Alchemy) for production traffic and history.
    elysium: { key: 'elysium', id: 99901, name: 'Elysium', rpc: primaryRpc ?? ELYSIUM_PUBLIC_RPCS, ...(primaryArchive ? { archiveRpc: primaryArchive } : {}), explorer: 'https://elysium.kinetiq.xyz/explorer' },
    hyperevm: { key: 'hyperevm', id: 999, name: 'HyperEVM', rpc: 'https://rpc.hyperliquid.xyz/evm', explorer: 'https://hyperevmscan.io' },
    ethereum: { key: 'ethereum', id: 1, name: 'Ethereum', rpc: 'https://ethereum-rpc.publicnode.com', explorer: 'https://etherscan.io' },
    base: { key: 'base', id: 8453, name: 'Base', rpc: 'https://base-rpc.publicnode.com', explorer: 'https://basescan.org' },
    arbitrum: { key: 'arbitrum', id: 42161, name: 'Arbitrum One', rpc: 'https://arbitrum-one-rpc.publicnode.com', explorer: 'https://arbiscan.io' },
    optimism: { key: 'optimism', id: 10, name: 'OP Mainnet', rpc: 'https://optimism-rpc.publicnode.com', explorer: 'https://optimistic.etherscan.io' },
    bsc: { key: 'bsc', id: 56, name: 'BNB Chain', rpc: 'https://bsc-rpc.publicnode.com', explorer: 'https://bscscan.com' },
    polygon: { key: 'polygon', id: 137, name: 'Polygon', rpc: 'https://polygon-bor-rpc.publicnode.com', explorer: 'https://polygonscan.com' },
  };
}

/** What the skills need from a client; real viem clients satisfy it and tests can fake it. */
export type ChainClient = Pick<PublicClient, 'getBlockNumber' | 'getLogs' | 'readContract' | 'getCode' | 'getStorageAt' | 'getTransaction' | 'getTransactionReceipt' | 'call' | 'estimateGas' | 'getTransactionCount' | 'getBlock'>;

export class ChainRegistry {
  readonly chains: Record<string, ChainInfo>;
  private clients = new Map<string, ChainClient>();
  private archives = new Map<string, ChainClient>();
  constructor(primaryRpc?: string, private factory?: (c: ChainInfo) => ChainClient, primaryArchive?: string, private layerOpts: Partial<RpcLayerOptions> = {}) { this.chains = chainTable(primaryRpc, primaryArchive); }

  /** Client for full-history log scans; falls back to the normal client. */
  wideLogs(key = 'elysium'): ChainClient {
    const c = this.info(key);
    if (!c || !c.wideLogsRpc || this.factory) return this.client(key);
    const k = `${c.key}:logs`;
    let cl = this.archives.get(k);
    if (!cl) { cl = this.build(c, c.wideLogsRpc, { timeoutMs: 30_000 }); this.archives.set(k, cl); }
    return cl;
  }

  /** Client for historical reads; falls back to the normal client when no archive is known. */
  archive(key = 'elysium'): ChainClient {
    const c = this.info(key);
    if (!c || !c.archiveRpc || this.factory) return this.client(key);
    let cl = this.archives.get(c.key);
    if (!cl) { cl = this.build(c, c.archiveRpc, { timeoutMs: 15_000 }); this.archives.set(c.key, cl); }
    return cl;
  }

  /** RpcLayer per url list: every read goes through single-flight, cache, limiter, retry and failover. */
  readonly layers = new Map<string, RpcLayer>();
  layer(key = 'elysium'): RpcLayer {
    const c = this.info(key);
    if (!c) throw new Error(`unknown chain ${key}`);
    return this.layerForUrls(c.rpc);
  }
  layerForUrls(urls: string, o: Partial<RpcLayerOptions> = {}): RpcLayer {
    let l = this.layers.get(urls);
    if (!l) { l = new RpcLayer({ urls: splitUrls(urls), ...this.layerOpts, ...o }); this.layers.set(urls, l); }
    return l;
  }
  private build(c: ChainInfo, urls: string, o: Partial<RpcLayerOptions> = {}): ChainClient {
    const layer = this.layerForUrls(urls, o);
    const chain = defineChain({ id: c.id, name: c.name, nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [] } }, contracts: { multicall3: { address: MULTICALL3 } } });
    // batch.multicall folds concurrent readContract calls (holders, tax, approvals) into one eth_call through Multicall3
    return createPublicClient({ chain, batch: { multicall: { wait: 4 } }, transport: layerTransport(layer) }) as unknown as ChainClient;
  }

  info(key = 'elysium'): ChainInfo | null { return this.chains[key.toLowerCase()] ?? null; }

  client(key = 'elysium'): ChainClient {
    const c = this.info(key);
    if (!c) throw new Error(`unknown chain ${key}`);
    let cl = this.clients.get(c.key);
    if (!cl) {
      cl = this.factory ? this.factory(c) : this.build(c, c.rpc);
      this.clients.set(c.key, cl);
    }
    return cl;
  }
}

/** viem transport over an RpcLayer; viem's own retries are off because the layer owns retry and backoff. */
export function layerTransport(layer: RpcLayer) {
  return custom({ request: (a: { method: string; params?: unknown }) => layer.request({ method: a.method, params: (a.params ?? []) as unknown[] }) }, { retryCount: 0 });
}
