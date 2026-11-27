import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';

/**
 * The only way out to JSON-RPC. Every viem client the server builds uses `RpcLayer.request` as its transport
 * (see `rpcTransport` / ChainRegistry), so tools never talk to a node directly.
 *
 *   request → single-flight (sha256 of method+params) → cache → limiter (global + per caller)
 *           → provider with the best health that is not cooling down → retry idempotent reads on
 *             429 / 5xx / timeout with full-jitter backoff, honouring Retry-After (max 3 attempts)
 *           → still failing: RpcError RATE_LIMITED / UPSTREAM_ERROR / UPSTREAM_TIMEOUT (retryable)
 *
 * eth_getLogs over a numeric range is tried as asked; when the node caps it, it is split into 5 000-block
 * chunks, then 500, then halved down to a single block. The size that works is remembered per query shape.
 */

export type RpcErrorCode = 'RATE_LIMITED' | 'UPSTREAM_TIMEOUT' | 'UPSTREAM_ERROR' | 'RANGE_TOO_LARGE';

export class RpcError extends Error {
  readonly retryable: boolean;
  constructor(
    readonly code: RpcErrorCode,
    message: string,
    o: { retryable?: boolean; retryAfterMs?: number; status?: number; provider?: string } = {},
  ) {
    super(message);
    this.name = 'RpcError';
    this.retryable = o.retryable ?? code !== 'RANGE_TOO_LARGE';
    this.retryAfterMs = o.retryAfterMs;
    this.status = o.status;
    this.provider = o.provider;
  }
  readonly retryAfterMs?: number;
  readonly status?: number;
  readonly provider?: string;
}

/** A JSON-RPC error answered by the node (revert, bad params…). Not retried; shaped like EIP-1193 so viem decodes it. */
export class RpcNodeError extends Error {
  constructor(readonly code: number, message: string, readonly data?: unknown) {
    super(message);
    this.name = 'RpcNodeError';
  }
}

export type FetchResult = { status: number; headers: { get(name: string): string | null }; body: unknown };
export type Fetcher = (url: string, payload: unknown, timeoutMs: number) => Promise<FetchResult>;

export const defaultFetcher: Fetcher = async (url, payload, timeoutMs) => {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await r.text();
  let body: unknown = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = { error: { code: -32700, message: text.slice(0, 200) } }; }
  return { status: r.status, headers: r.headers, body };
};

/** Caller identity for per-caller limits (set by the tool runner with `rpcContext.run`). */
export const rpcContext = new AsyncLocalStorage<{ caller: string }>();

export interface RpcMetrics {
  requests: number;
  cacheHits: number;
  cacheMisses: number;
  deduped: number;
  retries: number;
  rateLimited: Record<string, number>; // provider host → 429 count
  errors: Record<string, number>; // code → count
}

export interface RpcLayerOptions {
  urls: string[];
  fetcher?: Fetcher;
  globalLimit?: number;
  perCallerLimit?: number;
  maxAttempts?: number;
  cooldownMs?: number;
  timeoutMs?: number;
  cacheSize?: number;
  logChunk?: bigint;
  minLogChunk?: bigint;
  maxLogChunk?: bigint;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  random?: () => number;
  /**
   * Micro-batching: point reads that arrive within `batchWaitMs` for the same provider go out as one JSON-RPC
   * array (up to `batchMax`). A scan's 40 eth_getCode checks become one round trip instead of 40 requests that
   * also trip the provider's per-request rate limit. Off by default (tests inject single-payload fetchers).
   */
  batch?: boolean;
  batchWaitMs?: number;
  batchMax?: number;
  /**
   * eth_getLogs in flight per provider. Public Elysium RPCs answer 429 to a burst of parallel getLogs, which cools the
   * provider down and pushes the work to one that caps the range (400k blocks became 12 requests). A few at a time
   * keep each window a single request.
   */
  logsPerProvider?: number;
  /** split eth_getLogs windows fetched at once for one query (default 8) */
  logWindows?: number;
}

/** Point reads that are safe to send inside a JSON-RPC batch. */
const BATCHABLE = new Set(['eth_getCode', 'eth_call', 'eth_getBalance', 'eth_getStorageAt', 'eth_getBlockByNumber', 'eth_getBlockByHash', 'eth_getTransactionByHash', 'eth_getTransactionReceipt', 'eth_getTransactionCount', 'eth_blockNumber', 'eth_chainId']);

const NON_IDEMPOTENT = new Set(['eth_sendRawTransaction', 'eth_sendTransaction', 'eth_sign', 'personal_sign', 'eth_signTypedData_v4']);
const RANGE_RE = /limit exceeded|exceed(ed|s)? maximum block range|block range|too many (results|logs|blocks)|query returned more than|response size|ranges over \d+ blocks|range is too large|max range|limit of \d+/i;
const RATE_RE = /rate.?limit|too many requests|exceeded.*capacity|request limit/i;
/** The provider cannot serve this kind of request (plan or node limits): try another provider, do not blame the request. */
const UNSUPPORTED_RE = /specify an address|not supported|unsupported|archive requests require|personal token|method not (found|available)|does not exist\/is not available|require[sd]? (an? )?(api key|paid|dedicated)|free (plan|tier)|on free p/i;

/** Host only: never log a path or query, provider keys often live there. */
export const hostOf = (url: string): string => { try { return new URL(url).host; } catch { return 'invalid-url'; } };

class Semaphore {
  private active = 0;
  private queue: (() => void)[] = [];
  constructor(private readonly max: number) {}
  async acquire(): Promise<() => void> {
    if (this.active >= this.max) await new Promise<void>((r) => this.queue.push(r));
    this.active++;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.active--;
      this.queue.shift()?.();
    };
  }
}

class Lru<V> {
  private map = new Map<string, { v: V; exp: number }>();
  constructor(private readonly max: number, private readonly now: () => number) {}
  get(k: string): V | undefined {
    const e = this.map.get(k);
    if (!e) return undefined;
    if (e.exp <= this.now()) { this.map.delete(k); return undefined; }
    this.map.delete(k); this.map.set(k, e); // refresh recency
    return e.v;
  }
  set(k: string, v: V, ttlMs: number) {
    if (this.map.has(k)) this.map.delete(k);
    this.map.set(k, { v, exp: this.now() + ttlMs });
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value as string);
  }
  get size() { return this.map.size; }
}

/** What a provider may refuse to serve: getLogs without an address is the common one on public nodes. */
function capability(method: string, params: unknown[]): string {
  if (method === 'eth_getLogs') return (params[0] as { address?: unknown } | undefined)?.address ? 'eth_getLogs' : 'eth_getLogs:no-address';
  return method;
}

const isNumTag = (t: unknown) => typeof t === 'string' && /^0x[0-9a-f]+$/i.test(t);

/** Cache lifetime in ms, or 0 = do not cache. Data pinned to a block number never changes. */
export function ttlFor(method: string, params: unknown[], result: unknown): number {
  const HOUR = 3_600_000, TEN_MIN = 600_000;
  switch (method) {
    case 'eth_chainId': case 'net_version': return HOUR;
    case 'eth_blockNumber': return 1_000;
    case 'eth_getCode': case 'eth_getStorageAt': case 'eth_getBalance': case 'eth_call': case 'eth_getTransactionCount': {
      const tag = method === 'eth_call' ? params[1] : params[params.length - 1];
      return isNumTag(tag) ? TEN_MIN : 3_000;
    }
    case 'eth_getTransactionByHash': case 'eth_getTransactionReceipt': return result ? TEN_MIN : 0;
    case 'eth_getBlockByNumber': return isNumTag(params[0]) && result ? TEN_MIN : 0;
    case 'eth_getBlockByHash': return result ? TEN_MIN : 0;
    case 'eth_getLogs': {
      const f = (params[0] ?? {}) as { fromBlock?: unknown; toBlock?: unknown; blockHash?: unknown };
      return (isNumTag(f.fromBlock) && isNumTag(f.toBlock)) || f.blockHash ? TEN_MIN : 0;
    }
    case 'eth_estimateGas': return 3_000;
    default: return 0;
  }
}

interface Provider { url: string; host: string; score: number; cooldownUntil: number; cannot: Set<string>; logs: Semaphore }

export class RpcLayer {
  readonly metrics: RpcMetrics = { requests: 0, cacheHits: 0, cacheMisses: 0, deduped: 0, retries: 0, rateLimited: {}, errors: {} };
  private readonly providers: Provider[];
  private readonly fetcher: Fetcher;
  private readonly global: Semaphore;
  private readonly perCaller = new Map<string, Semaphore>();
  private readonly inflight = new Map<string, Promise<unknown>>();
  /** per provider url: payloads waiting to go out together */
  private readonly pending = new Map<string, { payload: { id: number }; resolve: (r: FetchResult) => void; reject: (e: unknown) => void }[]>();
  private readonly cache: Lru<unknown>;
  /** learned eth_getLogs chunk size per query shape, so a narrowed range is not re-discovered on every request */
  private readonly logSize = new Map<string, bigint>();
  /** smallest span that overflowed per query shape: growth stays below it */
  private readonly logCeiling = new Map<string, bigint>();
  private readonly o: Required<Omit<RpcLayerOptions, 'urls' | 'fetcher'>>;
  private id = 0;

  constructor(opts: RpcLayerOptions) {
    const urls = opts.urls.map((u) => u.trim()).filter(Boolean);
    if (!urls.length) throw new Error('RpcLayer needs at least one RPC url');
    this.providers = urls.map((url) => ({ url, host: hostOf(url), score: 1, cooldownUntil: 0, cannot: new Set<string>(), logs: new Semaphore(opts.logsPerProvider ?? 16) }));
    this.fetcher = opts.fetcher ?? defaultFetcher;
    this.o = {
      globalLimit: opts.globalLimit ?? 5,
      perCallerLimit: opts.perCallerLimit ?? 2,
      maxAttempts: opts.maxAttempts ?? 3,
      cooldownMs: opts.cooldownMs ?? 30_000,
      timeoutMs: opts.timeoutMs ?? 10_000,
      cacheSize: opts.cacheSize ?? 5_000,
      logChunk: opts.logChunk ?? 5_000n,
      minLogChunk: opts.minLogChunk ?? 500n,
      maxLogChunk: opts.maxLogChunk ?? 50_000n,
      sleep: opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
      now: opts.now ?? Date.now,
      random: opts.random ?? Math.random,
      batch: opts.batch ?? false,
      batchWaitMs: opts.batchWaitMs ?? 4,
      batchMax: opts.batchMax ?? 40,
      logsPerProvider: opts.logsPerProvider ?? 16,
      logWindows: opts.logWindows ?? 8,
    };
    this.global = new Semaphore(this.o.globalLimit);
    this.cache = new Lru(this.o.cacheSize, this.o.now);
  }

  get hosts(): string[] { return this.providers.map((p) => p.host); }
  get cacheSize(): number { return this.cache.size; }

  /** EIP-1193 entry point (viem `custom` transport). */
  async request({ method, params = [] }: { method: string; params?: unknown[] | readonly unknown[] }): Promise<unknown> {
    const p = [...(params ?? [])];
    if (method === 'eth_getLogs') return this.getLogs(p);
    return this.cached(method, p);
  }

  /* ── single-flight + cache ── */
  private async cached(method: string, params: unknown[]): Promise<unknown> {
    this.metrics.requests++;
    const key = createHash('sha256').update(method).update(JSON.stringify(params)).digest('hex');
    const hit = this.cache.get(key);
    if (hit !== undefined) { this.metrics.cacheHits++; return hit; }
    const running = this.inflight.get(key);
    if (running) { this.metrics.deduped++; return running; }
    this.metrics.cacheMisses++;
    const p = this.limited(method, params).then((res) => {
      const ttl = ttlFor(method, params, res);
      if (ttl > 0) this.cache.set(key, res, ttl);
      return res;
    }).finally(() => this.inflight.delete(key));
    this.inflight.set(key, p);
    return p;
  }

  /* ── limiter ── */
  private async limited(method: string, params: unknown[]): Promise<unknown> {
    // batched point reads share one HTTP request per flush (at most batchMax entries), so they do not hold a slot each
    if (this.o.batch && BATCHABLE.has(method)) return this.send(method, params);
    const caller = rpcContext.getStore()?.caller;
    let sem: Semaphore | undefined;
    if (caller) {
      sem = this.perCaller.get(caller);
      if (!sem) { sem = new Semaphore(this.o.perCallerLimit); this.perCaller.set(caller, sem); }
    }
    const releaseCaller = sem ? await sem.acquire() : null;
    const releaseGlobal = await this.global.acquire();
    try { return await this.send(method, params); } finally { releaseGlobal(); releaseCaller?.(); }
  }

  /* ── failover + retry ── */
  private pick(exclude: Set<Provider>, cap: string, allowCooling = false): Provider | null {
    const now = this.o.now();
    const able = this.providers.filter((p) => !exclude.has(p) && !p.cannot.has(cap));
    const ready = able.filter((p) => p.cooldownUntil <= now).sort((a, b) => b.score - a.score);
    if (ready[0] || !allowCooling) return ready[0] ?? null;
    // all cooling down: after backing off, try the one whose cooldown ends first rather than failing outright
    return able.sort((a, b) => a.cooldownUntil - b.cooldownUntil)[0] ?? null;
  }

  private backoff(attempt: number, retryAfterMs?: number): number {
    const cap = Math.min(2 ** attempt * 250, 4_000);
    const jitter = Math.floor(this.o.random() * cap);
    return Math.max(jitter, retryAfterMs ?? 0);
  }

  private fail(err: RpcError): never {
    this.metrics.errors[err.code] = (this.metrics.errors[err.code] ?? 0) + 1;
    throw err;
  }

  private async send(method: string, params: unknown[]): Promise<unknown> {
    const attempts = NON_IDEMPOTENT.has(method) ? 1 : this.o.maxAttempts;
    let last: RpcError | null = null;
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (attempt > 0) {
        this.metrics.retries++;
        await this.o.sleep(this.backoff(attempt, last?.retryAfterMs));
      }
      // one pass over the providers that are not cooling down; a 429 on one moves on to the next
      const tried = new Set<Provider>();
      const cap = capability(method, params);
      for (let p = this.pick(tried, cap, attempt > 0); p; p = this.pick(tried, cap)) {
        tried.add(p);
        const outcome = await this.once(p, method, params);
        if (outcome.ok) return outcome.result;
        last = outcome.err;
        if (!outcome.err.retryable) this.fail(outcome.err);
      }
    }
    this.fail(last ?? new RpcError('UPSTREAM_ERROR', 'RPC request failed'));
  }

  private async once(p: Provider, method: string, params: unknown[]): Promise<{ ok: true; result: unknown } | { ok: false; err: RpcError }> {
    const payload = { jsonrpc: '2.0', id: ++this.id, method, params };
    let res: FetchResult;
    try {
      if (this.o.batch && BATCHABLE.has(method)) res = await this.batched(p.url, payload);
      else if (method === 'eth_getLogs') { const done = await p.logs.acquire(); try { res = await this.fetcher(p.url, payload, this.o.timeoutMs); } finally { done(); } }
      else res = await this.fetcher(p.url, payload, this.o.timeoutMs);
    } catch (e) {
      p.score = Math.max(0, p.score - 0.2);
      const name = (e as { name?: string })?.name;
      const timeout = name === 'TimeoutError' || name === 'AbortError';
      return { ok: false, err: new RpcError(timeout ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_ERROR', timeout ? `RPC ${p.host} timed out` : `RPC ${p.host} unreachable`, { provider: p.host }) };
    }
    const body = res.body as { result?: unknown; error?: { code?: number; message?: string; data?: unknown } } | null;
    const rpcMsg = body?.error?.message ?? '';
    if (res.status === 429 || (body?.error && (body.error.code === -32005 || RATE_RE.test(rpcMsg)) && !RANGE_RE.test(rpcMsg))) {
      const ra = retryAfter(res.headers.get('retry-after'), this.o.now);
      p.cooldownUntil = this.o.now() + Math.max(this.o.cooldownMs, ra ?? 0);
      p.score = Math.max(0, p.score - 0.5);
      this.metrics.rateLimited[p.host] = (this.metrics.rateLimited[p.host] ?? 0) + 1;
      return { ok: false, err: new RpcError('RATE_LIMITED', `RPC ${p.host} is rate limiting`, { retryAfterMs: ra ?? this.o.cooldownMs, status: 429, provider: p.host }) };
    }
    if (res.status >= 500 || (res.status >= 400 && !body?.error)) {
      p.score = Math.max(0, p.score - 0.2);
      return { ok: false, err: new RpcError('UPSTREAM_ERROR', `RPC ${p.host} answered HTTP ${res.status}`, { status: res.status, provider: p.host }) };
    }
    if (body?.error && UNSUPPORTED_RE.test(rpcMsg)) {
      p.cannot.add(capability(method, params));
      return { ok: false, err: new RpcError('UPSTREAM_ERROR', `RPC ${p.host} cannot serve ${capability(method, params)}: ${rpcMsg.slice(0, 120)}`, { provider: p.host }) };
    }
    if (body?.error) {
      if (RANGE_RE.test(rpcMsg)) return { ok: false, err: new RpcError('RANGE_TOO_LARGE', rpcMsg, { retryable: false, provider: p.host }) };
      p.score = Math.min(1, p.score + 0.05); // the node is healthy, it just said no
      throw new RpcNodeError(body.error.code ?? -32603, rpcMsg || 'RPC error', body.error.data);
    }
    p.score = Math.min(1, p.score + 0.05);
    return { ok: true, result: body?.result ?? null };
  }

  /* ── micro-batching ── */
  private batched(url: string, payload: { id: number }): Promise<FetchResult> {
    return new Promise((resolve, reject) => {
      let q = this.pending.get(url);
      if (!q) {
        q = [];
        this.pending.set(url, q);
        setTimeout(() => this.flush(url), this.o.batchWaitMs);
      }
      q.push({ payload, resolve, reject });
      if (q.length >= this.o.batchMax) this.flush(url);
    });
  }

  private flush(url: string): void {
    const q = this.pending.get(url);
    if (!q?.length) return;
    this.pending.delete(url);
    if (q.length === 1) { this.fetcher(url, q[0]!.payload, this.o.timeoutMs).then(q[0]!.resolve, q[0]!.reject); return; }
    this.fetcher(url, q.map((x) => x.payload), this.o.timeoutMs).then((res) => {
      const items = Array.isArray(res.body) ? (res.body as { id?: number }[]) : null;
      const byId = new Map((items ?? []).map((b) => [b?.id, b]));
      for (const x of q) {
        const item = byId.get(x.payload.id);
        // whole batch refused (429, 5xx, error object): every caller sees that answer and retries on its own
        if (!items) x.resolve(res);
        // a node that drops an entry from a batch: retryable upstream error, not a null result
        else if (!item) x.resolve({ status: 502, headers: res.headers, body: null });
        else x.resolve({ status: res.status, headers: res.headers, body: item });
      }
    }, (e) => { for (const x of q) x.reject(e); });
  }

  /* ── adaptive eth_getLogs ── */
  private async getLogs(params: unknown[]): Promise<unknown[]> {
    const filter = (params[0] ?? {}) as Record<string, unknown>;
    const from = filter.fromBlock, to = filter.toBlock;
    if (!isNumTag(from) || !isNumTag(to)) return (await this.cached('eth_getLogs', params)) as unknown[];
    const start = BigInt(from as string), end = BigInt(to as string);
    const shape = JSON.stringify([filter.address ?? null, filter.topics ?? null]);
    // try the range as asked first (sparse queries such as a token's first mint span millions of blocks in one call);
    // only a node limit makes it split: 5 000, then 500, then halving. Split windows are fetched a few at a time
    // (a busy token's 400k-block window is ~80 windows: one by one that was 15-30 s)
    const size = this.logSize.get(shape) ?? end - start + 1n;
    let busy = false, overflowed = false;
    const one = async (b: bigint, e: bigint): Promise<unknown[]> => {
      try {
        const logs = (await this.cached('eth_getLogs', [{ ...filter, fromBlock: hex(b), toBlock: hex(e) }])) as unknown[];
        if (logs.length >= 1_000) busy = true;
        return logs;
      } catch (err) {
        if (!(err instanceof RpcError) || err.code !== 'RANGE_TOO_LARGE') throw err;
        const span = e - b + 1n;
        if (span <= 1n) throw err;
        overflowed = true;
        const prev = this.logCeiling.get(shape);
        if (prev === undefined || span < prev) this.logCeiling.set(shape, span);
        // a node that names its block cap ("exceed maximum block range: 50000") gets exactly that; otherwise drop to
        // 5 000 / 500, and only a range that still overflows at 500 is halved further
        const named = /block range[^0-9]{0,20}(\d{3,9})/i.exec(err.message)?.[1];
        let next = named && BigInt(named) < span ? BigInt(named) : span > this.o.logChunk ? this.o.logChunk : span > this.o.minLogChunk ? this.o.minLogChunk : span / 2n;
        if (next < 1n) next = 1n;
        const learned = this.logSize.get(shape);
        if (learned === undefined || next < learned) this.logSize.set(shape, next);
        return (await this.parallel(windows(b, e, next).map(([x, y]) => () => one(x, y)))).flat();
      }
    };
    const out = (await this.parallel(windows(start, end, size).map(([x, y]) => () => one(x, y)))).flat();
    // grow the learned window again only after a request that fit and stayed small, never past half the smallest span that overflowed
    const learned = this.logSize.get(shape);
    if (learned !== undefined && !busy && !overflowed) {
      const ceiling = this.logCeiling.get(shape);
      const cap = ceiling !== undefined && ceiling / 2n < this.o.maxLogChunk ? (ceiling / 2n > 0n ? ceiling / 2n : 1n) : this.o.maxLogChunk;
      if (learned < cap) this.logSize.set(shape, learned * 2n > cap ? cap : learned * 2n);
    }
    return out;
  }

  /** Run jobs with at most `logWindows` in flight, results in job order. */
  private async parallel<T>(jobs: (() => Promise<T>)[]): Promise<T[]> {
    const out: T[] = new Array(jobs.length);
    let next = 0;
    const worker = async () => { while (next < jobs.length) { const i = next++; out[i] = await jobs[i]!(); } };
    await Promise.all(Array.from({ length: Math.min(this.o.logWindows, jobs.length) }, worker));
    return out;
  }
}

/** [from, to] windows of `size` blocks covering start..end. */
const windows = (start: bigint, end: bigint, size: bigint): [bigint, bigint][] => {
  const w: [bigint, bigint][] = [];
  for (let b = start; b <= end; b += size) w.push([b, b + size - 1n > end ? end : b + size - 1n]);
  return w;
};

const hex = (n: bigint) => `0x${n.toString(16)}`;

export function retryAfter(v: string | null, now: () => number): number | undefined {
  if (!v) return undefined;
  const s = Number(v);
  if (Number.isFinite(s)) return Math.max(0, s * 1000);
  const t = Date.parse(v);
  return Number.isFinite(t) ? Math.max(0, t - now()) : undefined;
}

/** Split a comma list of RPC urls (RPC_URL may hold several providers, in priority order). */
export const splitUrls = (s: string | undefined): string[] => (s ?? '').split(',').map((u) => u.trim()).filter(Boolean);
