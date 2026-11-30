import { createPublicClient, http, type PublicClient } from 'viem';
import { evaluate } from './score/engine.js';
import { inputsHash, QUARN_ORACLE_ABI, LABELS_BY_INDEX } from './onchain.js';
import type { TokenInputs } from './types.js';

/**
 * Check a Quarn rating without trusting Quarn: read what the oracle holds, fetch the inputs it commits to,
 * hash them here, and re-run this engine here.
 *
 *   1. ratingOf(token) on QuarnOracle: score, label, inputsHash, engineVersion, evaluatedAt, attester
 *   2. GET {api}/v1/ratings/{token}?at={evaluatedAt}: the recorded inputs behind that rating
 *   3. keccak256(canonical JSON of the inputs) must equal the onchain inputsHash
 *   4. evaluate(inputs, engineVersion) must give the onchain score and label
 * Each step is reported separately, so a failure says which link broke.
 */
export const DEFAULT_ORACLE = '0xf3115b5170cd672efe62a84428196dbe8354c525';
export const DEFAULT_RPC = 'https://rpc.elysium.kinetiq.xyz';
export const DEFAULT_API = 'https://quarn.xyz';

export interface VerifyOptions { oracle?: string; rpc?: string; api?: string; fetch?: typeof fetch; client?: Pick<PublicClient, 'readContract'>; mode?: 'onchain' | 'latest' }
export interface VerifyStep { step: string; ok: boolean; detail: string }
export interface VerifyReport { token: string; ok: boolean; steps: VerifyStep[]; onchain: Record<string, unknown> | null; inputs: TokenInputs | null }

const text32 = (h: string) => Buffer.from(h.replace(/^0x/, ''), 'hex').toString('utf8').replace(/\0+$/, '');

export async function verifyRating(token: string, o: VerifyOptions = {}): Promise<VerifyReport> {
  const t = token.toLowerCase();
  const f = o.fetch ?? fetch;
  const api = (o.api ?? DEFAULT_API).replace(/\/$/, '');
  const client = o.client ?? (createPublicClient({ transport: http(o.rpc ?? DEFAULT_RPC, { timeout: 20_000 }) }) as unknown as Pick<PublicClient, 'readContract'>);
  const steps: VerifyStep[] = [];
  const add = (step: string, ok: boolean, detail: string) => { steps.push({ step, ok, detail }); return ok; };

  // 1. what the chain holds
  let onchain: Record<string, unknown> | null = null;
  let at: string | null = null;
  if (o.mode !== 'latest') {
    const v = await client.readContract({ address: (o.oracle ?? DEFAULT_ORACLE) as `0x${string}`, abi: QUARN_ORACLE_ABI, functionName: 'ratingOf', args: [t as `0x${string}`] });
    if (v.evaluatedAt === 0n) {
      add('onchain rating', false, `no rating for ${t} on ${o.oracle ?? DEFAULT_ORACLE}`);
      return { token: t, ok: false, steps, onchain: null, inputs: null };
    }
    onchain = { score: v.score, label: LABELS_BY_INDEX[v.label], inputsHash: v.inputsHash, engineVersion: text32(v.engineVersion), evaluatedAt: new Date(Number(v.evaluatedAt) * 1000).toISOString(), sourceBlock: v.sourceBlock.toString(), attester: v.attester };
    at = onchain.evaluatedAt as string;
    add('onchain rating', true, `score ${v.score} ${onchain.label}, engine ${onchain.engineVersion}, evaluated ${at}, attester ${v.attester}`);
  }

  // 2. the recorded inputs
  const res = await f(`${api}/v1/ratings/${t}${at ? `?at=${encodeURIComponent(at)}` : ''}`);
  const body = (await res.json().catch(() => ({}))) as { data?: { inputs: TokenInputs; inputsHash: string; stored: { score: number | null; label: string | null; engineVersion: string } } };
  if (!res.ok || !body.data) {
    add('fetch inputs', false, `${api}/v1/ratings/${t} answered ${res.status}`);
    return { token: t, ok: false, steps, onchain, inputs: null };
  }
  const { inputs, stored } = body.data;
  add('fetch inputs', true, `${Object.keys(inputs).length} fields, evaluated ${inputs.now}`);

  // 3. hash them here
  const mine = inputsHash(inputs);
  const want = (onchain?.inputsHash as string | undefined) ?? body.data.inputsHash;
  add('inputs hash', mine.toLowerCase() === want.toLowerCase(), `keccak256 here ${mine} vs ${onchain ? 'onchain' : 'served'} ${want}`);

  // 4. re-run the engine here
  const version = (onchain?.engineVersion as string | undefined) ?? stored.engineVersion;
  const r = evaluate(inputs, version);
  const expScore = (onchain?.score as number | undefined) ?? stored.score;
  const expLabel = (onchain?.label as string | undefined) ?? stored.label;
  add('re-run engine', r.score === expScore && r.label === expLabel, `engine ${version} here: ${r.score} ${r.label} vs ${onchain ? 'onchain' : 'stored'} ${expScore} ${expLabel}`);

  return { token: t, ok: steps.every((s) => s.ok), steps, onchain, inputs };
}
