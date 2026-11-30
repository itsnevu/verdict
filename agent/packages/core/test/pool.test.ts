import { describe, expect, it } from 'vitest';
import { OnchainPoolSource, inputManifest, type DataSource, type MarketData, type TokenInputs } from '@quarn/core';

const TOKEN = '0x1000000000000000000000000000000000000001'; // < quote, so the token is currency0
const QUOTE = '0x9000000000000000000000000000000000000009';
const POOL = '0x' + 'ab'.repeat(32);
const MGR = '0xe2e105d3f7209a9da11f83ccf3e7398a753823f1';
const Q96 = 2n ** 96n;
const AT = 2_000_000n;

const hint = (over: Partial<MarketData> = {}): DataSource => ({
  name: 'dexscreener', supports: ['getMarket'],
  async getMarket() {
    return { complete: true, fetchedAt: '2026-12-01T00:00:00.000Z', source: 'dexscreener', data: {
      symbol: 'TKN', name: 'Token', pairAddress: null, poolId: POOL, quoteAddress: QUOTE, priceNative: 1, priceUsd: 2,
      mcUsd: 2000, liqUsd: 1000, vol6hUsd: 1, vol24hUsd: 4, tx24h: 3, buys24h: 2, sells24h: 1, uniqueWallets24h: null,
      pairCreatedAt: new Date(Date.now() - 3 * 3600_000).toISOString(), ...over,
    } };
  },
} as unknown as DataSource);

// price 1 (sqrtP = 2^96, equal decimals), L = 100e18: in-range reserves 100 + 100, supply 1000
function client(swaps: { block: bigint; a0: bigint; a1: bigint }[]) {
  return {
    async getBlockNumber() { return AT; },
    async getBlock({ blockNumber }: { blockNumber: bigint }) { return { number: blockNumber, timestamp: blockNumber / 10n }; }, // 10 blocks/s
    async readContract({ functionName }: { functionName: string }) {
      if (functionName === 'extsload') return '0x' + '0'.repeat(64); // pool not on this manager unless a test sets it
      if (functionName === 'decimals') return 18;
      if (functionName === 'totalSupply') return 1000n * 10n ** 18n;
      throw new Error(functionName);
    },
    async getLogs({ fromBlock, toBlock, event }: { fromBlock: bigint; toBlock: bigint; event: { name: string } }) {
      if (event.name === 'Initialize') return fromBlock <= AT - 108_000n && AT - 108_000n <= toBlock ? [{ blockNumber: AT - 108_000n, args: { currency0: TOKEN, currency1: QUOTE } }] : [];
      return swaps.filter((s) => s.block >= fromBlock && s.block <= toBlock).map((s) => ({ blockNumber: s.block, args: { amount0: s.a0, amount1: s.a1 } }));
    },
  };
}

describe('OnchainPoolSource: market data pinned to blocks', () => {
  it('reads price, liquidity and supply at one block and counts swaps in a recorded range', async () => {
    const c = client([
      { block: AT - 500_000n, a0: 5n * 10n ** 18n, a1: -5n * 10n ** 18n },   // buy, 24h window only
      { block: AT - 1_000n, a0: -2n * 10n ** 18n, a1: 2n * 10n ** 18n },     // sell, 6h window
      { block: AT - 900_000n, a0: 1n * 10n ** 18n, a1: -1n * 10n ** 18n },   // older than 24h: not counted
    ]);
    // slot0 / liquidity through extsload: keyed by slot, so compute them in the fake
    const slot0 = Q96; const liq = 100n * 10n ** 18n;
    let n = 0;
    (c as any).readContract = (orig => async (a: any) => {
      if (a.functionName === 'extsload') { if (a.address.toLowerCase() !== MGR) return '0x' + '0'.repeat(64); return '0x' + (n++ === 0 ? slot0 : liq).toString(16).padStart(64, '0'); }
      return orig(a);
    })(c.readContract);
    const src = new OnchainPoolSource({ client: c as never, hint: hint(), managers: [MGR], chunk: 50_000n });
    const r = await src.getMarket(TOKEN);
    expect(r.complete).toBe(true);
    const d = r.data!;
    expect(r.atBlock).toBe(AT.toString());
    expect(d.onchain!.atBlock).toBe(AT.toString());
    expect(d.onchain!.window24h).toEqual({ fromBlock: (AT - 864_000n).toString(), toBlock: AT.toString() });
    expect(d.onchain!.quote.price).toBeCloseTo(1, 9);
    expect(d.onchain!.quote.mc).toBeCloseTo(1000, 6);
    expect(d.onchain!.quote.liq).toBeCloseTo(200, 6);
    expect(d.onchain!.quote.vol24h).toBeCloseTo(7, 6);
    expect(d.onchain!.quote.vol6h).toBeCloseTo(2, 6);
    expect([d.tx24h, d.buys24h, d.sells24h]).toEqual([2, 1, 1]);
    expect(d.onchain!.createdBlock).toBe((AT - 108_000n).toString());
    expect(d.mcUsd).toBeCloseTo(2000, 6); // quote→USD = priceUsd / priceNative = 2
    expect(d.check!.source).toBe('dexscreener');
    // the ratios the engine scores do not depend on the offchain USD rate
    expect(d.liqUsd / d.mcUsd).toBeCloseTo(d.onchain!.quote.liq / d.onchain!.quote.mc, 9);
  });

  it('says plainly when there is no v4 pool id to read', async () => {
    const src = new OnchainPoolSource({ client: client([]) as never, hint: hint({ poolId: null }), managers: [MGR] });
    const r = await src.getMarket(TOKEN);
    expect(r.complete).toBe(false);
    expect(r.error).toMatch(/no Uniswap v4 pool id/);
  });

  it('the manifest names the block or block range behind every market signal', () => {
    const oc = { chain: 'elysium', manager: MGR, poolId: POOL, currency0: TOKEN, currency1: QUOTE, tokenIsCurrency0: true, atBlock: '2000000',
      window24h: { fromBlock: '1136000', toBlock: '2000000' }, window6h: { fromBlock: '1784000', toBlock: '2000000' }, createdBlock: '1892000',
      sqrtPriceX96: Q96.toString(), liquidity: '1', totalSupply: '1', quote: { mc: 1000, liq: 200, vol24h: 7, vol6h: 2, price: 1 },
      quoteUsd: 2, quoteUsdSource: 'test', liquidityBasis: 'in-range virtual reserves' as const };
    const i = { address: TOKEN, now: '2026-12-01T00:00:00.000Z', marketFetchedAt: '2026-12-01T00:00:00.000Z', holders: null, earlyBuyers: null, contract: null, launch: null, sizeVariance: null,
      market: { symbol: 'TKN', name: 'T', pairAddress: null, priceUsd: 2, mcUsd: 2000, liqUsd: 400, vol6hUsd: 4, vol24hUsd: 14, tx24h: 2, buys24h: 1, sells24h: 1, uniqueWallets24h: null, pairCreatedAt: '2026-11-30T21:00:00.000Z', onchain: oc },
      sources: [{ name: 'pool-onchain', method: 'getMarket', fetchedAt: '2026-12-01T00:00:00.000Z', complete: true, atBlock: '2000000' }] } as TokenInputs;
    const m = inputManifest(i);
    const b = (k: string) => m.signals.find((s) => s.signal === k)!.blocks;
    expect(b('liq_ratio')).toMatchObject({ atBlock: '2000000', reReadable: true });
    expect(b('vol_mc')).toMatchObject({ fromBlock: '1784000', toBlock: '2000000', reReadable: true });
    expect(b('buy_sell_ratio')).toMatchObject({ fromBlock: '1136000', toBlock: '2000000' });
    expect(b('age_hours')).toMatchObject({ createdBlock: '1892000', reReadable: true });
    expect(b('unique_ratio').reReadable).toBe(false);
  });
});
