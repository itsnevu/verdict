import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LABEL_INDEX, evaluate, inputsHash, verifyRating, type TokenInputs } from '@quarn/core';

const inputs: TokenInputs = JSON.parse(readFileSync(fileURLToPath(new URL('../../../test/fixtures/zolva.json', import.meta.url)), 'utf8'));
const r = evaluate(inputs, '1.3.0');
const hash = inputsHash(inputs);
const b32 = (s: string) => `0x${Buffer.from(s).toString('hex').padEnd(64, '0')}` as `0x${string}`;
const client = (over: Partial<{ hash: string; score: number }> = {}) => ({
  async readContract() {
    return { score: over.score ?? r.score!, label: LABEL_INDEX[r.label as keyof typeof LABEL_INDEX], confidenceBps: 10000, flags: 0, evaluatedAt: BigInt(Math.floor(Date.parse(inputs.now) / 1000)), sourceBlock: 1n, inputsHash: over.hash ?? hash, engineVersion: b32('1.3.0'), attester: '0x00000000000000000000000000000000000a77e5' };
  },
});
const fetchOk = (async () => new Response(JSON.stringify({ data: { inputs, inputsHash: hash, stored: { score: r.score, label: r.label, engineVersion: '1.3.0' } } }), { status: 200 })) as typeof fetch;

describe('verifyRating: checks a rating against the chain without trusting the API', () => {
  it('passes all four steps when the chain, the inputs and the engine agree', async () => {
    const rep = await verifyRating(inputs.address, { client: client() as never, fetch: fetchOk });
    expect(rep.steps.map((s) => [s.step, s.ok])).toEqual([['onchain rating', true], ['fetch inputs', true], ['inputs hash', true], ['re-run engine', true]]);
    expect(rep.ok).toBe(true);
  });
  it('fails the hash step when the served inputs are not what the chain committed to', async () => {
    const rep = await verifyRating(inputs.address, { client: client({ hash: '0x' + '11'.repeat(32) }) as never, fetch: fetchOk });
    expect(rep.steps.find((s) => s.step === 'inputs hash')!.ok).toBe(false);
    expect(rep.ok).toBe(false);
  });
  it('fails the engine step when the onchain score is not what the engine gives', async () => {
    const rep = await verifyRating(inputs.address, { client: client({ score: (r.score! + 7) % 100 }) as never, fetch: fetchOk });
    expect(rep.steps.find((s) => s.step === 're-run engine')!.ok).toBe(false);
  });
});
