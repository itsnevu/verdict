import { describe, expect, it } from 'vitest';
import { runTool } from '../src/mcp/tools.js';
import { T, makeSvc } from './helpers.js';

const ctx = { agentId: 'verify-test', apiKey: null };
const data = (o: Awaited<ReturnType<typeof runTool>>) => (o.envelope as { data: any; brief: string }).data;

describe('quarn_verify_rating: anyone can re-run a stored rating from its recorded inputs', () => {
  it('returns the inputs, their hash and a matching re-run for the latest rating', async () => {
    const { svc } = makeSvc();
    const scan = await runTool(svc, 'quarn_scan_token', { address: T.zolva }, ctx);
    expect(scan.ok).toBe(true);
    const v = await runTool(svc, 'quarn_verify_rating', { address: T.zolva }, ctx);
    expect(v.ok).toBe(true);
    const d = data(v);
    expect(d.match).toBe(true);
    expect(d.stored.score).toBe(d.recomputed.score);
    expect(d.inputsHash).toMatch(/^0x[0-9a-f]{64}$/);
    expect(d.inputs.address).toBe(T.zolva);
    expect(d.manifest.signals).toHaveLength(9);
    expect((v.envelope as { brief: string }).brief).toMatch(/^Verified/);
  });

  it('a rating made by engine 1.0.0 still re-runs to its own score', async () => {
    const { svc } = makeSvc();
    await runTool(svc, 'quarn_scan_token', { address: T.zolva }, ctx);
    const store = svc.store as unknown as { scores: { engineVersion: string; rating: { engineVersion: string } }[] };
    for (const s of store.scores) { s.engineVersion = '1.0.0'; s.rating.engineVersion = '1.0.0'; }
    const d = data(await runTool(svc, 'quarn_verify_rating', { address: T.zolva }, ctx));
    expect(d.stored.engineVersion).toBe('1.0.0');
    expect(d.match).toBe(true);
  });

  it('says plainly when there is no stored rating', async () => {
    const { svc } = makeSvc();
    const v = await runTool(svc, 'quarn_verify_rating', { address: T.zolva }, ctx);
    expect(v.ok).toBe(false);
  });
});

describe('quarn_list_runners applies the current label rule to old ratings', () => {
  it('a stored low-confidence HEALTHY is listed as UNRATED and after the real ones', async () => {
    const { svc } = makeSvc();
    await runTool(svc, 'quarn_scan_token', { address: T.zolva }, ctx);
    const store = svc.store as unknown as { scores: { address: string; score: number | null; label: string | null; confidence: number; ts: string; engineVersion: string }[] };
    store.scores.push({ ...store.scores[0]!, address: '0x00000000000000000000000000000000000000aa', score: 100, label: 'HEALTHY', confidence: 0.3, engineVersion: '1.0.0', ts: '2026-11-30T00:00:00.000Z' } as never);
    const out = await runTool(svc, 'quarn_list_runners', { limit: 10 }, ctx);
    const rows = data(out) as { address: string; label: string; storedLabel: string }[];
    const thin = rows.find((r) => r.address === '0x00000000000000000000000000000000000000aa')!;
    expect(thin.label).toBe('UNRATED');
    expect(thin.storedLabel).toBe('HEALTHY');
    expect(rows[rows.length - 1]!.address).toBe(thin.address);
    const healthyOnly = data(await runTool(svc, 'quarn_list_runners', { label: 'HEALTHY', limit: 10 }, ctx)) as { address: string }[];
    expect(healthyOnly.some((r) => r.address === thin.address)).toBe(false);
  });
});
