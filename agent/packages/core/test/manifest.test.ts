import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { evaluate, inputManifest, parseDexScreener, toOracleRating, type TokenInputs } from '@quarn/core';

const fx = (n: string): TokenInputs =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../../../test/fixtures/${n}.json`, import.meta.url)), 'utf8'));
const row = (m: ReturnType<typeof inputManifest>, k: string) => m.signals.find((s) => s.signal === k)!;

describe('input manifest: a failed source is never read as token behaviour', () => {
  it('marks signals whose source errored as source_failed, dropped and reweighted, with the error', () => {
    const m = inputManifest(fx('degraded')); // holder source down, market fine
    const top10 = row(m, 'top10_share');
    expect(top10).toMatchObject({ status: 'source_failed', value: null, handling: 'dropped_reweighted' });
    expect(row(m, 'holder_growth_24h').status).toBe('source_failed');
    expect(top10.errors.join(' ')).toMatch(/holder source down/);
    const liq = row(m, 'liq_ratio');
    expect(liq).toMatchObject({ status: 'ok', handling: 'used', value: 0.2 });
    expect(liq.fetchedAt).toBe('2026-11-16T12:00:00.000Z');
    expect(m.summary.sourceFailed).toBeGreaterThan(0);
    expect(m.policy).toMatch(/never counted as 0/);
  });

  it('a source that answered but has nothing to measure is no_data, not source_failed', () => {
    const i = fx('degraded');
    i.market = { ...i.market!, sells24h: 0, buys24h: 0 };
    i.sources = i.sources.map((s) => ({ ...s, complete: true, error: undefined }));
    expect(row(inputManifest(i), 'buy_sell_ratio')).toMatchObject({ status: 'no_data', handling: 'dropped_reweighted' });
  });

  it('market data older than 2 minutes is flagged stale', () => {
    const i = fx('degraded');
    i.marketFetchedAt = '2026-11-16T11:50:00.000Z';
    expect(row(inputManifest(i), 'liq_ratio').status).toBe('stale');
  });
});

describe('approximate data is partial, not ok', () => {
  it('a value computed from an incomplete holder answer is partial, with the source note', () => {
    const i = fx('degraded');
    i.holders = { top10Share: 0.3, devShare: null, holderCount: 40, holderCount24hAgo: null, approximate: true } as TokenInputs['holders'];
    i.sources = i.sources.map((s) => (s.method === 'getHolders' ? { ...s, error: 'approximate' } : s));
    const m = inputManifest(i);
    expect(row(m, 'top10_share')).toMatchObject({ status: 'partial', handling: 'used', value: 0.3 });
    expect(row(m, 'top10_share').fetchedAt).not.toBeNull();
    expect(row(m, 'dev_share').status).toBe('partial');
  });
});

describe('missing market fields stay null (a timeout or cut-off response is not zero volume)', () => {
  const pair = (extra: Record<string, unknown>) => ({
    pairs: [{ chainId: 'elysium', baseToken: { address: '0xabc0000000000000000000000000000000000001', symbol: 'T' }, marketCap: 100000, liquidity: { usd: 20000 }, pairCreatedAt: Date.parse('2026-11-01T00:00:00Z'), ...extra }],
  });

  it('the parser keeps volume and trade counts null when the source left them out', () => {
    const m = parseDexScreener(pair({}), '0xabc0000000000000000000000000000000000001', 'elysium')!;
    expect(m).toMatchObject({ vol6hUsd: null, vol24hUsd: null, buys24h: null, sells24h: null, tx24h: null });
  });

  it('an old token with unknown volume is not called DEAD; with real zero volume it is', () => {
    const base = fx('degraded');
    const unknown = { ...base, market: { ...base.market!, vol6hUsd: null, vol24hUsd: null } };
    const r1 = evaluate(unknown);
    expect(r1.label).not.toBe('DEAD');
    expect(r1.overrides.some((o) => o.rule === 'no_volume_24h_and_age_gt_24h')).toBe(false);
    expect(row(inputManifest(unknown), 'vol_mc').handling).toBe('dropped_reweighted');

    const zero = { ...base, market: { ...base.market!, vol6hUsd: 0, vol24hUsd: 0 } };
    expect(evaluate(zero).label).toBe('DEAD');
  });
});

describe('engine 1.1.0: an approximate 0% top-10 share is not a perfect spread', () => {
  it('drops top10_share instead of scoring it 100, and 1.0.0 keeps its old reading', () => {
    const i = fx('degraded');
    i.holders = { top10Share: 0, devShare: null, holderCount: 4, holderCount24hAgo: null, approximate: true } as TokenInputs['holders'];
    i.sources = i.sources.map((s) => (s.method === 'getHolders' ? { ...s, complete: false, error: 'approximate' } : s));
    const now = evaluate(i);
    expect(now.breakdown.find((b) => b.signal === 'top10_share')!.status).toBe('unavailable');
    expect(row(inputManifest(i), 'top10_share').handling).toBe('dropped_reweighted');
    const old = evaluate(i, '1.0.0');
    expect(old.breakdown.find((b) => b.signal === 'top10_share')!.status).toBe('ok');
  });
});

describe('coverage and score range travel with the score', () => {
  it('a score on fewer signals says so, with the range the dropped ones could have produced', () => {
    const r = evaluate(fx('degraded')); // holder source down: holder signals dropped
    expect(r.coverage.of).toBe(9);
    expect(r.coverage.signals).toBeLessThan(9);
    expect(r.coverage.weight).toBeLessThan(1);
    expect(r.scoreRange!.low).toBeLessThanOrEqual(r.baseScore!);
    expect(r.scoreRange!.high).toBeGreaterThanOrEqual(r.baseScore!);
    expect(r.scoreRange!.high - r.scoreRange!.low).toBeCloseTo((1 - r.coverage.weight) * 100, -1);
  });
  it('full coverage has a zero-width range', () => {
    const i = fx('zolva');
    const r = evaluate(i);
    if (r.coverage.signals === r.coverage.of) expect(r.scoreRange!.low).toBe(r.scoreRange!.high);
  });
});

describe('block-pinned reads', () => {
  it('carries the block a source read at into the manifest', () => {
    const i = fx('degraded');
    i.sources = i.sources.map((s) => (s.method === 'getHolders' ? { ...s, atBlock: '123456' } : s));
    const m = inputManifest(i);
    expect(m.sources.find((s) => s.method === 'getHolders')!.atBlock).toBe('123456');
    expect(row(m, 'top10_share').sources[0]!.atBlock).toBe('123456');
  });
});

describe('engine 1.2.0: a thin approximate holder reconstruction is dropped, with the reason', () => {
  it('1 holder and a 0.0035% top-10 share is not a spread', () => {
    const i = fx('degraded');
    i.holders = { top10Share: 0.000035, devShare: null, holderCount: 1, holderCount24hAgo: null, approximate: true } as TokenInputs['holders'];
    i.sources = i.sources.map((s) => (s.method === 'getHolders' ? { ...s, complete: false, error: 'approximate' } : s));
    const r = evaluate(i);
    expect(r.breakdown.find((b) => b.signal === 'top10_share')!.status).toBe('unavailable');
    const m = row(inputManifest(i), 'top10_share');
    expect(m.handling).toBe('dropped_reweighted');
    expect(m.note).toMatch(/only 1 holder/);
    // older engines keep their exact reading so stored ratings still re-run to the same score
    expect(evaluate(i, '1.1.0').breakdown.find((b) => b.signal === 'top10_share')!.status).toBe('ok');
  });
  it('a real approximate spread (40 holders, 30%) is still used, and says it came from approximate data', () => {
    const i = fx('degraded');
    i.holders = { top10Share: 0.3, devShare: null, holderCount: 40, holderCount24hAgo: null, approximate: true } as TokenInputs['holders'];
    i.sources = i.sources.map((s) => (s.method === 'getHolders' ? { ...s, error: 'approximate' } : s));
    const m = row(inputManifest(i), 'top10_share');
    expect(m).toMatchObject({ status: 'partial', handling: 'used', value: 0.3 });
    expect(m.note).toMatch(/^used/);
  });
});

describe('engine 1.3.0: thin data is UNRATED, never HEALTHY', () => {
  const thin = () => {
    const i = fx('degraded');
    i.holders = { top10Share: 0.000035, devShare: null, holderCount: 1, holderCount24hAgo: null, approximate: true } as TokenInputs['holders'];
    i.sources = i.sources.map((s) => (s.method === 'getHolders' ? { ...s, complete: false, error: 'approximate' } : s));
    i.market = { ...i.market!, uniqueWallets24h: null };
    return i;
  };
  it('low confidence or low coverage gets UNRATED with the reason, and keeps the provisional score and range', () => {
    const r = evaluate(thin());
    expect(r.label).toBe('UNRATED');
    expect(r.score).not.toBeNull();
    expect(r.scoreRange).not.toBeNull();
    expect(r.overrides.some((o) => o.rule === 'low_coverage_or_confidence')).toBe(true);
  });
  it('a rating made by 1.2.0 keeps its label when re-run with 1.2.0', () => {
    expect(evaluate(thin(), '1.2.0').label).not.toBe('UNRATED');
  });
  it('UNRATED is never turned into an onchain payload', () => {
    const i = thin();
    expect(toOracleRating(evaluate(i), i, 1n)).toBeNull();
  });
});
