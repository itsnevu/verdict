import { erc20Abi, parseAbiItem, type Hex } from 'viem';
import type { ChainClient } from './chains.js';

const TRANSFER = parseAbiItem('event Transfer(address indexed from, address indexed to, uint256 value)');
const ZERO = '0x0000000000000000000000000000000000000000';
const DEAD = '0x000000000000000000000000000000000000dead';

type Flow = { from: string; to: string; value: bigint; tx: string };

/** getLogs that halves the block span when the RPC caps the number of logs per call. */
async function getSplit(c: ChainClient, token: Hex, fromBlock: bigint, toBlock: bigint, depth = 0): Promise<unknown[]> {
  try { return await c.getLogs({ address: token, event: TRANSFER, fromBlock, toBlock }); }
  catch (e) {
    if (depth > 8 || toBlock <= fromBlock || !/limit|too many|exceed/i.test((e as Error).message)) throw e;
    const mid = fromBlock + (toBlock - fromBlock) / 2n;
    const [a, b] = await Promise.all([getSplit(c, token, fromBlock, mid, depth + 1), getSplit(c, token, mid + 1n, toBlock, depth + 1)]);
    return [...a, ...b];
  }
}

/** Transfer logs of one token over the last `range` blocks, oldest first. */
async function flows(c: ChainClient, token: Hex, range: bigint, chunk = 50_000n): Promise<{ rows: Flow[]; from: bigint; to: bigint }> {
  const latest = await c.getBlockNumber();
  const start = latest > range ? latest - range : 0n;
  const spans: [bigint, bigint][] = [];
  for (let b = start; b <= latest; b += chunk) spans.push([b, b + chunk - 1n > latest ? latest : b + chunk - 1n]);
  const rows: Flow[] = [];
  for (let i = 0; i < spans.length; i += 4) {
    const got = await Promise.all(spans.slice(i, i + 4).map(([f, t]) => getSplit(c, token, f, t)));
    for (const g of got) for (const l of g as unknown as { args: { from: string; to: string; value: bigint }; transactionHash: string }[]) {
      rows.push({ from: l.args.from.toLowerCase(), to: l.args.to.toLowerCase(), value: l.args.value, tx: l.transactionHash });
    }
  }
  return { rows, from: start, to: latest };
}

/** Contract or plain wallet. A failed lookup is thrown, never cached as "wallet": a rate-limited burst used to turn pools into wallets. */
async function isContract(c: ChainClient, a: string, cache: Map<string, boolean>) {
  if (!cache.has(a)) cache.set(a, Boolean(await c.getCode({ address: a as Hex })));
  return cache.get(a)!;
}

export interface HolderNode { address: string; share: number; balance: string; isContract: boolean; label: string | null }
export interface HolderLink { a: string; b: string; transfers: number }

/**
 * Bubble map: the largest holders among addresses active in the window, sized by real balanceOf,
 * linked when they sent the token to each other in the window. Window-limited: quiet whales can be missed.
 */
export async function holderMap(c: ChainClient, token: Hex, o: { range: bigint; max?: number }) {
  const { rows, from, to } = await flows(c, token, o.range);
  const seen = new Map<string, bigint>();
  for (const r of rows) seen.set(r.to, (seen.get(r.to) ?? 0n) + r.value);
  const candidates = [...seen.entries()].filter(([a]) => a !== ZERO).sort((x, y) => (y[1] > x[1] ? 1 : -1)).slice(0, 60).map(([a]) => a);
  const [supply, balances] = await Promise.all([
    c.readContract({ address: token, abi: erc20Abi, functionName: 'totalSupply' }) as Promise<bigint>,
    Promise.all(candidates.map((a) => (c.readContract({ address: token, abi: erc20Abi, functionName: 'balanceOf', args: [a as Hex] }) as Promise<bigint>).catch(() => 0n))),
  ]);
  const top = candidates.map((a, i) => ({ a, b: balances[i]! })).filter((x) => x.b > 0n).sort((x, y) => (y.b > x.b ? 1 : -1)).slice(0, o.max ?? 30);
  const cache = new Map<string, boolean>();
  const nodes: HolderNode[] = await Promise.all(top.map(async ({ a, b }) => ({
    address: a,
    balance: b.toString(),
    share: supply > 0n ? Number((b * 1_000_000n) / supply) / 10_000 : 0,
    isContract: await isContract(c, a, cache).catch(() => false), // display only, not cached
    label: a === DEAD ? 'burn' : a === token.toLowerCase() ? 'token contract' : null,
  })));
  const ids = new Set(nodes.map((n) => n.address));
  const linkMap = new Map<string, number>();
  for (const r of rows) {
    if (r.from === r.to || !ids.has(r.from) || !ids.has(r.to)) continue;
    const k = r.from < r.to ? `${r.from}|${r.to}` : `${r.to}|${r.from}`;
    linkMap.set(k, (linkMap.get(k) ?? 0) + 1);
  }
  const links: HolderLink[] = [...linkMap.entries()].map(([k, n]) => { const [a, b] = k.split('|') as [string, string]; return { a, b, transfers: n }; });
  const top10 = nodes.slice(0, 10).reduce((s, n) => s + n.share, 0);
  return { totalSupply: supply.toString(), nodes, links, top10Share: Math.round(top10 * 100) / 100, transfersRead: rows.length, fromBlock: from.toString(), toBlock: to.toString(), approximate: true as const };
}

const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };

/**
 * Observed tax, measured per real swap. For the latest transactions that move the token, the signer (tx.from)
 * is the trader. A buy: the trader only receives; tax = 1 - received / largest single transfer in the tx
 * (what left the pool). A sell: the trader only sends; tax = 1 - what reached the pool / what the trader sent.
 * Works through routers and fee wallets alike. Pool fees are paid in the other token, so they do not count.
 */
export async function tokenTax(c: ChainClient, token: Hex, o: { range: bigint; samples?: number }) {
  const { rows, from, to } = await flows(c, token, o.range);
  const byTx = new Map<string, Flow[]>();
  for (const r of rows) { const g = byTx.get(r.tx); if (g) g.push(r); else byTx.set(r.tx, [r]); }
  // only plain swaps are worth a lookup: 1-3 transfers, no mint or burn (keeps RPC calls low)
  const txs = [...byTx.entries()].filter(([, g]) => g.length <= 3 && !g.some((f) => f.from === ZERO || f.to === ZERO)).map(([h]) => h).slice(-(o.samples ?? 60));
  const signers = await Promise.all(txs.map((h) => c.getTransaction({ hash: h as Hex }).then((t) => t.from.toLowerCase()).catch(() => null)));
  const buys: number[] = [], sells: number[] = [];
  const pct = (part: bigint, whole: bigint) => (whole > 0n ? Math.max(0, Number(((whole - part) * 1_000_000n) / whole) / 10_000) : 0);
  txs.forEach((h, i) => {
    const me = signers[i];
    const g = byTx.get(h)!;
    // skip mints, burns and multi-hop routes: a plain swap moves the token 1-3 times
    if (!me || g.length > 3 || g.some((f) => f.from === ZERO || f.to === ZERO)) return;
    const got = g.filter((f) => f.to === me).reduce((a, f) => a + f.value, 0n);
    const sent = g.filter((f) => f.from === me).reduce((a, f) => a + f.value, 0n);
    if (got > 0n && sent === 0n) {
      const largest = g.reduce((m, f) => (f.value > m ? f.value : m), 0n);
      buys.push(pct(got, largest));
    } else if (sent > 0n && got === 0n) {
      const onward = g.filter((f) => f.from !== me);
      // direct: trader -> pool (+ trader -> fee); routed: trader -> router -> pool (+ router -> fee)
      const reached = onward.length ? onward.reduce((m, f) => (f.value > m ? f.value : m), 0n) : g.reduce((m, f) => (f.value > m ? f.value : m), 0n);
      sells.push(pct(reached, sent));
    }
  });
  // a real tax hits (nearly) every trade on that side, so require it in most samples before reporting it
  const side = (xs: number[]) => {
    if (xs.length < 3) return null;
    const taxed = xs.filter((x) => x >= 0.5);
    return taxed.length / xs.length >= 0.7 ? Math.round((median(taxed) ?? 0) * 100) / 100 : 0;
  };
  return {
    buyTax: side(buys), sellTax: side(sells), transferTax: null as number | null,
    samples: { buys: buys.length, sells: sells.length },
    transfersRead: rows.length, fromBlock: from.toString(), toBlock: to.toString(), observed: true as const,
  };
}

/* ───────── bundler detection ───────── */
const EXPLORER_API = process.env.ELYSIUM_EXPLORER_API_URL ?? 'https://elysium.kinetiq.xyz/explorer/api'

/** First wallet that sent native HYPE to this address (Blockscout txlist, oldest first). */
async function nativeFunder(wallet: string): Promise<string | null> {
  try {
    const u = `${EXPLORER_API}?module=account&action=txlist&address=${wallet}&sort=asc&page=1&offset=10`
    const r = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; quarn)' }, signal: AbortSignal.timeout(10_000) })
    const j = (await r.json()) as { result?: { from: string; to: string; value: string }[] }
    const f = (j.result ?? []).find((t) => t.to?.toLowerCase() === wallet && BigInt(t.value || '0') > 0n)
    return f ? f.from.toLowerCase() : null
  } catch { return null }
}

/**
 * The first block the token moved in: its launch. Walks back from the newest block in large spans and stops at the
 * first empty span before the mints: a launchpad token born today is found in one or two calls, not by scanning
 * from genesis.
 */
async function launchBlock(c: ChainClient, token: Hex): Promise<bigint | null> {
  const latest = await c.getBlockNumber()
  const step = 2_000_000n
  let first: bigint | null = null
  for (let to = latest; to >= 0n; to -= step) {
    const from = to - step + 1n > 0n ? to - step + 1n : 0n
    const logs = (await c.getLogs({ address: token, event: TRANSFER, args: { from: ZERO as Hex }, fromBlock: from, toBlock: to } as never).catch(() => [])) as unknown as { blockNumber: bigint }[]
    if (logs.length) first = logs[0]!.blockNumber
    else if (first !== null) break
    if (from === 0n) break
  }
  return first
}

export interface Bundle { block: string; wallets: string[]; sameTx: boolean }
export interface FundingCluster { funder: string; wallets: string[] }

/**
 * Bundler check. Looks at the first ~60 s of trading after launch: wallets that bought in the same block (or the
 * same transaction) are bundles; wallets first funded with HYPE by the same address are a funding cluster.
 * Reports how much of the supply those wallets still hold now.
 */
export async function bundleScan(c: ChainClient, token: Hex, o: { windowBlocks?: number; maxBuyers?: number } = {}) {
  const start = await launchBlock(c, token)
  if (start === null) return null
  const end = start + BigInt(o.windowBlocks ?? 600)
  const raw = (await getSplit(c, token, start, end)) as unknown as { args: { from: string; to: string; value: bigint }; transactionHash: string; blockNumber: bigint }[]
  const cache = new Map<string, boolean>()
  const tok = token.toLowerCase()
  // contract-or-wallet for every address in the window, all at once (the RPC layer batches them into one request);
  // asked one by one inside the loop below this was ~70 sequential calls, ~8 s
  const addrs = [...new Set(raw.slice(0, 600).flatMap((l) => [l.args.from.toLowerCase(), l.args.to.toLowerCase()]))].filter((a) => a !== ZERO && a !== DEAD && a !== tok)
  // 40 at a time = one batched request each; a lookup that fails is retried one by one in the loop
  for (let i = 0; i < addrs.length; i += 40) await Promise.all(addrs.slice(i, i + 40).map((a) => isContract(c, a, cache).catch(() => null)))
  // buys: tokens leaving a contract (pool, PoolManager, launchpad) to a plain wallet
  const buys: { wallet: string; block: bigint; tx: string }[] = []
  for (const l of raw) {
    const from = l.args.from.toLowerCase(), to = l.args.to.toLowerCase()
    if (from === ZERO || to === ZERO || to === DEAD || to === tok) continue
    if (buys.some((b) => b.wallet === to)) continue
    let fromIs: boolean, toIs: boolean
    try { fromIs = await isContract(c, from, cache); toIs = await isContract(c, to, cache) } catch { continue } // unknown: skip, never guess
    if (!fromIs || toIs) continue
    buys.push({ wallet: to, block: l.blockNumber, tx: l.transactionHash })
    if (buys.length >= (o.maxBuyers ?? 60)) break
  }
  const byBlock = new Map<string, typeof buys>()
  for (const b of buys) { const k = b.block.toString(); byBlock.set(k, [...(byBlock.get(k) ?? []), b]) }
  const bundles: Bundle[] = [...byBlock.entries()].filter(([, g]) => g.length >= 2)
    .map(([block, g]) => ({ block, wallets: g.map((x) => x.wallet), sameTx: new Set(g.map((x) => x.tx)).size < g.length }))

  const funders = await Promise.all(buys.slice(0, 40).map(async (b) => ({ wallet: b.wallet, funder: await nativeFunder(b.wallet) })))
  const byFunder = new Map<string, string[]>()
  for (const f of funders) if (f.funder) byFunder.set(f.funder, [...(byFunder.get(f.funder) ?? []), f.wallet])
  const clusters: FundingCluster[] = [...byFunder.entries()].filter(([, w]) => w.length >= 2).map(([funder, wallets]) => ({ funder, wallets }))

  const flagged = [...new Set([...bundles.flatMap((x) => x.wallets), ...clusters.flatMap((x) => x.wallets)])]
  const supply = (await c.readContract({ address: token, abi: erc20Abi, functionName: 'totalSupply' })) as bigint
  const held = await Promise.all(flagged.map(async (w) => ({ w, b: (await c.readContract({ address: token, abi: erc20Abi, functionName: 'balanceOf', args: [w as Hex] }).catch(() => 0n)) as bigint })))
  const funderOf = new Map(funders.filter((f) => f.funder).map((f) => [f.wallet, f.funder!]))
  const blockOf = new Map(buys.map((b) => [b.wallet, b.block.toString()]))
  const wallets = held.map(({ w, b }) => ({
    address: w, share: supply > 0n ? Number((b * 1_000_000n) / supply) / 10_000 : 0, balance: b.toString(),
    funder: funderOf.get(w) ?? null, block: blockOf.get(w) ?? null,
    bundled: bundles.some((x) => x.wallets.includes(w)), sameFunder: clusters.some((x) => x.wallets.includes(w)),
  })).sort((a, b) => b.share - a.share)
  const heldShare = Math.round(wallets.reduce((s, x) => s + x.share, 0) * 100) / 100
  const verdict = !flagged.length ? 'clean' : heldShare >= 20 ? 'heavy' : heldShare >= 5 ? 'moderate' : 'light'
  return { launchBlock: start.toString(), earlyBuyers: buys.length, bundles, clusters, wallets, heldShare, verdict, windowBlocks: o.windowBlocks ?? 600 }
}
