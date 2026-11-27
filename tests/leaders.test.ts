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
    expect(a.heldUsd).toBe(0); // no last price given: held tokens count as zero
    // a swap whose quote has no USD price is left out rather than guessed
    expect(out.find((x) => x.wallet === '0xccc')).toBeUndefined();
  });
  it("PnL adds what was bought in the window and is still held, at the pool's last price", () => {
    const e = 10n ** 18n;
    // bought 100 tokens for 1 WHYPE ($10), then sold 40 for 1.2 WHYPE ($12); 60 left, last price 0.02 WHYPE ($0.20)
    const out = rank([
      row({ pool: 'p1', amount0: (100n * e).toString(), amount1: (-1n * e).toString() }),
      row({ pool: 'p1', amount0: (-40n * e).toString(), amount1: (12n * e / 10n).toString() }),
    ], { [WHYPE]: 10 }, { p1: 0.02 });
    const a = out[0]!;
    expect(a.netUsd).toBeCloseTo(2);
    expect(a.heldUsd).toBeCloseTo(12);
    expect(a.pnlUsd).toBeCloseTo(14);
  });
  it('a net sale of tokens bought before the window adds no held value', () => {
    const e = 10n ** 18n;
    const out = rank([row({ pool: 'p1', amount0: (-50n * e).toString(), amount1: (1n * e).toString() })], { [WHYPE]: 10 }, { p1: 0.02 });
    expect(out[0]!.heldUsd).toBe(0);
    expect(out[0]!.pnlUsd).toBe(10);
  });
});
