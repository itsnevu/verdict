import type { SourceMethod, SourceStatus, TokenInputs } from '../types.js';
import { SIGNALS } from './signals.js';
import { effectiveInputs, unusableHolderSpread } from './engine.js';

/**
 * Why each signal has (or lacks) a value, so a reader can tell a flaky source from token behaviour:
 * - ok             the signal was computed
 * - no_data        every source it needs answered, the token just has nothing to measure yet (no sells, no pair age, ...)
 * - source_failed  a source it needs failed or timed out (see `errors`); the signal was left out, never counted as 0
 * - partial        a source answered with incomplete or approximate data (the value, if any, comes from it)
 * - stale          computed, but from market data older than STALE_MS
 */
export type InputStatus = 'ok' | 'no_data' | 'source_failed' | 'partial' | 'stale';

export interface ManifestSource {
  name: string; method: SourceMethod | string; fetchedAt: string; complete: boolean; error?: string;
  /** block the reads were pinned to: re-read at this block to check the value; absent = offchain API, not re-readable at a block */
  atBlock?: string;
}
export interface ManifestRow {
  signal: string;
  status: InputStatus;
  /** the raw input value the engine used (null when it had none) */
  value: number | null;
  /** what the engine did: used the value, or left the signal out and spread its weight over the others. Never read as 0. */
  handling: 'used' | 'dropped_reweighted';
  needs: readonly SourceMethod[];
  /** when the freshest answer this signal relies on was fetched (null when nothing answered) */
  fetchedAt: string | null;
  sources: ManifestSource[];
  errors: string[];
  /** why the engine used or dropped this signal when that is not obvious from the status */
  note?: string;
  /** where on the chain the value can be re-read: one block, or a block range for counts and volumes */
  blocks: { atBlock?: string; fromBlock?: string; toBlock?: string; createdBlock?: string; reReadable: boolean; how: string };
}
export interface InputManifest {
  evaluatedAt: string;
  /** the rule for a missing input, stated once so a reader never has to guess */
  policy: string;
  signals: ManifestRow[];
  /** every source call made while collecting the inputs, in order */
  sources: ManifestSource[];
  summary: { ok: number; noData: number; sourceFailed: number; partial: number; stale: number };
  /** signals that contributed, out of all, and the share of weight they carry */
  coverage: { signals: number; of: number; weight: number };
}

const STALE_MS = 120_000;
/** whether the collected inputs hold data for a source method */
const HAS: Partial<Record<SourceMethod, (i: TokenInputs) => boolean>> = {
  getMarket: (i) => i.market !== null, getHolders: (i) => i.holders !== null, getLaunchMeta: (i) => i.launch !== null,
  getEarlyBuyers: (i) => i.earlyBuyers !== null, getContractFlags: (i) => i.contract !== null,
};
export const POLICY = 'Each source call is retried with backoff. A signal whose input still failed, timed out or does not exist is dropped and its weight is spread over the signals that have data; it is never counted as 0. confidence falls with every failed source. The score always ships with its coverage (signals used / all, and their weight) and scoreRange (the base score with every dropped signal at 0 and at 100), so a score on fewer signals never reads like one on all of them. Onchain reads are pinned to atBlock: re-read at that block to check them. Market data is read from the Uniswap v4 pool onchain: price, in-range liquidity and supply at atBlock, volume, trades, buys and sells from Swap logs over a recorded block range, age from the Initialize block. Every market signal is a ratio in quote-token units; quote to USD (offchain, named) is only used for the absolute liquidity floor. When the pool cannot be read, DexScreener is used and the manifest says the value is not re-readable.';

export function inputManifest(raw: TokenInputs, engineVersion?: string): InputManifest {
  const i = effectiveInputs(raw, engineVersion);
  const holderNote = unusableHolderSpread(raw, engineVersion);
  const calls: ManifestSource[] = i.sources.map((s: SourceStatus) => ({ name: s.name, method: s.method, fetchedAt: s.fetchedAt, complete: s.complete, ...(s.error ? { error: s.error } : {}), ...(s.atBlock ? { atBlock: s.atBlock } : {}) }));
  const marketStale = !!i.marketFetchedAt && Date.parse(i.now) - Date.parse(i.marketFetchedAt) > STALE_MS;

  const signals: ManifestRow[] = SIGNALS.map((s) => {
    const raw = s.compute(i);
    const used = calls.filter((c) => s.needs.includes(c.method as SourceMethod));
    const errors = [...new Set(used.filter((c) => c.error).map((c) => `${c.name}.${c.method}: ${c.error}`))];
    // did the engine actually receive data for each input this signal needs, and was it complete?
    const got = s.needs.map((m) => ({ m, data: HAS[m]?.(i) ?? false, complete: used.some((c) => c.method === m && c.complete) }));
    const fetchedAt = used.filter((c) => c.complete || got.find((g) => g.m === c.method)?.data).map((c) => c.fetchedAt).sort().at(-1) ?? null;
    const anyData = got.some((g) => g.data);
    const incomplete = got.some((g) => g.data && !g.complete);
    let status: InputStatus;
    if (raw !== null) status = incomplete ? 'partial' : marketStale && s.needs.includes('getMarket') ? 'stale' : 'ok';
    else if (!anyData && used.some((c) => c.error)) status = 'source_failed';
    else if (incomplete) status = 'partial';
    else status = 'no_data';
    return { signal: s.key, status, value: raw === null ? null : Number(raw.toPrecision(6)), handling: raw === null ? 'dropped_reweighted' : 'used', needs: s.needs, fetchedAt, sources: used, errors, ...noteFor(s.key, status, raw), blocks: blocksFor(s.key) };
  });

  function blocksFor(key: string): ManifestRow['blocks'] {
    const oc = i.market?.onchain;
    const holderBlock = i.sources.find((c) => c.method === 'getHolders' && c.atBlock)?.atBlock;
    if (['top10_share', 'dev_share', 'holder_growth_24h'].includes(key)) {
      return holderBlock ? { atBlock: holderBlock, reReadable: true, how: 'Transfer logs, totalSupply, balanceOf and getCode at atBlock' } : { reReadable: false, how: 'holder source did not pin a block' };
    }
    if (!oc) return { reReadable: false, how: i.market ? 'offchain market API (DexScreener): not re-readable at a block' : 'no market data' };
    switch (key) {
      case 'liq_ratio': return { atBlock: oc.atBlock, reReadable: true, how: `PoolManager ${oc.manager}.extsload(pool ${oc.poolId} slot0 and liquidity) and totalSupply at atBlock; in-range virtual reserves` };
      case 'vol_mc': return { atBlock: oc.atBlock, fromBlock: oc.window6h.fromBlock, toBlock: oc.window6h.toBlock, reReadable: true, how: 'sum of |quote amount| over the pool Swap logs in [fromBlock, toBlock], over the market cap at atBlock' };
      case 'vol_trend': return { fromBlock: oc.window24h.fromBlock, toBlock: oc.window24h.toBlock, reReadable: true, how: `Swap logs: 6h window from ${oc.window6h.fromBlock}, 24h window from ${oc.window24h.fromBlock}, both to toBlock` };
      case 'buy_sell_ratio': return { fromBlock: oc.window24h.fromBlock, toBlock: oc.window24h.toBlock, reReadable: true, how: 'Swap logs in [fromBlock, toBlock]: a positive token delta is a buy' };
      case 'age_hours': return oc.createdBlock ? { createdBlock: oc.createdBlock, reReadable: true, how: 'pool Initialize log block timestamp' } : { reReadable: false, how: 'Initialize log not found in the searched range; age from the market API' };
      case 'unique_ratio': return { reReadable: false, how: 'not read onchain: a v4 Swap sender is the router, not the trader' };
      default: return { reReadable: false, how: '' };
    }
  }
  function noteFor(key: string, st: InputStatus, v: number | null): { note?: string } {
    if (key === 'top10_share' && holderNote) return { note: `dropped: ${holderNote}` };
    if (st === 'partial' && v !== null) return { note: 'used: computed from an incomplete or approximate source answer; see errors' };
    if (st === 'partial') return { note: 'dropped: the source answered, but not with enough to compute this signal' };
    return {};
  }
  const n = (st: InputStatus) => signals.filter((r) => r.status === st).length;
  return { evaluatedAt: i.now, policy: POLICY, signals, sources: calls, summary: { ok: n('ok'), noData: n('no_data'), sourceFailed: n('source_failed'), partial: n('partial'), stale: n('stale') }, coverage: (() => { const used = signals.filter((r) => r.handling === 'used'); const w = SIGNALS.filter((s) => used.some((r) => r.signal === s.key)).reduce((a, s) => a + s.weight, 0); const t = SIGNALS.reduce((a, s) => a + s.weight, 0); return { signals: used.length, of: SIGNALS.length, weight: Math.round((w / t) * 100) / 100 }; })() };
}
