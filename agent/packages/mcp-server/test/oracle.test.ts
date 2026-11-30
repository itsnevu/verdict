import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  FLAG_BITS, LABEL_INDEX, bytes32Text, canonicalJson, evaluate, flagsToMask, inputsHash, maskToFlags, toOracleRating, type OracleRating, type TokenInputs,
} from '@quarn/core';
import { buildApp } from '../src/http/app.js';
import { runTool } from '../src/mcp/tools.js';
import type { OnchainRating } from '../src/oracle.js';
import type { Oracle } from '../src/service.js';
import { T, makeSvc, withKey } from './helpers.js';

const fx = (n: string): TokenInputs => JSON.parse(readFileSync(fileURLToPath(new URL(`../../../test/fixtures/${n}.json`, import.meta.url)), 'utf8'));

describe('onchain encoding (must match QuarnOracle.sol)', () => {
  it('canonical JSON ignores key order, so the inputs hash is stable', () => {
    expect(canonicalJson({ b: 1, a: { d: [3, { y: 1, x: 2 }], c: null } })).toBe('{"a":{"c":null,"d":[3,{"x":2,"y":1}]},"b":1}');
    const i = fx('zolva');
    // rebuild every object with its keys in reverse order
    const reverseKeys = (v: unknown): unknown => (Array.isArray(v) ? v.map(reverseKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, reverseKeys(x)])) : v);
    const shuffled = reverseKeys(i) as TokenInputs;
    expect(JSON.stringify(shuffled)).not.toBe(JSON.stringify(i));
    expect(inputsHash(shuffled)).toBe(inputsHash(i));
    expect(inputsHash(i)).toMatch(/^0x[0-9a-f]{64}$/);
    expect(inputsHash({ ...i, now: '2026-11-16T12:00:01.000Z' })).not.toBe(inputsHash(i));
  });
  it('labels and flag bits match the contract', () => {
    expect(LABEL_INDEX).toEqual({ HEALTHY: 0, WATCH: 1, DECAYING: 2, COLLAPSING: 3, DEAD: 4 });
    expect(FLAG_BITS.PUMP_EXHAUSTED).toBe(1);
    expect(FLAG_BITS.LOW_CONFIDENCE).toBe(128);
    expect(maskToFlags(flagsToMask(['THIN', 'BUNDLED', 'FRESH']))).toEqual(['THIN', 'BUNDLED', 'FRESH']);
    expect(() => bytes32Text('x'.repeat(32))).toThrow();
  });
  it('maps an engine rating to the contract struct', () => {
    const i = fx('zolva');
    const v = evaluate(i);
    const o = toOracleRating(v, i, 123n)!;
    expect(o.score).toBe(v.score);
    expect(o.label).toBe(LABEL_INDEX[v.label!]);
    expect(o.confidenceBps).toBe(10_000);
    expect(maskToFlags(o.flags)).toEqual(v.flags);
    expect(o.evaluatedAt).toBe(BigInt(Date.parse(i.now) / 1000));
    expect(o.inputsHash).toBe(inputsHash(i));
    const none = fx('degraded');
    none.market = null;
    expect(toOracleRating(evaluate(none), none, 1n)).toBeNull();
  });
});

/** In-memory stand-in for the deployed contract, with the same forward-only rule. */
class FakeOracle implements Oracle {
  address = '0x00000000000000000000000000000000000oracle'.replace('oracle', '0bacle') as `0x${string}`;
  chainId = 99901;
  writable = true;
  sent: { token: string; v: OracleRating }[] = [];
  private store = new Map<string, OracleRating>();
  /** how many reads after a write still look like a lagging RPC node (attested: false) */
  lag = 0;
  private stale = 0;
  attester = '0x00000000000000000000000000000000000a77e5' as `0x${string}`;
  async roles() { return { owner: '0x0000000000000000000000000000000000000001' as `0x${string}`, pendingOwner: null }; }
  async blockNumber() { return 115_000_000n; }
  async status() { return { paused: false, canAttest: true }; }
  async readConfirmed(token: `0x${string}`, inputsHash: `0x${string}`, _atBlock: bigint) {
    for (let i = 0; i < 10; i++) {
      const r = await this.read(token);
      if (r.attested && r.inputsHash === inputsHash) return { confirmed: true, onchain: r };
    }
    return { confirmed: false, onchain: await this.read(token) };
  }
  txUrl(h: string) { return `https://elysium.kinetiq.xyz/explorer/tx/${h}`; }
  async read(token: `0x${string}`): Promise<OnchainRating> {
    if (this.stale > 0) { this.stale--; return { attested: false }; }
    const v = this.store.get(token);
    if (!v) return { attested: false };
    return { attested: true, score: v.score, inputsHash: v.inputsHash, evaluatedAt: new Date(Number(v.evaluatedAt) * 1000).toISOString() };
  }
  async attest(token: `0x${string}`, v: OracleRating) {
    const prev = this.store.get(token);
    if (prev && v.evaluatedAt <= prev.evaluatedAt) throw new Error('NotNewer');
    this.store.set(token, v);
    this.sent.push({ token, v });
    this.stale = this.lag;
    return { txHash: `0x${String(this.sent.length).padStart(64, '0')}` as `0x${string}`, blockNumber: 115_000_001n };
  }
}

const withOracle = (o: FakeOracle | null) => {
  const ctx = makeSvc();
  (ctx.svc as { oracle: Oracle | null }).oracle = o;
  return ctx;
};

describe('quarn_attest_token', () => {
  it('reports ORACLE_NOT_CONFIGURED without an attester', async () => {
    const { svc } = withOracle(null);
    const key = await withKey(svc, ['attest']);
    const r = await runTool(svc, 'quarn_attest_token', { address: T.zolva, idempotencyKey: 'attest-0001' }, { agentId: 'a', apiKey: key });
    expect(r.ok ? null : r.envelope.error.code).toBe('ORACLE_NOT_CONFIGURED');
  });
  it('needs the attest scope', async () => {
    const { svc } = withOracle(new FakeOracle());
    const key = await withKey(svc, ['watch']);
    const r = await runTool(svc, 'quarn_attest_token', { address: T.zolva, idempotencyKey: 'attest-0002' }, { agentId: 'a', apiKey: key });
    expect(r.ok ? null : r.envelope.error.code).toBe('SCOPE_REQUIRED');
  });
  it('writes once, then reuses the onchain record for identical inputs, and replays by idempotency key', async () => {
    const o = new FakeOracle();
    const { svc } = withOracle(o);
    const key = await withKey(svc, ['attest']);
    const k = { agentId: 'a', apiKey: key };
    const first = await runTool(svc, 'quarn_attest_token', { address: T.zolva, idempotencyKey: 'attest-0003' }, k);
    expect(first.ok).toBe(true);
    const d1 = (first as { envelope: { data: Record<string, unknown> } }).envelope.data;
    expect(d1.alreadyOnchain).toBe(false);
    expect(d1.txHash).toMatch(/^0x0+1$/);
    expect(o.sent).toHaveLength(1);
    expect(o.sent[0]!.v.inputsHash).toBe(inputsHash((await svc.scan(T.zolva)).inputs));

    const replay = await runTool(svc, 'quarn_attest_token', { address: T.zolva, idempotencyKey: 'attest-0003' }, k);
    expect((replay as { envelope: { data: { replayed: boolean } } }).envelope.data.replayed).toBe(true);

    const same = await runTool(svc, 'quarn_attest_token', { address: T.zolva, idempotencyKey: 'attest-0004' }, k);
    expect((same as { envelope: { data: { alreadyOnchain: boolean } } }).envelope.data.alreadyOnchain).toBe(true);
    expect(o.sent).toHaveLength(1);
  });
  it('scan shows the onchain record and suggests attesting when it is stale', async () => {
    const o = new FakeOracle();
    const { svc } = withOracle(o);
    const before = await runTool(svc, 'quarn_scan_token', { address: T.rushr }, { agentId: 'a', apiKey: null });
    const env = (before as { envelope: { data: { onchain: { attested: boolean; matchesCurrent: boolean } }; nextActions: { tool: string }[] } }).envelope;
    expect(env.data.onchain).toMatchObject({ attested: false, matchesCurrent: false, chainId: 99901 });
    expect(env.nextActions.map((n) => n.tool)).toContain('quarn_attest_token');
    const key = await withKey(svc, ['attest']);
    await runTool(svc, 'quarn_attest_token', { address: T.rushr, idempotencyKey: 'attest-0005' }, { agentId: 'a', apiKey: key });
    const after = await runTool(svc, 'quarn_scan_token', { address: T.rushr }, { agentId: 'a', apiKey: null });
    const env2 = (after as { envelope: { data: { onchain: { matchesCurrent: boolean } }; nextActions: { tool: string }[] } }).envelope;
    expect(env2.data.onchain.matchesCurrent).toBe(true);
    expect(env2.nextActions.map((n) => n.tool)).not.toContain('quarn_attest_token');
  });
  it('a broken oracle never breaks a scan', async () => {
    const o = new FakeOracle();
    o.read = async () => { throw new Error('rpc down\nlong body'); };
    const { svc } = withOracle(o);
    const r = await runTool(svc, 'quarn_scan_token', { address: T.rushr }, { agentId: 'a', apiKey: null });
    expect(r.ok).toBe(true);
    expect((r as { envelope: { data: { onchain: { error: string } } } }).envelope.data.onchain.error).toBe('oracle read failed');
  });
  it('is exposed over HTTP and in health', async () => {
    const { svc } = withOracle(new FakeOracle());
    const key = await withKey(svc, ['attest']);
    const app = buildApp(svc);
    const r = await app.inject({ method: 'POST', url: '/v1/attest', headers: { authorization: `Bearer ${key}` }, payload: { address: T.nifty, idempotencyKey: 'attest-http-1' } });
    expect(r.statusCode).toBe(200);
    expect(r.json().data.txHash).toMatch(/^0x/);
    const h = (await app.inject({ url: '/v1/health' })).json().data;
    expect(h.oracle).toMatchObject({ chainId: 99901, writable: true, paused: false, canAttest: true });
  });
});

describe('quarn_attest_token reads back only once the write is visible', () => {
  it('a lagging RPC (first reads attested: false) still returns the confirmed rating', async () => {
    const o = new FakeOracle(); o.lag = 3;
    const { svc } = withOracle(o);
    const key = await withKey(svc, ['attest']);
    const out = await runTool(svc, 'quarn_attest_token', { address: T.zolva, idempotencyKey: 'lag-test-0001' }, { agentId: 'a', apiKey: key });
    expect(out.ok).toBe(true);
    const d = (out.envelope as { data: any; brief: string }).data;
    expect(d.confirmed).toBe(true);
    expect(d.onchain.attested).toBe(true);
    expect(d.onchain.inputsHash).toBe(d.inputsHash);
    expect((out.envelope as { brief: string }).brief).toMatch(/read back onchain with the same inputsHash/);
  });
});

describe('quarn_verify_rating shows who stands behind the onchain copy', () => {
  it('owner, attester, the onchain rating and whether its hash is this rating, plus the steps to check it', async () => {
    const o = new FakeOracle();
    const { svc } = withOracle(o);
    const key = await withKey(svc, ['attest']);
    const at = await runTool(svc, 'quarn_attest_token', { address: T.zolva, idempotencyKey: 'verify-oracle-01' }, { agentId: 'a', apiKey: key });
    expect(at.ok).toBe(true);
    const v = await runTool(svc, 'quarn_verify_rating', { address: T.zolva }, { agentId: 'a', apiKey: null });
    const d = (v.envelope as { data: any }).data;
    expect(d.oracle.address).toBe(o.address);
    expect(d.oracle.owner).toMatch(/^0x/);
    expect(d.oracle.serverAttester).toBe(o.attester);
    expect(d.oracle.onchain.attested).toBe(true);
    expect(d.oracle.onchainMatchesThisRating).toBe(true);
    expect(d.oracle.howToCheck).toHaveLength(4);
  });
});
