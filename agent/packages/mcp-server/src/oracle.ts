import { createPublicClient, createWalletClient, defineChain, http, type Chain, type Hex, type PublicClient, type Transport, type WalletClient } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { LABELS_BY_INDEX, QUARN_ORACLE_ABI, maskToFlags, type OracleRating } from '@quarn/core';

export const elysiumChain: Chain = defineChain({
  id: 99901,
  name: 'Elysium',
  nativeCurrency: { name: 'HYPE', symbol: 'HYPE', decimals: 18 },
  rpcUrls: { default: { http: ['https://rpc.elysium.kinetiq.xyz'] } },
  blockExplorers: { default: { name: 'Elysium Explorer', url: 'https://elysium.kinetiq.xyz/explorer' } },
});

export interface OnchainRating {
  attested: boolean;
  score?: number;
  label?: string;
  confidence?: number;
  flags?: string[];
  evaluatedAt?: string;
  sourceBlock?: string;
  inputsHash?: Hex;
  attester?: Hex;
}

export interface OracleOpts {
  address: Hex;
  rpcUrl: string;
  chainId: number;
  /** server attester key; omit for read-only */
  privateKey?: Hex;
  explorerUrl?: string;
  /** route reads and writes through the shared RpcLayer instead of a direct http transport */
  transport?: Transport;
}

/** Reads and (optionally) writes QuarnOracle. Holds only the attester key, never the owner key. */
export class OracleClient {
  readonly address: Hex;
  readonly chainId: number;
  readonly explorerUrl: string;
  readonly attester: Hex | null;
  private pub: PublicClient;
  private wallet: WalletClient | null;

  constructor(o: OracleOpts) {
    const chain = o.chainId === elysiumChain.id ? elysiumChain : defineChain({ ...elysiumChain, id: o.chainId, name: `chain ${o.chainId}` });
    this.address = o.address;
    this.chainId = o.chainId;
    this.explorerUrl = o.explorerUrl ?? elysiumChain.blockExplorers!.default.url;
    this.pub = createPublicClient({ chain, transport: o.transport ?? http(o.rpcUrl, { timeout: 8000 }) }) as PublicClient;
    if (o.privateKey) {
      const account = privateKeyToAccount(o.privateKey);
      this.attester = account.address;
      this.wallet = createWalletClient({ chain, account, transport: o.transport ?? http(o.rpcUrl, { timeout: 15000 }) });
    } else {
      this.attester = null;
      this.wallet = null;
    }
  }

  get writable() { return this.wallet !== null; }

  async blockNumber() { return this.pub.getBlockNumber(); }

  async read(token: Hex, blockNumber?: bigint): Promise<OnchainRating> {
    const v = await this.pub.readContract({ address: this.address, abi: QUARN_ORACLE_ABI, functionName: 'ratingOf', args: [token], ...(blockNumber !== undefined ? { blockNumber } : {}) });
    if (v.evaluatedAt === 0n) return { attested: false };
    return {
      attested: true,
      score: v.score,
      label: LABELS_BY_INDEX[v.label] ?? `UNKNOWN_${v.label}`,
      confidence: v.confidenceBps / 10_000,
      flags: maskToFlags(v.flags),
      evaluatedAt: new Date(Number(v.evaluatedAt) * 1000).toISOString(),
      sourceBlock: v.sourceBlock.toString(),
      inputsHash: v.inputsHash,
      attester: v.attester,
    };
  }

  /** owner and pending owner, read live (the owner manages attesters and can pause; it cannot change ratings) */
  async roles(): Promise<{ owner: Hex; pendingOwner: Hex | null }> {
    const abi = [
      { type: 'function', name: 'owner', stateMutability: 'view', inputs: [], outputs: [{ type: 'address' }] },
      { type: 'function', name: 'pendingOwner', stateMutability: 'view', inputs: [], outputs: [{ type: 'address' }] },
    ] as const;
    const [owner, pending] = await Promise.all([
      this.pub.readContract({ address: this.address, abi, functionName: 'owner' }),
      this.pub.readContract({ address: this.address, abi, functionName: 'pendingOwner' }),
    ]);
    return { owner, pendingOwner: /^0x0{40}$/i.test(pending) ? null : pending };
  }

  async status() {
    const [paused, canAttest] = await Promise.all([
      this.pub.readContract({ address: this.address, abi: QUARN_ORACLE_ABI, functionName: 'paused' }),
      this.attester ? this.pub.readContract({ address: this.address, abi: QUARN_ORACLE_ABI, functionName: 'isAttester', args: [this.attester] }) : Promise.resolve(false),
    ]);
    return { paused, canAttest };
  }

  /** Sends attest() and waits for one confirmation. Simulates first so reverts surface as errors, not burnt gas. */
  async attest(token: Hex, v: OracleRating): Promise<{ txHash: Hex; blockNumber: bigint }> {
    if (!this.wallet || !this.wallet.account) throw new Error('oracle is read-only (no ATTESTER_PRIVATE_KEY)');
    const { request } = await this.pub.simulateContract({
      address: this.address, abi: QUARN_ORACLE_ABI, functionName: 'attest', args: [token, v], account: this.wallet.account,
    });
    const txHash = await this.wallet.writeContract(request);
    const receipt = await this.pub.waitForTransactionReceipt({ hash: txHash, timeout: 60_000 });
    if (receipt.status !== 'success') throw new Error(`attest reverted in tx ${txHash}`);
    return { txHash, blockNumber: receipt.blockNumber };
  }

  /**
   * Read a rating back after a write, pinned to the write's block. A load-balanced RPC can answer from a node that has
   * not seen that block yet (a stale `attested: false`), so retry until a node returns the rating with this inputsHash.
   */
  async readConfirmed(token: Hex, inputsHash: Hex, atBlock: bigint, o: { timeoutMs?: number; stepMs?: number } = {}): Promise<{ confirmed: boolean; onchain: OnchainRating | null }> {
    const until = Date.now() + (o.timeoutMs ?? 30_000);
    let last: OnchainRating | null = null;
    for (;;) {
      try {
        last = await this.read(token, atBlock);
        if (last.attested && last.inputsHash?.toLowerCase() === inputsHash.toLowerCase()) return { confirmed: true, onchain: last };
      } catch { /* this node has not reached atBlock yet */ }
      if (Date.now() >= until) return { confirmed: false, onchain: last };
      await new Promise((ok) => setTimeout(ok, o.stepMs ?? 1500));
    }
  }

  txUrl(h: Hex) { return `${this.explorerUrl.replace(/\/$/, '')}/tx/${h}`; }
}
