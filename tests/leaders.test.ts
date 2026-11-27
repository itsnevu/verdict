import { describe, expect, it } from 'vitest';
import { quoteFlow, rank } from '../lib/leaders';

const WHYPE = '0xba876237b0f021a6c6d852d6c26e107997cc5e81';
const row = (o: Partial<Parameters<typeof rank>[0][number]>) => ({
  trader: '0xaaa', ts: 1000, amount0: '0', amount1: '0', base_is_token0: 1, kind: 'v4', quote: WHYPE, dec_quote: 18, base: '0xtoken', ...o,
});

describe('leaders', () => {
  it('v4 amounts are the trader side: negative quote = paid (buy), positive = received (sell)', () => {
    expect(quoteFlow(row({ amount1: (-2n * 10n ** 18n).toString() }))).toBe(-2);
    expect(quoteFlow(row({ amount1: (3n * 10n ** 18n).toString() }))).toBe(3);
  });
  it('v2/v3 amounts are the pool side, so they are flipped', () => {
    expect(quoteFlow(row({ kind: 'v2', amount1: (2n * 10n ** 18n).toString() }))).toBe(-2);
  });
  it('quote is token0 when the base is token1, and uses the quote decimals', () => {
    expect(quoteFlow(row({ base_is_token0: 0, amount0: '-5000000', dec_quote: 6 }))).toBe(-5);
  });
  it('ranks per wallet: bought, sold, net flow, trades, distinct tokens', () => {
    const e = 10n ** 18n;
    const out = rank([
      row({ amount1: (-1n * e).toString() }),
      row({ amount1: (3n * e).toString(), base: '0xother', ts: 2000 }),
      row({ trader: '0xbbb', amount1: (-2n * e).toString() }),
      row({ trader: '0xccc', quote: '0xunpriced', amount1: (-9n * e).toString() }),
    ], { [WHYPE]: 10 });
    const a = out.find((x) => x.wallet === '0xaaa')!;
    expect(a).toMatchObject({ trades: 2, buys: 1, sells: 1, boughtUsd: 10, soldUsd: 30, netUsd: 20, volumeUsd: 40, tokens: 2, lastTs: 2000 });
    expect(out.find((x) => x.wallet === '0xbbb')!.netUsd).toBe(-20);
    // a swap whose quote has no USD price is left out rather than guessed
    expect(out.find((x) => x.wallet === '0xccc')).toBeUndefined();
  });
});
