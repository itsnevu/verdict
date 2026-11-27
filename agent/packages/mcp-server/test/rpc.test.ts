import { describe, expect, it } from 'vitest';
import { RpcError, RpcLayer, RpcNodeError, hostOf, rpcContext, ttlFor, type FetchResult, type Fetcher } from '../src/rpc/client.js';

type Call = { url: string; method: string; params: unknown[] };
const H = (h: Record<string, string> = {}) => ({ get: (k: string) => h[k.toLowerCase()] ?? null });
const ok = (result: unknown): FetchResult => ({ status: 200, headers: H(), body: { jsonrpc: '2.0', id: 1, result } });
const rpcErr = (message: string, code = -32000): FetchResult => ({ status: 200, headers: H(), body: { jsonrpc: '2.0', id: 1, error: { code, message } } });
const http = (status: number, headers: Record<string, string> = {}): FetchResult => ({ status, headers: H(headers), body: null });

/** fake node: `answer` decides per call; records every call */
function fake(answer: (c: Call, n: number) => FetchResult | Promise<FetchResult> | 'timeout') {
  const calls: Call[] = [];
  const fetcher: Fetcher = async (url, payload) => {
    const p = payload as { method: string; params: unknown[] };
    const c = { url, method: p.method, params: p.params };
    calls.push(c);
    const a = await answer(c, calls.length);
    if (a === 'timeout') { const e = new Error('timeout'); e.name = 'TimeoutError'; throw e; }
    return a;
  };
  return { calls, fetcher };
}
const fast = { sleep: async () => {}, random: () => 0 };

describe('RpcLayer', () => {
  it('single-flights identical concurrent requests', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const f = fake(async () => { await gate; return ok('0x1'); });
    const rpc = new RpcLayer({ urls: ['https://a.example/key123'], fetcher: f.fetcher, ...fast });
    const ps = Array.from({ length: 5 }, () => rpc.request({ method: 'eth_getCode', params: ['0xabc', 'latest'] }));
    release();
    expect(await Promise.all(ps)).toEqual(['0x1', '0x1', '0x1', '0x1', '0x1']);
    expect(f.calls).toHaveLength(1);
    expect(rpc.metrics.deduped).toBe(4);
  });

  it('caches by method + params + block, and pinned blocks longer than latest', async () => {
    let now = 0;
    const f = fake(() => ok('0xc0de'));
    const rpc = new RpcLayer({ urls: ['https://a.example'], fetcher: f.fetcher, now: () => now, ...fast });
    await rpc.request({ method: 'eth_getCode', params: ['0xabc', '0x10'] });
    await rpc.request({ method: 'eth_getCode', params: ['0xabc', '0x10'] });
    await rpc.request({ method: 'eth_getCode', params: ['0xabc', '0x11'] }); // other block = other key
    expect(f.calls).toHaveLength(2);
    expect(rpc.metrics.cacheHits).toBe(1);
    now = 60_000; // 'latest' expires after 3 s, a pinned block after 10 min
    await rpc.request({ method: 'eth_getCode', params: ['0xabc', '0x10'] });
    expect(f.calls).toHaveLength(2);
    expect(ttlFor('eth_chainId', [], '0x1')).toBe(3_600_000);
    expect(ttlFor('eth_call', [{}, 'latest'], '0x')).toBe(3_000);
    expect(ttlFor('eth_call', [{}, '0x10'], '0x')).toBe(600_000);
    expect(ttlFor('eth_getTransactionReceipt', ['0x'], null)).toBe(0);
  });

  it('evicts least recently used entries beyond the cache size', async () => {
    const f = fake(() => ok('0x'));
    const rpc = new RpcLayer({ urls: ['https://a.example'], fetcher: f.fetcher, cacheSize: 2, ...fast });
    for (const a of ['0x1', '0x2', '0x3']) await rpc.request({ method: 'eth_getCode', params: [a, '0x10'] });
    expect(rpc.cacheSize).toBe(2);
    await rpc.request({ method: 'eth_getCode', params: ['0x1', '0x10'] });
    expect(f.calls).toHaveLength(4); // 0x1 was evicted
  });

  it('limits concurrency globally (5) and per caller (2)', async () => {
    let active = 0, peak = 0;
    const tick = () => new Promise((r) => setTimeout(r, 5));
    const f = fake(async () => { active++; peak = Math.max(peak, active); await tick(); active--; return ok('0x'); });
    const rpc = new RpcLayer({ urls: ['https://a.example'], fetcher: f.fetcher, ...fast });
    await Promise.all(Array.from({ length: 20 }, (_, i) => rpc.request({ method: 'eth_getCode', params: [`0x${i}`, 'latest'] })));
    expect(peak).toBe(5);
    peak = 0;
    await rpcContext.run({ caller: 'key:abc' }, () =>
      Promise.all(Array.from({ length: 10 }, (_, i) => rpc.request({ method: 'eth_getCode', params: [`0x${100 + i}`, 'latest'] }))));
    expect(peak).toBe(2);
  });

  it('retries a 429 with backoff, honours Retry-After, then succeeds', async () => {
    const sleeps: number[] = [];
    const f = fake((_c, n) => (n === 1 ? http(429, { 'retry-after': '2' }) : ok('0x5')));
    const rpc = new RpcLayer({ urls: ['https://a.example'], fetcher: f.fetcher, sleep: async (ms) => { sleeps.push(ms); }, random: () => 0, cooldownMs: 0 });
    expect(await rpc.request({ method: 'eth_blockNumber' })).toBe('0x5');
    expect(sleeps).toEqual([2000]);
    expect(rpc.metrics.rateLimited['a.example']).toBe(1);
  });

  it('backoff is min(2^n * 250ms, 4s) with full jitter', async () => {
    const sleeps: number[] = [];
    const f = fake(() => http(503));
    const rpc = new RpcLayer({ urls: ['https://a.example'], fetcher: f.fetcher, maxAttempts: 3, sleep: async (ms) => { sleeps.push(ms); }, random: () => 0.999 });
    await expect(rpc.request({ method: 'eth_blockNumber' })).rejects.toMatchObject({ code: 'UPSTREAM_ERROR', retryable: true });
    expect(sleeps).toEqual([499, 999]); // attempt 1 cap 500, attempt 2 cap 1000
    expect(f.calls).toHaveLength(3);
  });

  it('gives up after 3 attempts with RATE_LIMITED (retryable, retry_after)', async () => {
    let now = 0;
    const f = fake(() => http(429));
    const rpc = new RpcLayer({ urls: ['https://a.example'], fetcher: f.fetcher, now: () => now, sleep: async (ms) => { now += ms; }, random: () => 0 });
    const err = await rpc.request({ method: 'eth_blockNumber' }).catch((e) => e);
    expect(err).toBeInstanceOf(RpcError);
    expect(err).toMatchObject({ code: 'RATE_LIMITED', retryable: true });
    expect(err.retryAfterMs).toBeGreaterThan(0);
    expect(f.calls.length).toBeLessThanOrEqual(3);
  });

  it('fails over to the next provider; the rate-limited one cools down for 30 s', async () => {
    let now = 0;
    const f = fake((c) => (c.url.includes('a.example') ? http(429) : ok('0x7')));
    const rpc = new RpcLayer({ urls: ['https://a.example', 'https://b.example'], fetcher: f.fetcher, now: () => now, ...fast });
    expect(await rpc.request({ method: 'eth_blockNumber' })).toBe('0x7');
    now = 10_000; // a is still cooling down: b only
    await rpc.request({ method: 'eth_getCode', params: ['0x1', 'latest'] });
    expect(f.calls.map((c) => c.url)).toEqual(['https://a.example', 'https://b.example', 'https://b.example']);
    now = 31_000; // a is back
    await rpc.request({ method: 'eth_getCode', params: ['0x2', 'latest'] });
    expect(f.calls.some((c, i) => i === 3 && c.url === 'https://b.example')).toBe(true); // b has the better health score now
  });

  it('maps timeouts to UPSTREAM_TIMEOUT and does not retry non-idempotent methods', async () => {
    const f = fake(() => 'timeout');
    const rpc = new RpcLayer({ urls: ['https://a.example'], fetcher: f.fetcher, ...fast });
    await expect(rpc.request({ method: 'eth_chainId' })).rejects.toMatchObject({ code: 'UPSTREAM_TIMEOUT' });
    expect(f.calls).toHaveLength(3);
    const g = fake(() => http(503));
    const rpc2 = new RpcLayer({ urls: ['https://a.example'], fetcher: g.fetcher, ...fast });
    await expect(rpc2.request({ method: 'eth_sendRawTransaction', params: ['0x00'] })).rejects.toMatchObject({ code: 'UPSTREAM_ERROR' });
    expect(g.calls).toHaveLength(1);
  });

  it('passes node errors (reverts) through untouched and unretried', async () => {
    const f = fake(() => rpcErr('execution reverted', 3));
    const rpc = new RpcLayer({ urls: ['https://a.example'], fetcher: f.fetcher, ...fast });
    const e = await rpc.request({ method: 'eth_call', params: [{}, 'latest'] }).catch((x) => x);
    expect(e).toBeInstanceOf(RpcNodeError);
    expect(e).toMatchObject({ code: 3, message: 'execution reverted' });
    expect(f.calls).toHaveLength(1);
  });

  it('chunks eth_getLogs at 5 000 blocks and halves down to 500 on a range limit', async () => {
    const f = fake((c) => {
      const q = c.params[0] as { fromBlock: string; toBlock: string };
      const span = Number(BigInt(q.toBlock) - BigInt(q.fromBlock)) + 1;
      if (span > 1_000) return rpcErr('logs count limit exceeded (10000) consider refine your query');
      return ok([{ blockNumber: q.fromBlock }]);
    });
    const rpc = new RpcLayer({ urls: ['https://a.example'], fetcher: f.fetcher, ...fast });
    const logs = (await rpc.request({ method: 'eth_getLogs', params: [{ address: '0xt', fromBlock: '0x0', toBlock: '0x1387' }] })) as unknown[]; // 0..4999
    const spans = f.calls.map((c) => { const q = c.params[0] as { fromBlock: string; toBlock: string }; return Number(BigInt(q.toBlock) - BigInt(q.fromBlock)) + 1; });
    expect(spans[0]).toBe(5_000);
    expect(Math.max(...spans.slice(1).filter((_, i) => !f.calls[i + 1]!.params.length || true))).toBeLessThanOrEqual(5_000);
    expect(spans.filter((s) => s <= 1_000).reduce((a, b) => a + b, 0)).toBe(5_000); // every block covered exactly once
    expect(spans).toContain(500);
    expect(logs.length).toBe(spans.filter((s) => s <= 1_000).length);
  });

  it('never logs a path or query: host only', () => {
    expect(hostOf('https://elysium.g.alchemy.com/v2/SECRETKEY?x=1')).toBe('elysium.g.alchemy.com');
    const rpc = new RpcLayer({ urls: ['https://a.example/v2/KEY', ' https://b.example '] });
    expect(rpc.hosts).toEqual(['a.example', 'b.example']);
  });
});

describe('RpcLayer provider capabilities', () => {
  it('moves on when a provider cannot serve a request (getLogs without address) and remembers it', async () => {
    const f = fake((c) => {
      const q = (c.params[0] ?? {}) as { address?: string };
      if (c.url.includes('public.example') && c.method === 'eth_getLogs' && !q.address) return rpcErr('Please specify an address in your request');
      return ok(c.method === 'eth_getLogs' ? [{ log: c.url }] : '0x1');
    });
    const rpc = new RpcLayer({ urls: ['https://public.example', 'https://full.example'], fetcher: f.fetcher, ...fast });
    const q = { topics: ['0xddf2'], fromBlock: '0x0', toBlock: '0x10' };
    expect(await rpc.request({ method: 'eth_getLogs', params: [q] })).toEqual([{ log: 'https://full.example' }]);
    await rpc.request({ method: 'eth_getLogs', params: [{ ...q, toBlock: '0x20' }] }); // public is not asked again
    expect(f.calls.filter((c) => c.url.includes('public.example'))).toHaveLength(1);
    await rpc.request({ method: 'eth_getLogs', params: [{ ...q, address: '0xt' }] }); // with an address public is fine
    expect(f.calls.filter((c) => c.url.includes('public.example'))).toHaveLength(2);
  });
});

describe('RpcLayer getLogs chunk memory', () => {
  it('reuses the chunk size it learned for the same query shape', async () => {
    const f = fake((c) => {
      const q = c.params[0] as { fromBlock: string; toBlock: string };
      return Number(BigInt(q.toBlock) - BigInt(q.fromBlock)) + 1 > 500 ? rpcErr('logs count limit exceeded (10000)') : ok([]);
    });
    const rpc = new RpcLayer({ urls: ['https://a.example'], fetcher: f.fetcher, ...fast });
    const q = (from: number, to: number) => ({ method: 'eth_getLogs', params: [{ address: '0xt', topics: ['0xddf2'], fromBlock: `0x${from.toString(16)}`, toBlock: `0x${to.toString(16)}` }] });
    await rpc.request(q(0, 4_999));
    const first = f.calls.length;
    await rpc.request(q(10_000, 14_999));
    expect(f.calls.length - first).toBe(10); // straight to 500-block chunks: no failed 5 000 probe
  });
});

describe('RpcLayer getLogs sparse ranges', () => {
  it('asks a sparse multi-million block range in one call, and splits to 5 000 only when the node refuses', async () => {
    const f = fake((c) => {
      const q = c.params[0] as { fromBlock: string; toBlock: string; topics?: unknown[] };
      const span = BigInt(q.toBlock) - BigInt(q.fromBlock) + 1n;
      if (q.topics && span > 5_000n) return rpcErr('logs count limit exceeded (10000)');
      return ok([]);
    });
    const rpc = new RpcLayer({ urls: ['https://a.example'], fetcher: f.fetcher, ...fast });
    await rpc.request({ method: 'eth_getLogs', params: [{ address: '0xmint', fromBlock: '0x0', toBlock: '0x98967f' }] }); // 10M blocks
    expect(f.calls).toHaveLength(1);
    await rpc.request({ method: 'eth_getLogs', params: [{ address: '0xdense', topics: ['0xddf2'], fromBlock: '0x0', toBlock: '0x4e1f' }] }); // 20 000 blocks
    const spans = f.calls.slice(1).map((c) => { const q = c.params[0] as { fromBlock: string; toBlock: string }; return Number(BigInt(q.toBlock) - BigInt(q.fromBlock)) + 1; });
    expect(spans[0]).toBe(20_000); // asked as is first
    expect(spans[1]).toBe(5_000); // then 5 000-block chunks
    expect(spans.filter((s) => s <= 5_000).reduce((x, y) => x + y, 0)).toBe(20_000); // every block exactly once
    expect(spans.length).toBeLessThanOrEqual(6); // at most one probe above the limit after learning it
    await rpc.request({ method: 'eth_getLogs', params: [{ address: '0xdense', topics: ['0xddf2'], fromBlock: '0x4e20', toBlock: '0x9c3f' }] });
    expect(f.calls.length - 1 - spans.length).toBe(4); // learned: four 5 000-block calls, no failed probe
  });
});
