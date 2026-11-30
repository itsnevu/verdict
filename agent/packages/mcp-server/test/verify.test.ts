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
