import { encodeAbiParameters, erc20Abi, keccak256, parseAbi, type PublicClient } from 'viem';
import type { DataSource, MarketData, SourceResult } from '../types.js';
import { incomplete, nowIso, withRetry } from './retry.js';

/**
 * Market data read from the Uniswap v4 pool itself, pinned to blocks, so a score can be re-computed from the chain alone.
 *
 * - price, in-range liquidity and total supply: one block (`atBlock`), read with PoolManager.extsload and totalSupply.
 * - 24h / 6h volume, trades, buys and sells: the pool's Swap logs over a recorded block range.
 * - age: the pool's Initialize block.
 * The pool id comes from an offchain hint (DexScreener) and is checked onchain: the Initialize log carries the id as a
 * topic, and slot0 must be set. Every market signal is a ratio in quote-token units (liq/mc, vol/mc, buys/sells), so
 * nothing offchain enters it. The only offchain number is quote→USD, used for the absolute liquidity floor, and named.
 * Unique wallets are not read: a v4 Swap's sender is the router, not the trader.
 */
const INITIALIZE = '0xdd466e674ea557f56295e2d0218a125ea4b4f0f6f3307b95f85e6110838d6438';
const SWAP = '0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f';
const POOLS_SLOT = 6n;
const Q96 = 2n ** 96n;
const EXT = parseAbi(['function extsload(bytes32 slot) view returns (bytes32)']);

type Client = Pick<PublicClient, 'getBlockNumber' | 'getBlock' | 'getLogs' | 'readContract'>;
export interface PoolSourceOpts {
  client: Client;
  /** offchain hint for the pool id, quote token and quote→USD; its answer is kept beside the onchain one for comparison */
  hint: DataSource;
  managers: string[];
  /** blocks per getLogs call (the RPC's range cap) */
  chunk?: bigint;
  chain?: string;
}

export class OnchainPoolSource implements DataSource {
  readonly name = 'pool-onchain';
  readonly supports = ['getMarket'] as const;
  private created = new Map<string, { block: bigint; c0: string; c1: string } | null>();
  constructor(private o: PoolSourceOpts) {}

  async getMarket(address: string): Promise<SourceResult<MarketData>> {
    const hint = await this.o.hint.getMarket(address);
    const h = hint.data;
    if (!h?.poolId || !h.quoteAddress) return incomplete(this.name, h ? 'no Uniswap v4 pool id to read onchain' : `no pool hint: ${hint.error ?? 'unknown'}`);
    try {
      const c = this.o.client;
      const token = address.toLowerCase();
      const quote = h.quoteAddress;
      const poolId = h.poolId as `0x${string}`;
      const atBlock = await withRetry(() => c.getBlockNumber());
      const slot = BigInt(keccak256(encodeAbiParameters([{ type: 'bytes32' }, { type: 'uint256' }], [poolId, POOLS_SLOT])));
      const ext = (mgr: string, s: bigint) => withRetry(() => c.readContract({ address: mgr as `0x${string}`, abi: EXT, functionName: 'extsload', args: [`0x${s.toString(16).padStart(64, '0')}`], blockNumber: atBlock }));

      // which PoolManager holds this pool: the one whose slot0 is set
      let manager: string | null = null; let slot0 = 0n;
      for (const m of this.o.managers) { const v = BigInt(await ext(m, slot)); if (v !== 0n) { manager = m; slot0 = v; break; } }
      if (!manager) return incomplete(this.name, `pool ${poolId} is not initialised on any known PoolManager`);
      const sqrtP = slot0 & ((1n << 160n) - 1n);
      const liquidity = BigInt(await ext(manager, slot + 3n)) & ((1n << 128n) - 1n);

      const tokenIs0 = token < quote;
      const [c0, c1] = tokenIs0 ? [token, quote] : [quote, token];
      const [decT, decQ, supply] = await Promise.all([
        withRetry(() => c.readContract({ address: token as `0x${string}`, abi: erc20Abi, functionName: 'decimals', blockNumber: atBlock })),
        withRetry(() => c.readContract({ address: quote as `0x${string}`, abi: erc20Abi, functionName: 'decimals', blockNumber: atBlock })),
        withRetry(() => c.readContract({ address: token as `0x${string}`, abi: erc20Abi, functionName: 'totalSupply', blockNumber: atBlock })),
      ]);
      const [dec0, dec1] = tokenIs0 ? [decT, decQ] : [decQ, decT];
      // price of currency0 in currency1, then quote per token
      const p01 = (Number(sqrtP) / Number(Q96)) ** 2 * 10 ** (dec0 - dec1);
      const price = tokenIs0 ? p01 : 1 / p01;
      // in-range virtual reserves at the current price
      const r0 = Number((liquidity * Q96) / (sqrtP || 1n)) / 10 ** dec0;
      const r1 = Number((liquidity * sqrtP) / Q96) / 10 ** dec1;
      const quoteReserve = tokenIs0 ? r1 : r0;
      const mc = price * (Number(supply) / 10 ** decT);
      const liq = 2 * quoteReserve;

      // block ranges for 24h and 6h from the measured block rate
      const [now, back] = await Promise.all([
        withRetry(() => c.getBlock({ blockNumber: atBlock })),
        withRetry(() => c.getBlock({ blockNumber: atBlock > 200_000n ? atBlock - 200_000n : 0n })),
      ]);
      const span = Number(now.timestamp - back.timestamp) || 1;
      const perSec = Number(atBlock - back.number!) / span;
      const from24 = atBlock - BigInt(Math.ceil(86_400 * perSec));
      const from6 = atBlock - BigInt(Math.ceil(21_600 * perSec));
      const swaps = await this.swaps(manager, poolId, from24 > 0n ? from24 : 0n, atBlock);
      const quoteIdx = tokenIs0 ? 1 : 0;
      const decQuote = tokenIs0 ? dec1 : dec0;
      let vol24 = 0, vol6 = 0, buys = 0, sells = 0;
      for (const s of swaps) {
        const q = Math.abs(Number(s.amounts[quoteIdx])) / 10 ** decQuote;
        vol24 += q; if (s.block >= from6) vol6 += q;
        // v4 amounts are the swapper's deltas: a buy receives the token (positive token delta)
        if (s.amounts[1 - quoteIdx]! > 0n) buys++; else sells++;
      }

      const created = await this.createdAt(manager, poolId, atBlock, perSec, h.pairCreatedAt);
      const createdTs = created ? Number((await withRetry(() => c.getBlock({ blockNumber: created.block }))).timestamp) : null;
      const quoteUsd = h.priceUsd && h.priceNative ? h.priceUsd / h.priceNative : null;
      if (!quoteUsd) return incomplete(this.name, 'no quote→USD rate for the absolute liquidity floor');

      const data: MarketData = {
        symbol: h.symbol, name: h.name, pairAddress: h.pairAddress, poolId, quoteAddress: quote, priceNative: price,
        priceUsd: price * quoteUsd, mcUsd: mc * quoteUsd, liqUsd: liq * quoteUsd,
        vol6hUsd: vol6 * quoteUsd, vol24hUsd: vol24 * quoteUsd, tx24h: swaps.length, buys24h: buys, sells24h: sells,
        uniqueWallets24h: null,
        pairCreatedAt: createdTs ? new Date(createdTs * 1000).toISOString() : null,
        onchain: {
          chain: this.o.chain ?? 'elysium', manager, poolId, currency0: c0, currency1: c1, tokenIsCurrency0: tokenIs0,
          atBlock: atBlock.toString(),
          window24h: { fromBlock: (from24 > 0n ? from24 : 0n).toString(), toBlock: atBlock.toString() },
          window6h: { fromBlock: from6.toString(), toBlock: atBlock.toString() },
          createdBlock: created ? created.block.toString() : null,
          sqrtPriceX96: sqrtP.toString(), liquidity: liquidity.toString(), totalSupply: supply.toString(),
          quote: { mc, liq, vol24h: vol24, vol6h: vol6, price },
          quoteUsd, quoteUsdSource: `${hint.source} priceUsd / priceNative`,
          liquidityBasis: 'in-range virtual reserves',
        },
        check: { source: hint.source, mcUsd: h.mcUsd, liqUsd: h.liqUsd, vol24hUsd: h.vol24hUsd, priceUsd: h.priceUsd },
      };
      return { data, fetchedAt: nowIso(), source: this.name, complete: true, atBlock: atBlock.toString() };
    } catch (e) {
      return incomplete(this.name, (e as Error).message);
    }
  }

  async getHolders() { return incomplete<never>(this.name, 'not provided by pool-onchain'); }
  async getEarlyBuyers() { return incomplete<never>(this.name, 'not provided by pool-onchain'); }
  async getFundingSource() { return incomplete<never>(this.name, 'not provided by pool-onchain'); }
  async getContractFlags() { return incomplete<never>(this.name, 'not provided by pool-onchain'); }
  async getLaunchMeta() { return incomplete<never>(this.name, 'not provided by pool-onchain'); }

  /** Swap logs of one pool in [from, to], in chunks the RPC accepts. */
  private async swaps(manager: string, id: string, from: bigint, to: bigint) {
    const step = this.o.chunk ?? 50_000n;
    const ranges: [bigint, bigint][] = [];
    for (let b = from; b <= to; b += step) ranges.push([b, b + step - 1n > to ? to : b + step - 1n]);
    const out: { block: bigint; amounts: [bigint, bigint] }[] = [];
    for (let i = 0; i < ranges.length; i += 4) {
      const got = await Promise.all(ranges.slice(i, i + 4).map(([a, b]) => withRetry(() => this.o.client.getLogs({
        address: manager as `0x${string}`, fromBlock: a, toBlock: b,
        event: { type: 'event', name: 'Swap', inputs: [
          { name: 'id', type: 'bytes32', indexed: true }, { name: 'sender', type: 'address', indexed: true },
          { name: 'amount0', type: 'int128' }, { name: 'amount1', type: 'int128' }, { name: 'sqrtPriceX96', type: 'uint160' },
          { name: 'liquidity', type: 'uint128' }, { name: 'tick', type: 'int24' }, { name: 'fee', type: 'uint24' },
        ] },
        args: { id: id as `0x${string}` },
      }))));
      for (const page of got) for (const l of page as unknown as { blockNumber: bigint; args: { amount0: bigint; amount1: bigint } }[]) {
        out.push({ block: l.blockNumber, amounts: [l.args.amount0, l.args.amount1] });
      }
    }
    void SWAP;
    return out;
  }

  /** The pool's Initialize block, searched around the block the hint's creation time points to; cached (it never moves). */
  private async createdAt(manager: string, id: string, atBlock: bigint, perSec: number, hintIso: string | null) {
    if (this.created.has(id)) return this.created.get(id)!;
    let found: { block: bigint; c0: string; c1: string } | null = null;
    if (hintIso) {
      const ago = Math.max(0, (Date.now() - Date.parse(hintIso)) / 1000);
      const est = atBlock - BigInt(Math.floor(ago * perSec));
      const step = this.o.chunk ?? 50_000n;
      // widen around the estimate: ±1, ±2, ±4, ±8 chunks
      for (const w of [1n, 2n, 4n, 8n]) {
        const a = est - w * step > 0n ? est - w * step : 0n;
        const b = est + w * step < atBlock ? est + w * step : atBlock;
        for (let x = a; x <= b && !found; x += step) {
          const logs = await withRetry(() => this.o.client.getLogs({
            address: manager as `0x${string}`, fromBlock: x, toBlock: x + step - 1n > b ? b : x + step - 1n,
            event: { type: 'event', name: 'Initialize', inputs: [
              { name: 'id', type: 'bytes32', indexed: true }, { name: 'currency0', type: 'address', indexed: true }, { name: 'currency1', type: 'address', indexed: true },
              { name: 'fee', type: 'uint24' }, { name: 'tickSpacing', type: 'int24' }, { name: 'hooks', type: 'address' },
              { name: 'sqrtPriceX96', type: 'uint160' }, { name: 'tick', type: 'int24' },
            ] },
            args: { id: id as `0x${string}` },
          }));
          const l = logs[0] as unknown as { blockNumber: bigint; args: { currency0: string; currency1: string } } | undefined;
          if (l) found = { block: l.blockNumber, c0: l.args.currency0.toLowerCase(), c1: l.args.currency1.toLowerCase() };
        }
        if (found) break;
      }
    }
    void INITIALIZE;
    this.created.set(id, found);
    return found;
  }
}
