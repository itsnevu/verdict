import { describe, expect, it } from 'vitest';
import { MONTRA_CLAIM, sumClaims } from '../lib/montrafees';
import { withClaims, type Launch } from '../lib/montra';

const P1 = '0x' + 'a'.repeat(64), P2 = '0x' + 'b'.repeat(64);
const amt = (hypeTimes1e6: number) => '0x' + (BigInt(hypeTimes1e6) * 10n ** 12n).toString(16).padStart(64, '0');
const base = { address: '0x1', name: 'T', symbol: 'T', image: null, stage: 'new', progress: 0, marketCapUsd: null, volume24hUsd: null, holders: null, launchedAt: null, graduatedAt: null, taxPct: 2 } as unknown as Launch;

describe('Montra fee claims', () => {
  it('sums claim events per pool and ignores other events', () => {
    const m = sumClaims([
      { topics: [MONTRA_CLAIM, P1, '0x0'], data: amt(49_249916) },
      { topics: [MONTRA_CLAIM, P1, '0x0'], data: amt(1_000000) },
      { topics: [MONTRA_CLAIM, P2, '0x0'], data: amt(2_500000) },
      { topics: ['0x6d2933eb', P1, '0x0'], data: amt(9_000000) },
    ]);
    expect(Number(m.get(P1)) / 1e18).toBeCloseTo(50.249916, 6);
    expect(Number(m.get(P2)) / 1e18).toBeCloseTo(2.5, 6);
  });
  it('creator fees = claimed × quote USD price; holders keep Montra’s own total; no claims = no figure', () => {
    const claims = new Map([[P1, 100n * 10n ** 18n]]);
    expect(withClaims({ ...base, poolId: P1, quoteUsd: 40, feeTo: 'creator' }, claims)).toEqual({ usd: 4000, to: 'creator' });
    const holders = { usd: 7, to: 'holders' as const };
    expect(withClaims({ ...base, poolId: P1, quoteUsd: 40, feeTo: 'holders', fees: holders }, claims)).toBe(holders);
    expect(withClaims({ ...base, poolId: P2, quoteUsd: 40, feeTo: 'creator' }, claims)).toBeNull();
  });
});
