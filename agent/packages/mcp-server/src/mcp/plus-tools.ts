import { z } from 'zod';
import { TOOLS, QuarnError, checkActions, normAddress, type Envelope, type ToolName } from '@quarn/core';
import type { QuarnService } from '../service.js';
import { readContractReport } from '../skills/contract.js';
import { bundleScan, tokenTax } from '../skills/holders.js';
import { lpStatus, uniswapLink, type DexPair } from '../skills/deep.js';
import { checkPolicy, parsePolicy } from '../skills/policy.js';
import type { ScoreRow } from '../store/types.js';
import type { CallCtx } from './tools.js';

type Out = Omit<Envelope<unknown>, '_meta'> & { _meta?: Partial<Envelope<unknown>['_meta']> };
interface PlusDef<S extends z.ZodTypeAny> {
  name: ToolName; description: string; input: S; cost: (a: z.infer<S>) => number; scope?: string;
  run(a: z.infer<S>, c: CallCtx, svc: QuarnService): Promise<Out>;
}
const def = <S extends z.ZodTypeAny>(d: PlusDef<S>) => d;
const addr = z.string().describe('token contract address, 0x + 40 hex');
const noMeta = { confidence: null } as const;
const asHex = (a: string) => normAddress(a) as `0x${string}`;
const settle = async <T>(p: Promise<T>): Promise<T | null> => { try { return await p; } catch { return null; } };
/** settle within `ms`: a check that is not back by then counts as not read (it keeps running and warms the cache for the next try) */
const within = <T>(p: Promise<T>, ms: number, late: Set<string>, name: string): Promise<T | null> =>
  Promise.race([settle(p), new Promise<null>((r) => setTimeout(() => { late.add(name); r(null); }, ms))]);

/** Deepest pool of `token` on Elysium as DexScreener reports it. */
async function deepestPair(svc: QuarnService, token: string): Promise<DexPair | null> {
  const ps = await svc.dex(token).catch(() => [] as DexPair[]);
  return ps.filter((p) => p.chainId === 'elysium' && p.baseToken.address.toLowerCase() === token.toLowerCase())
    .sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0] ?? null;
}

export type Go = 'GO' | 'CAUTION' | 'NO';
export interface PreflightParts {
  rating: { score: number | null; label: string | null; flags: string[] } | null;
  contract: { risks: string[]; ownershipRenounced: boolean | null; proxy: boolean; paused: boolean | null; isContract: boolean } | null;
  tax: { buyTax: number | null; sellTax: number | null } | null;
  lp: { status: string; risk?: string } | null;
  bundle: { verdict: string; heldShare: number } | null;
  policy: { allowed: boolean; violations: string[] } | null;
  minScore: number;
}

/**
 * Pure verdict for quarn_preflight. NO = do not buy (hard stop), CAUTION = buy only small and watch it, GO = nothing found.
 * Every reason names the check it came from so an agent can repeat it to a human.
 */
export type Line = { check: 'rating' | 'contract' | 'tax' | 'liquidity' | 'bundlers' | 'rules'; status: 'ok' | 'warn' | 'stop' | 'unknown'; text: string };

/** One short line per check, with the data behind it, for the card next to the verdict. */
export function preflightLines(p: PreflightParts): Line[] {
  const out: Line[] = [];
  const r = p.rating;
  if (!r || r.score === null) out.push({ check: 'rating', status: 'unknown', text: 'Rating: no market data' });
  else out.push({ check: 'rating', status: r.label === 'DEAD' || r.label === 'COLLAPSING' || r.score < p.minScore ? 'stop' : r.label === 'DECAYING' || r.flags.includes('PUMP_EXHAUSTED') ? 'warn' : 'ok', text: `Rating ${r.score} · ${r.label}${r.flags.includes('PUMP_EXHAUSTED') ? ' · pump fading' : ''}` });
  const c = p.contract;
  if (!c) out.push({ check: 'contract', status: 'unknown', text: 'Contract: not read' });
  else if (!c.isContract) out.push({ check: 'contract', status: 'stop', text: 'Contract: no code at this address' });
  else {
    const bad: string[] = [];
    if (c.paused) bad.push('trading paused');
    if (c.risks.some((x) => x.startsWith('has blacklist'))) bad.push('can blacklist');
    if (c.risks.some((x) => x.startsWith('owner can mint'))) bad.push('owner can mint');
    if (c.risks.some((x) => x.startsWith('fees can be changed'))) bad.push('tax can change');
    if (c.proxy) bad.push('upgradeable');
    const owner = c.ownershipRenounced === true ? 'ownership renounced' : c.ownershipRenounced === false ? 'has an owner' : 'no owner role';
    out.push({ check: 'contract', status: c.paused ? 'stop' : bad.length ? 'warn' : 'ok', text: `Contract: ${owner}${bad.length ? ` · ${bad.join(', ')}` : ', no risky functions'}` });
  }
  const t = p.tax;
  if (!t || (t.buyTax === null && t.sellTax === null)) out.push({ check: 'tax', status: 'unknown', text: 'Tax: too few recent swaps to measure' });
  else {
    const worst = Math.max(t.buyTax ?? 0, t.sellTax ?? 0);
    const f = (x: number | null) => (x === null ? '?' : `${x}%`);
    out.push({ check: 'tax', status: worst >= 30 ? 'stop' : worst >= 10 ? 'warn' : 'ok', text: `Tax ${f(t.buyTax)} buy · ${f(t.sellTax)} sell (seen onchain)` });
  }
  const l = p.lp;
  if (!l) out.push({ check: 'liquidity', status: 'unknown', text: 'Liquidity: no pool found' });
  else if (l.status === 'no market') out.push({ check: 'liquidity', status: 'stop', text: 'Liquidity: no pool to sell into' });
  else out.push({ check: 'liquidity', status: l.risk === 'high' ? 'warn' : 'ok', text: l.status === 'position-based' ? 'Liquidity: Uniswap v4 positions, owner can pull it' : l.status === 'concentrated' ? 'Liquidity: v3 positions, owner can pull it' : `Liquidity: ${l.status}` });
  const b = p.bundle;
  if (!b) out.push({ check: 'bundlers', status: 'unknown', text: 'Launch wallets: launch not found' });
  else out.push({ check: 'bundlers', status: b.verdict === 'heavy' ? 'stop' : b.verdict === 'moderate' ? 'warn' : 'ok', text: b.verdict === 'clean' ? 'Launch wallets: no bundles found' : b.heldShare === 0 ? `Launch wallets: ${b.verdict} bundle, all sold (0% of supply left)` : `Launch wallets: ${b.verdict} bundle, still holding ${b.heldShare}% of supply` });
  if (p.policy) out.push({ check: 'rules', status: p.policy.allowed ? 'ok' : 'stop', text: p.policy.allowed ? 'Your QUARN.md rules: allowed' : `Your QUARN.md: ${p.policy.violations.join('; ')}` });
  return out;
}

export function preflightVerdict(p: PreflightParts): { verdict: Go; stops: string[]; cautions: string[]; unknown: string[] } {
  const stops: string[] = [], cautions: string[] = [], unknown: string[] = [];
  const r = p.rating;
  if (!r || r.score === null) unknown.push('rating: no market data');
  else if (r.label === 'DEAD' || r.label === 'COLLAPSING') stops.push(`rating ${r.score} ${r.label}`);
  else if (r.score < p.minScore) stops.push(`rating ${r.score} is below your minimum of ${p.minScore}`);
  else if (r.label === 'DECAYING') cautions.push(`rating ${r.score} DECAYING`);
  if (r?.flags.includes('PUMP_EXHAUSTED')) cautions.push('pump exhausted: volume is fading after a spike');

  const c = p.contract;
  if (!c) unknown.push('contract: could not be read');
  else if (!c.isContract) stops.push('no contract code at this address');
  else {
    if (c.paused) stops.push('trading is paused right now');
    if (c.risks.some((x) => x.startsWith('has blacklist'))) cautions.push('contract can blacklist holders from selling');
    if (c.risks.some((x) => x.startsWith('owner can mint'))) cautions.push('owner can mint new supply');
    if (c.risks.some((x) => x.startsWith('fees can be changed'))) cautions.push('owner can change the tax after you buy');
    if (c.proxy) cautions.push('upgradeable proxy: the code can be replaced');
  }

  const t = p.tax;
  if (!t || (t.buyTax === null && t.sellTax === null)) unknown.push('tax: not enough recent swaps to measure');
  else {
    const worst = Math.max(t.buyTax ?? 0, t.sellTax ?? 0);
    if (worst >= 30) stops.push(`observed tax ${worst}% (sell ${t.sellTax ?? '?'}%): likely a honeypot or a trap`);
    else if (worst >= 10) cautions.push(`observed tax ${worst}%`);
  }

  if (!p.lp) unknown.push('liquidity: no pool found');
  else if (p.lp.status === 'no market') stops.push('no pool to sell into');
  else if (p.lp.risk === 'high') cautions.push(`liquidity can be pulled (${p.lp.status})`);

  const b = p.bundle;
  if (!b) unknown.push('bundlers: launch not found');
  else if (b.verdict === 'heavy') stops.push(`bundled launch: linked wallets still hold ${b.heldShare}% of supply`);
  else if (b.verdict === 'moderate') cautions.push(`bundled launch: linked wallets hold ${b.heldShare}% of supply`);

  if (p.policy && !p.policy.allowed) stops.push(...p.policy.violations.map((v) => `your QUARN.md: ${v}`));
  const verdict: Go = stops.length ? 'NO' : cautions.length || unknown.length >= 3 ? 'CAUTION' : 'GO';
  return { verdict, stops, cautions, unknown };
}

/** Constant-product estimate: selling `usd` into a pool whose token side holds `side` USD moves the price by usd / (side + usd). */
export function exitMath(liquidityUsd: number, sellTaxPct: number, sizeUsd: number, maxImpactPct: number) {
  const side = liquidityUsd / 2;
  const impact = side > 0 ? sizeUsd / (side + sizeUsd) : 1;
  const p = maxImpactPct / 100;
  const maxUsd = side > 0 ? (side * p) / (1 - p) : 0;
  const received = sizeUsd * (1 - impact) * (1 - sellTaxPct / 100);
  const chunks = maxUsd > 0 ? Math.max(1, Math.ceil(sizeUsd / maxUsd)) : null;
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return { impactPct: r2(impact * 100), maxSellUsdAtImpact: r2(maxUsd), receivedUsd: r2(received), lostUsd: r2(sizeUsd - received), chunks };
}

/** Score diff between two stored ratings: what moved, in words an agent can forward. */
export function diffRatings(a: ScoreRow, b: ScoreRow) {
  const raw = (r: ScoreRow) => new Map(r.rating.breakdown.map((x) => [x.signal, x.raw]));
  const ra = raw(a), rb = raw(b);
  const signals = [...rb.entries()].filter(([k, v]) => ra.get(k) !== v && !(ra.get(k) == null && v == null))
    .map(([signal, to]) => ({ signal, from: ra.get(signal) ?? null, to }));
  const added = b.flags.filter((f) => !a.flags.includes(f)), removed = a.flags.filter((f) => !b.flags.includes(f));
  const scoreDelta = a.score !== null && b.score !== null ? b.score - a.score : null;
  const liqPct = a.liqUsd && b.liqUsd !== null ? Math.round(((b.liqUsd - a.liqUsd) / a.liqUsd) * 1000) / 10 : null;
  const lines: string[] = [];
  if (scoreDelta) lines.push(`score ${a.score} → ${b.score} (${scoreDelta > 0 ? '+' : ''}${scoreDelta})`);
  if (a.label !== b.label) lines.push(`label ${a.label ?? '–'} → ${b.label ?? '–'}`);
  if (added.length) lines.push(`new flags: ${added.join(', ')}`);
  if (removed.length) lines.push(`cleared flags: ${removed.join(', ')}`);
  if (liqPct !== null && Math.abs(liqPct) >= 10) lines.push(`liquidity ${liqPct > 0 ? '+' : ''}${liqPct}%`);
  return { from: { ts: a.ts, score: a.score, label: a.label }, to: { ts: b.ts, score: b.score, label: b.label }, scoreDelta, labelChanged: a.label !== b.label, flagsAdded: added, flagsRemoved: removed, liquidityChangePct: liqPct, signals, lines };
}

export const PLUS_DEFS = [
  def({
    name: 'quarn_preflight',
    description: 'One call before buying a token on Elysium: rating, contract risks, observed buy/sell tax, whether liquidity can be pulled, bundled launch wallets and (optionally) your QUARN.md rules, merged into GO, CAUTION or NO with the reasons. Use this instead of calling those tools one by one. NO means do not buy. Cost: 3 units.',
    input: z.object({ address: addr, amountUsd: z.number().nonnegative().optional(), rules: z.string().max(20_000).optional().describe('contents of QUARN.md'), minScore: z.number().int().min(0).max(100).default(35) }),
    cost: () => TOOLS.quarn_preflight.cost,
    async run(a, _c, svc) {
      const token = asHex(a.address);
      const c = svc.chains.client('elysium');
      // each check gets 7 s: a slow one is reported as not read instead of holding the whole answer
      const late = new Set<string>();
      const LIMIT = 7_000;
      const [scan, contract, tax, lp, bundle] = await Promise.all([
        within(svc.scan(token), LIMIT, late, 'rating'),
        within(readContractReport(c, token, svc.codeHashes), LIMIT, late, 'contract'),
        within(tokenTax(c, token, { range: svc.walletRange / 4n }), LIMIT, late, 'tax'),
        within(lpStatus(c, token, 'elysium', { range: svc.walletRange, dex: svc.dex }), LIMIT, late, 'liquidity'),
        within(bundleScan(c, token), LIMIT, late, 'bundlers'),
      ]);
      const age = scan?.rating.breakdown.find((b) => b.signal === 'age_hours')?.raw ?? null;
      const policy = a.rules ? checkPolicy(parsePolicy(a.rules), { kind: 'swap', token, amountUsd: a.amountUsd, venue: 'uniswap', tokenScore: scan?.rating.score ?? null, tokenAgeHours: age }) : null;
      const parts: PreflightParts = {
        rating: scan ? { score: scan.rating.score, label: scan.rating.label, flags: scan.rating.flags } : null,
        contract: contract ? { risks: contract.risks, ownershipRenounced: contract.ownershipRenounced, proxy: contract.proxy.isProxy, paused: contract.paused, isContract: contract.isContract } : null,
        tax: tax ? { buyTax: tax.buyTax, sellTax: tax.sellTax } : null,
        lp: lp ? { status: lp.status, risk: 'risk' in lp ? (lp.risk as string | undefined) : undefined } : null,
        bundle: bundle ? { verdict: bundle.verdict, heldShare: bundle.heldShare } : null,
        policy, minScore: a.minScore,
      };
      const v = preflightVerdict(parts);
      const lines = preflightLines(parts).map((l) => (l.status === 'unknown' && late.has(l.check) ? { ...l, text: `${l.text.split(':')[0]}: not back in time, try again` } : l));
      const sym = scan?.rating.symbol ?? contract?.token.symbol ?? token.slice(0, 10);
      const why = v.verdict === 'NO' ? v.stops : v.cautions.length ? v.cautions : v.unknown;
      return {
        data: {
          address: token, symbol: sym, ...v, lines, checkedAt: new Date().toISOString(),
          checks: {
            rating: scan ? { score: scan.rating.score, label: scan.rating.label, flags: scan.rating.flags } : null,
            contract: contract ? { risks: contract.risks, owner: contract.owner, ownershipRenounced: contract.ownershipRenounced, proxy: contract.proxy, clones: contract.clones.length } : null,
            tax, lp, bundle: bundle ? { verdict: bundle.verdict, heldShare: bundle.heldShare, bundles: bundle.bundles.length, clusters: bundle.clusters.length } : null, policy,
          },
        },
        brief: `${sym}: ${v.verdict}${why.length ? `: ${why.slice(0, 3).join('; ')}` : ': no red flags found in rating, contract, tax, liquidity or launch wallets'}.`,
        nextActions: checkActions(v.verdict === 'NO' ? [{ tool: 'quarn_explain_score', reason: 'show the human why', args: { address: token } }]
          : [{ tool: 'quarn_prepare_swap', reason: 'prepare the buy for the user to sign', args: { from: 'NATIVE', to: token, ...(a.amountUsd ? { amountUsd: a.amountUsd } : {}) } },
            { tool: 'quarn_watch_token', reason: 'get alerted after buying', args: { address: token, ttlHours: 24, idempotencyKey: `watch-${token}` } }]),
        _meta: { confidence: scan?.rating.confidence ?? null },
      };
    },
  }),
  def({
    name: 'quarn_bundle_check',
    description: 'Was the launch bundled? Looks at the first ~60 s of trading: wallets that bought in the same block or transaction, and wallets first funded by the same address, then reports how much supply they still hold (clean, light, moderate, heavy). Use on fresh launches before buying. Cost: 1 unit.',
    input: z.object({ address: addr }),
    cost: () => TOOLS.quarn_bundle_check.cost,
    async run(a, _c, svc) {
      const token = asHex(a.address);
      const r = await bundleScan(svc.chains.client('elysium'), token);
      if (!r) throw new QuarnError('LAUNCH_NOT_FOUND', 'could not find the launch (first mint) of this token', true, 'check the address; very old tokens may be outside the indexed range', 422);
      const brief = r.verdict === 'clean' ? `No bundled launch buys among ${r.earlyBuyers} early buyers.`
        : `Bundled launch (${r.verdict}): ${r.wallets.length} linked wallet(s) in ${r.bundles.length} same-block bundle(s) and ${r.clusters.length} funding cluster(s) still hold ${r.heldShare}% of supply.`;
      return { data: { address: token, ...r }, brief, nextActions: checkActions(r.clusters[0] ? [{ tool: 'quarn_trace_funding', reason: 'who funded the cluster', args: { wallet: r.clusters[0].funder } }] : []), _meta: noMeta };
    },
  }),
  def({
    name: 'quarn_exit_plan',
    description: 'How to sell without wrecking the price: for a size in USD or tokens, estimates price impact, what arrives after the observed sell tax, the largest sell that stays under your max impact, and how many chunks to split into. Returns a prefilled Uniswap link the user signs. Constant-product estimate from pool liquidity; concentrated pools can be worse. Cost: 1 unit.',
    input: z.object({ address: addr, amount: z.number().positive().optional().describe('tokens to sell'), amountUsd: z.number().positive().optional(), maxImpactPct: z.number().min(0.1).max(50).default(3) }),
    cost: () => TOOLS.quarn_exit_plan.cost,
    async run(a, _c, svc) {
      const token = asHex(a.address);
      const pair = await deepestPair(svc, token);
      if (!pair || !pair.liquidity?.usd || !pair.priceUsd) throw new QuarnError('NO_MARKET', 'no priced pool for this token on Elysium', false, 'nothing to sell into', 404);
      const price = Number(pair.priceUsd);
      const sizeUsd = a.amountUsd ?? (a.amount ? a.amount * price : null);
      if (!sizeUsd) throw new QuarnError('BAD_INPUT', 'pass amount (tokens) or amountUsd', false, 'add amount or amountUsd', 400);
      const tax = await settle(tokenTax(svc.chains.client('elysium'), token, { range: svc.walletRange / 4n }));
      const sellTax = tax?.sellTax ?? 0;
      const m = exitMath(pair.liquidity.usd, sellTax, sizeUsd, a.maxImpactPct);
      const tokens = sizeUsd / price;
      const chunkTokens = m.chunks ? tokens / m.chunks : tokens;
      const fmt = (n: number) => (n >= 1 ? n.toFixed(2) : n.toPrecision(4));
      return {
        data: {
          address: token, symbol: pair.baseToken.symbol, pool: { dex: pair.dexId, id: pair.pairAddress, liquidityUsd: pair.liquidity.usd }, priceUsd: price,
          sizeUsd: Math.round(sizeUsd * 100) / 100, tokens, sellTaxPct: tax?.sellTax ?? null, ...m, maxImpactPct: a.maxImpactPct,
          plan: m.chunks && m.chunks > 1 ? { chunks: m.chunks, tokensPerChunk: chunkTokens, note: 'wait for the price to recover between chunks; each chunk then stays near your max impact' } : { chunks: 1, tokensPerChunk: tokens },
          link: uniswapLink('elysium', token, 'NATIVE', fmt(chunkTokens)), signedBy: 'you, in your own wallet', method: 'constant product on half the pool liquidity; real impact on concentrated (v3/v4) pools can be higher',
        },
        brief: `Selling $${Math.round(sizeUsd)} of ${pair.baseToken.symbol}: about ${m.impactPct}% price impact${tax?.sellTax ? ` plus ${tax.sellTax}% sell tax` : ''}, ~$${Math.round(m.receivedUsd)} arrives. ${m.chunks && m.chunks > 1 ? `Split into ${m.chunks} sells of ~$${Math.round(sizeUsd / m.chunks)} to stay under ${a.maxImpactPct}%.` : `Within your ${a.maxImpactPct}% limit in one sell.`}`,
        nextActions: [], _meta: noMeta,
      };
    },
  }),
  def({
    name: 'quarn_whats_changed',
    description: 'What changed on a token since a time (default 24 h ago): score and label move, flags added or cleared, liquidity change and every signal whose value moved. Re-scans first so "now" is current. Use for portfolio check-ins instead of re-reading full scans. Cost: 0.5 units.',
    input: z.object({ address: addr, sinceHours: z.number().min(0.25).max(24 * 30).default(24) }),
    cost: () => TOOLS.quarn_whats_changed.cost,
    async run(a, _c, svc) {
      const token = normAddress(a.address);
      const since = new Date(svc.now().getTime() - a.sinceHours * 3_600_000).toISOString();
      await svc.scan(token);
      const rows = await svc.store.history(token, since);
      const before = rows[0] ?? null, after = rows.at(-1) ?? null;
      if (!before || !after || before === after) {
        return { data: { address: token, sinceHours: a.sinceHours, comparable: false }, brief: `No earlier rating within the last ${a.sinceHours} h to compare against; Quarn has rated it once now. Ask again later or watch it.`, nextActions: checkActions([{ tool: 'quarn_watch_token', reason: 'keep a history for next time', args: { address: token, ttlHours: 24, idempotencyKey: `watch-${token}` } }]), _meta: noMeta };
      }
      const d = diffRatings(before, after);
      return { data: { address: token, symbol: after.symbol, sinceHours: a.sinceHours, comparable: true, ...d }, brief: `${after.symbol ?? token.slice(0, 10)} since ${a.sinceHours} h ago: ${d.lines.length ? d.lines.join('; ') : 'nothing material changed'}.`, nextActions: [], _meta: noMeta };
    },
  }),
] as const;
