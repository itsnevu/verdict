import { describe, expect, it } from 'vitest';
import { diffRatings, exitMath, preflightLines, preflightVerdict, type PreflightParts } from '../src/mcp/plus-tools.js';
import { getPrompt, promptList } from '../src/mcp/prompts.js';
import { parseCommand } from '../src/telegram.js';
import { evaluateAlerts } from '../src/worker/alerts.js';
import type { ScoreRow } from '../src/store/types.js';

const T = '0x' + 'ab'.repeat(20);
const clean: PreflightParts = {
  rating: { score: 70, label: 'HEALTHY', flags: [] },
  contract: { risks: [], ownershipRenounced: true, proxy: false, paused: false, isContract: true },
  tax: { buyTax: 0, sellTax: 0 }, lp: { status: 'burned' }, bundle: { verdict: 'clean', heldShare: 0 }, policy: null, minScore: 35,
};

describe('preflight verdict', () => {
  it('GO when every check is clean', () => expect(preflightVerdict(clean).verdict).toBe('GO'));
  it('NO on a honeypot-level tax', () => {
    const v = preflightVerdict({ ...clean, tax: { buyTax: 0, sellTax: 45 } });
    expect(v.verdict).toBe('NO');
    expect(v.stops[0]).toMatch(/45%/);
  });
  it('NO on a heavy bundle, a dead rating or a policy block', () => {
    expect(preflightVerdict({ ...clean, bundle: { verdict: 'heavy', heldShare: 31 } }).verdict).toBe('NO');
    expect(preflightVerdict({ ...clean, rating: { score: 12, label: 'DEAD', flags: [] } }).verdict).toBe('NO');
    expect(preflightVerdict({ ...clean, policy: { allowed: false, violations: ['max $50 per swap'] } }).stops).toContain('your QUARN.md: max $50 per swap');
  });
  it('CAUTION on pullable liquidity or a mutable tax', () => {
    expect(preflightVerdict({ ...clean, lp: { status: 'position-based', risk: 'high' } }).verdict).toBe('CAUTION');
    expect(preflightVerdict({ ...clean, contract: { ...clean.contract!, risks: ['fees can be changed after launch (hidden or raised sell tax is possible)'] } }).verdict).toBe('CAUTION');
  });
  it('CAUTION, never GO, when most checks could not run', () => {
    const v = preflightVerdict({ ...clean, rating: null, tax: null, bundle: null });
    expect(v.verdict).toBe('CAUTION');
    expect(v.unknown).toHaveLength(3);
  });
});

describe('preflight lines', () => {
  it('one line per check with the data behind it', () => {
    const l = preflightLines({ ...clean, rating: { score: 72, label: 'WATCH', flags: [] }, tax: { buyTax: 1, sellTax: 1 }, lp: { status: 'position-based', risk: 'high' }, bundle: { verdict: 'light', heldShare: 3.2 } });
    expect(l.map((x) => [x.check, x.status])).toEqual([['rating', 'ok'], ['contract', 'ok'], ['tax', 'ok'], ['liquidity', 'warn'], ['bundlers', 'ok']]);
    expect(l.find((x) => x.check === 'tax')!.text).toBe('Tax 1% buy · 1% sell (seen onchain)');
    expect(l.find((x) => x.check === 'bundlers')!.text).toContain('3.2% of supply');
  });
  it('stops and unknowns are marked', () => {
    const l = preflightLines({ ...clean, tax: { buyTax: 0, sellTax: 45 }, bundle: null, contract: { ...clean.contract!, risks: ['owner can mint new supply'], ownershipRenounced: false } });
    expect(l.find((x) => x.check === 'tax')!.status).toBe('stop');
    expect(l.find((x) => x.check === 'bundlers')!.status).toBe('unknown');
    expect(l.find((x) => x.check === 'contract')!.text).toBe('Contract: has an owner · owner can mint');
  });
});

describe('exit math', () => {
  it('constant-product impact and max size', () => {
    const m = exitMath(100_000, 0, 1_000, 3);
    expect(m.impactPct).toBeCloseTo(1.96, 1); // 1000 / (50000 + 1000)
    expect(m.maxSellUsdAtImpact).toBeCloseTo(1546.39, 1);
    expect(m.chunks).toBe(1);
  });
  it('splits big sells and applies the sell tax', () => {
    const m = exitMath(20_000, 10, 5_000, 3);
    expect(m.chunks).toBeGreaterThan(1);
    expect(m.receivedUsd).toBeLessThan(5_000 * 0.9);
  });
  it('no liquidity means everything is lost to impact', () => expect(exitMath(0, 0, 100, 3).chunks).toBeNull());
});

const row = (o: Partial<ScoreRow>): ScoreRow => ({
  address: T, symbol: 'TST', ts: '2026-11-27T00:00:00.000Z', score: 70, label: 'HEALTHY', confidence: 0.8, flags: [], engineVersion: 't', brief: '', liqUsd: 10_000,
  rating: { breakdown: [{ signal: 'dev_share', raw: 0.05, score: 1, weight: 1, effectiveWeight: 1, contribution: 1, status: 'ok' }] } as unknown as ScoreRow['rating'],
  ...o,
});

describe('whats changed', () => {
  it('reports score, label, flags, liquidity and signal moves', () => {
    const b = row({ ts: '2026-11-28T00:00:00.000Z', score: 40, label: 'DECAYING', flags: ['PUMP_EXHAUSTED'], liqUsd: 6_000,
      rating: { breakdown: [{ signal: 'dev_share', raw: 0.2 }] } as unknown as ScoreRow['rating'] });
    const d = diffRatings(row({}), b);
    expect(d.scoreDelta).toBe(-30);
    expect(d.labelChanged).toBe(true);
    expect(d.flagsAdded).toEqual(['PUMP_EXHAUSTED']);
    expect(d.liquidityChangePct).toBe(-40);
    expect(d.signals).toEqual([{ signal: 'dev_share', from: 0.05, to: 0.2 }]);
  });
  it('says nothing when nothing moved', () => expect(diffRatings(row({}), row({})).lines).toEqual([]));
});

describe('label-down alert', () => {
  it('fires when a pass turns COLLAPSING or DEAD', () => {
    const kinds = evaluateAlerts(row({ label: 'DEAD', score: 10 }), null, row({}), null, null).map((a) => a.kind);
    expect(kinds).toContain('LABEL_DOWN');
  });
  it('does not fire on DECAYING → DEAD', () => {
    expect(evaluateAlerts(row({ label: 'DEAD' }), null, row({ label: 'DECAYING' }), null, null).map((a) => a.kind)).not.toContain('LABEL_DOWN');
  });
});

describe('MCP prompts', () => {
  it('lists four workflows', () => expect(promptList().map((p) => p.name)).toEqual(['ape_check', 'morning_brief', 'revoke_cleanup', 'exit_plan']));
  it('fills arguments and validates them', () => {
    const r = getPrompt('ape_check', { token: T, usd: '50' });
    expect(r.ok && JSON.stringify(r.result)).toContain('quarn_preflight');
    expect(getPrompt('ape_check', { token: 'not-an-address' }).ok).toBe(false);
    expect(getPrompt('morning_brief', {}).ok).toBe(false);
    expect(getPrompt('nope', {}).ok).toBe(false);
  });
});

describe('telegram commands', () => {
  it('maps commands to tools', () => {
    expect(parseCommand(`/scan ${T}`)).toEqual({ tool: 'quarn_scan_token', args: { address: T } });
    expect(parseCommand(`/check@QuarnBot ${T}`)).toEqual({ tool: 'quarn_preflight', args: { address: T } });
    expect(parseCommand(`/exit ${T} 250`)).toEqual({ tool: 'quarn_exit_plan', args: { address: T, amountUsd: 250 } });
    expect(parseCommand(`look at ${T}`)).toEqual({ tool: 'quarn_preflight', args: { address: T } });
  });
  it('help for /start and unknown commands, silence for chatter', () => {
    expect(parseCommand('/start')).toEqual({ help: true });
    expect(parseCommand('/scan')).toEqual({ help: true });
    expect(parseCommand('gm everyone')).toBeNull();
  });
});
