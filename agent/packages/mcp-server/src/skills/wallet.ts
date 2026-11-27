import { decodeFunctionResult, encodeFunctionData, erc20Abi, multicall3Abi, parseAbiItem, type Hex } from 'viem';
import { MULTICALL3, type ChainClient } from './chains.js';

const TRANSFER = parseAbiItem('event Transfer(address indexed from, address indexed to, uint256 value)');
const APPROVAL = parseAbiItem('event Approval(address indexed owner, address indexed spender, uint256 value)');
const UNLIMITED = 2n ** 255n;
/** Uniswap Permit2 has the same address on every chain it is deployed to. */
export const KNOWN_SPENDERS: Record<string, string> = { '0x000000000022d473030f116ddee9f6b43ac78ba3': 'Uniswap Permit2' };

async function logsBackwards<T>(c: ChainClient, range: bigint, chunk: bigint, fetch: (from: bigint, to: bigint) => Promise<T[]>): Promise<T[]> {
  const latest = await c.getBlockNumber();
  const start = latest > range ? latest - range : 0n;
  const ranges: [bigint, bigint][] = [];
  for (let b = start; b <= latest; b += chunk) ranges.push([b, b + chunk - 1n > latest ? latest : b + chunk - 1n]);
  const out: T[] = [];
  for (let i = 0; i < ranges.length; i += 4) {
    const got = await Promise.all(ranges.slice(i, i + 4).map(([f, t]) => fetch(f, t)));
    for (const g of got) out.push(...g);
  }
  return out;
}

export interface Holding { token: string; symbol: string | null; decimals: number | null; balance: string; amount: number | null }

/**
 * Tokens the wallet holds now: every token it ever received (one eth_getLogs from `earliest`, like approvals; a wallet
 * over the node's 10 000-log cap falls back to the recent window), then current balances through Multicall3.
 * Newest-received first.
 */
export async function walletHoldings(c: ChainClient, wallet: Hex, o: { range: bigint; chunk?: bigint; max?: number }): Promise<{ holdings: Holding[]; scannedBlocks: string; approximate: boolean; complete: boolean; fromBlock: string; tokensChecked: number }> {
  let logs: { address: string }[];
  let complete = true;
  let from = 0n;
  try {
    logs = (await c.getLogs({ event: TRANSFER, args: { to: wallet }, fromBlock: 'earliest', toBlock: 'latest' })) as { address: string }[];
  } catch {
    const latest = await c.getBlockNumber();
    from = latest > o.range ? latest - o.range : 0n;
    complete = false;
    logs = await logsBackwards(c, o.range, o.chunk ?? 50_000n, (fromBlock, toBlock) =>
      c.getLogs({ event: TRANSFER, args: { to: wallet }, fromBlock, toBlock }) as Promise<{ address: string }[]>);
  }
  const all = [...new Set(logs.map((l) => l.address.toLowerCase()).reverse())];
  const tokens = all.slice(0, o.max ?? 300);
  const bals = await batchRead(c, tokens.map((t) => ({ target: t as Hex, data: encodeFunctionData({ abi: erc20Abi, functionName: 'balanceOf', args: [wallet] }), decode: (d: Hex) => decodeFunctionResult({ abi: erc20Abi, functionName: 'balanceOf', data: d }) })));
  const held = tokens.map((t, i) => ({ t, bal: bals[i] ?? 0n })).filter((x) => x.bal > 0n);
  const [syms, decs] = await Promise.all([
    batchRead(c, held.map(({ t }) => ({ target: t as Hex, data: encodeFunctionData({ abi: erc20Abi, functionName: 'symbol' }), decode: (d: Hex) => decodeFunctionResult({ abi: erc20Abi, functionName: 'symbol', data: d }) }))),
    batchRead(c, held.map(({ t }) => ({ target: t as Hex, data: encodeFunctionData({ abi: erc20Abi, functionName: 'decimals' }), decode: (d: Hex) => decodeFunctionResult({ abi: erc20Abi, functionName: 'decimals', data: d }) }))),
  ]);
  const holdings = held.map(({ t, bal }, i) => {
    const decimals = decs[i] == null ? null : Number(decs[i]);
    return { token: t, symbol: syms[i] ?? null, decimals, balance: bal.toString(), amount: decimals === null ? null : Number(bal) / 10 ** decimals };
  });
  const whole = complete && tokens.length === all.length;
  return { holdings, scannedBlocks: whole ? 'all' : o.range.toString(), approximate: !whole, complete: whole, fromBlock: from.toString(), tokensChecked: tokens.length };
}

export interface ApprovalRow {
  token: string; symbol: string | null; spender: string; spenderLabel: string | null;
  allowance: string; unlimited: boolean; spenderIsContract: boolean; risk: 'high' | 'medium' | 'low'; reasons: string[];
}

/** Pure: how dangerous one live approval is. */
export function rateApproval(a: { allowance: bigint; spenderIsContract: boolean; spenderLabel: string | null }): { risk: ApprovalRow['risk']; reasons: string[] } {
  const reasons: string[] = [];
  const unlimited = a.allowance >= UNLIMITED;
  if (unlimited) reasons.push('unlimited allowance');
  if (!a.spenderIsContract) reasons.push('spender is a plain wallet, not a contract');
  if (!a.spenderLabel) reasons.push('spender is not a known router');
  const risk = !a.spenderIsContract || (unlimited && !a.spenderLabel) ? 'high' : unlimited || !a.spenderLabel ? 'medium' : 'low';
  return { risk, reasons };
}

export interface ApprovalScan { rows: ApprovalRow[]; complete: boolean; fromBlock: string | null; pairsChecked: number }
type ApprovalLog = { address: string; args: { spender?: string } };

/**
 * Every Approval the wallet ever emitted, in one eth_getLogs from `earliest` to `latest`: a normal wallet has far
 * fewer than the node's 10 000-log cap, so its whole history comes back in well under a second. The block tags are
 * not numbers, so the RPC layer sends the call as is instead of splitting it into thousands of 5 000-block pieces.
 * Only a wallet over the cap (a bot) falls back to the recent window, and the result says it is incomplete.
 */
async function approvalLogs(c: ChainClient, wallet: Hex, o: { range: bigint; chunk?: bigint }): Promise<{ logs: ApprovalLog[]; complete: boolean; fromBlock: bigint | null }> {
  try {
    const logs = (await c.getLogs({ event: APPROVAL, args: { owner: wallet }, fromBlock: 'earliest', toBlock: 'latest' })) as ApprovalLog[];
    return { logs, complete: true, fromBlock: 0n };
  } catch {
    const latest = await c.getBlockNumber();
    const logs = await logsBackwards(c, o.range, o.chunk ?? 50_000n, (fromBlock, toBlock) =>
      c.getLogs({ event: APPROVAL, args: { owner: wallet }, fromBlock, toBlock }) as Promise<ApprovalLog[]>);
    return { logs, complete: false, fromBlock: latest > o.range ? latest - o.range : 0n };
  }
}

/** Live (non-zero) approvals granted by the wallet, over its whole history when the node allows, with a risk rating per spender. */
export async function walletApprovals(c: ChainClient, wallet: Hex, o: { range: bigint; chunk?: bigint }): Promise<ApprovalRow[]> {
  return (await scanApprovals(c, wallet, o)).rows;
}

export async function scanApprovals(c: ChainClient, wallet: Hex, o: { range: bigint; chunk?: bigint; maxPairs?: number }): Promise<ApprovalScan> {
  const { logs, complete, fromBlock } = await approvalLogs(c, wallet, o);
  // one row per (token, spender); logs are oldest first, so the newest pairs are kept when there are too many to read
  const all = [...new Map(logs.map((l) => [`${l.address.toLowerCase()}:${String(l.args.spender).toLowerCase()}`, { token: l.address.toLowerCase(), spender: String(l.args.spender).toLowerCase() }])).values()];
  const pairs = all.slice(-(o.maxPairs ?? 150));
  const rows = await readApprovals(c, wallet, pairs);
  return { rows, complete: complete && pairs.length === all.length, fromBlock: fromBlock === null ? null : fromBlock.toString(), pairsChecked: pairs.length };
}

/**
 * Many view calls in one Multicall3 aggregate3 per 100 calls. A call that reverts (not an ERC-20) comes back as null;
 * a failing RPC throws, so a busy node is reported as an error instead of looking like "no approvals".
 */
async function batchRead<T>(c: ChainClient, calls: { target: Hex; data: Hex; decode: (d: Hex) => T }[]): Promise<(T | null)[]> {
  const out: (T | null)[] = [];
  for (let i = 0; i < calls.length; i += 100) {
    const part = calls.slice(i, i + 100);
    const res = (await c.readContract({ address: MULTICALL3, abi: multicall3Abi, functionName: 'aggregate3', args: [part.map((x) => ({ target: x.target, allowFailure: true, callData: x.data }))] })) as readonly { success: boolean; returnData: Hex }[];
    res.forEach((r, j) => { try { out.push(r.success && r.returnData !== '0x' ? part[j]!.decode(r.returnData) : null); } catch { out.push(null); } });
  }
  return out;
}

async function readApprovals(c: ChainClient, wallet: Hex, pairs: { token: string; spender: string }[]): Promise<ApprovalRow[]> {
  // current allowance for every pair at once; symbol and spender code only for the live ones
  const allowances = await batchRead(c, pairs.map((p) => ({
    target: p.token as Hex, data: encodeFunctionData({ abi: erc20Abi, functionName: 'allowance', args: [wallet, p.spender as Hex] }),
    decode: (d: Hex) => decodeFunctionResult({ abi: erc20Abi, functionName: 'allowance', data: d }),
  })));
  const live = pairs.map((p, i) => ({ ...p, allowance: allowances[i] ?? 0n })).filter((p) => p.allowance > 0n);
  const symbols = await batchRead(c, live.map((p) => ({ target: p.token as Hex, data: encodeFunctionData({ abi: erc20Abi, functionName: 'symbol' }), decode: (d: Hex) => decodeFunctionResult({ abi: erc20Abi, functionName: 'symbol', data: d }) })));
  const codes = new Map(await Promise.all([...new Set(live.map((p) => p.spender))].map(async (s) => [s, await c.getCode({ address: s as Hex }).catch(() => undefined)] as const)));
  const rows = live.map(({ token, spender, allowance }, i) => {
    const sym = symbols[i] ?? null;
    const code = codes.get(spender);
    const spenderIsContract = !!code && code !== '0x';
    const spenderLabel = KNOWN_SPENDERS[spender] ?? null;
    const r = rateApproval({ allowance, spenderIsContract, spenderLabel });
    return { token, symbol: sym, spender, spenderLabel, allowance: allowance.toString(), unlimited: allowance >= UNLIMITED, spenderIsContract, ...r };
  });
  const order = { high: 0, medium: 1, low: 2 };
  return rows.filter((r): r is ApprovalRow => r !== null).sort((a, b) => order[a.risk] - order[b.risk]);
}

export interface UnsignedTx { chainId: number; from: string; to: string; data: Hex; value: string; description: string; simulation: { ok: boolean; error?: string } }

/** approve(spender, 0) for each pair, each simulated from the wallet. Nothing is signed or sent. */
export async function prepareRevokes(c: ChainClient, chainId: number, wallet: Hex, pairs: { token: string; spender: string; symbol?: string | null }[]): Promise<UnsignedTx[]> {
  return Promise.all(pairs.map(async (p) => {
    const data = encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [p.spender as Hex, 0n] });
    let simulation: UnsignedTx['simulation'] = { ok: true };
    try { await c.call({ account: wallet, to: p.token as Hex, data }); } catch (e) { simulation = { ok: false, error: (e as Error).message.split('\n')[0] }; }
    return { chainId, from: wallet, to: p.token, data, value: '0', description: `revoke ${p.symbol ?? p.token.slice(0, 10)} approval for ${p.spender.slice(0, 10)}…`, simulation };
  }));
}
