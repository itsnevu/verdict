import type { SourceStatus, Rating } from '../types.js';
import { ENGINE_VERSION } from '../score/engine.js';
import { isTool, type ToolName } from './tools.js';

export interface Meta {
  engineVersion: string;
  fetchedAt: string;
  sources: SourceStatus[];
  confidence: number | null;
  costUnits: number;
  degraded: boolean;
  agentId?: string | null;
  /** per-status signal counts of the input manifest, on scored tools (see data.inputs for the full manifest) */
  inputs?: { ok: number; noData: number; sourceFailed: number; partial: number; stale: number };
}

export interface NextAction {
  tool: ToolName;
  reason: string;
  args: Record<string, unknown>;
}

export interface Envelope<T> {
  data: T;
  brief: string | null;
  _meta: Meta;
  nextActions: NextAction[];
}

export interface ApiError {
  code: string;
  message: string;
  retryable: boolean;
  fix: string;
}

export interface ErrorEnvelope {
  error: ApiError;
  _meta: Meta;
  nextActions: NextAction[];
}

export class QuarnError extends Error {
  constructor(public readonly code: string, message: string, public readonly retryable: boolean, public readonly fix: string, public readonly status = 400) {
    super(message);
  }
  toJSON(): ApiError { return { code: this.code, message: this.message, retryable: this.retryable, fix: this.fix }; }
}

export const errors = {
  invalidAddress: (a: string) => new QuarnError('INVALID_ADDRESS', `"${a}" is not a 0x-prefixed 40-hex address`, false, 'send a 0x + 40 hex address; call quarn_list_runners first to get a valid one', 400),
  notFound: (a: string) => new QuarnError('TOKEN_NOT_FOUND', `no market data for ${a}`, true, 'check the address is on the right chain, or call quarn_list_runners for known tokens', 404),
  insufficient: (a: string) => new QuarnError('INSUFFICIENT_DATA', `no signal could be computed for ${a}`, true, 'retry in 60 seconds; the data sources are incomplete right now', 503),
  scope: (scope: string) => new QuarnError('SCOPE_REQUIRED', `this tool needs the "${scope}" scope`, false, `use a key with the ${scope} scope and send the header Authorization: Bearer <key>`, 403),
  idempotency: () => new QuarnError('IDEMPOTENCY_KEY_REQUIRED', 'write tools need an idempotencyKey', false, 'add a unique idempotencyKey (e.g. a UUID) to the arguments', 400),
  idemConflict: () => new QuarnError('IDEMPOTENCY_CONFLICT', 'this idempotencyKey was used with different arguments', false, 'use a new idempotencyKey for different arguments', 409),
  budget: () => new QuarnError('BUDGET_EXHAUSTED', 'daily cost-unit quota used up', true, 'call quarn_budget to see when it resets; use quarn_agent_brief (0.2 units) to save units', 429),
  rateLimited: (resetS: number) => new QuarnError('RATE_LIMITED', 'too many requests', true, `wait ${resetS} seconds, then retry`, 429),
  validation: (msg: string) => new QuarnError('INVALID_ARGUMENTS', msg, false, 'fix the arguments to match the inputSchema in tools/list', 400),
  unknownTool: (n: string) => new QuarnError('UNKNOWN_TOOL', `no tool named ${n}`, false, 'call tools/list for the available tools', 404),
  notFoundGeneric: (what: string) => new QuarnError('NOT_FOUND', `${what} not found`, false, 'check the id or call quarn_registry_search', 404),
  internal: () => new QuarnError('INTERNAL', 'unexpected failure, nothing was written', true, 'retry once; if it still fails, report it with _meta.fetchedAt', 503),
};

export const ADDR_RE = /^0x[0-9a-f]{40}$/;
export function normAddress(a: unknown): string {
  const s = String(a ?? '').trim().toLowerCase();
  if (!ADDR_RE.test(s)) throw errors.invalidAddress(String(a));
  return s;
}

export function meta(p: Partial<Meta> & { costUnits: number }): Meta {
  const sources = p.sources ?? [];
  return {
    engineVersion: ENGINE_VERSION,
    fetchedAt: p.fetchedAt ?? new Date().toISOString(),
    sources,
    confidence: p.confidence ?? null,
    costUnits: p.costUnits,
    degraded: p.degraded ?? sources.some((s) => !s.complete),
    agentId: p.agentId ?? null,
    ...(p.inputs ? { inputs: p.inputs } : {}),
  };
}

/** Throws if any nextAction references a tool that does not exist. */
export function checkActions(a: NextAction[]): NextAction[] {
  for (const x of a) if (!isTool(x.tool)) throw new Error(`nextActions references unknown tool ${x.tool}`);
  return a;
}

/** Valid follow-ups after a scan, chosen from the rating. */
export function scanNextActions(v: Rating): NextAction[] {
  const out: NextAction[] = [];
  const address = v.address;
  if (v.label === 'HEALTHY' || v.label === 'WATCH') out.push({ tool: 'quarn_watch_token', reason: 'monitor for decay instead of re-scanning', args: { address, ttlHours: 24, idempotencyKey: `watch-${address}` } });
  if (v.flags.length || v.overrides.length) out.push({ tool: 'quarn_explain_score', reason: 'see which signal drove the score', args: { address, signal: v.flags.includes('THIN') ? 'liq_ratio' : undefined } });
  out.push({ tool: 'quarn_token_history', reason: 'check the direction over time', args: { address, hours: 24 } });
  if (v.label === 'DEAD' || v.label === 'COLLAPSING') out.push({ tool: 'quarn_list_runners', reason: 'find healthier alternatives', args: { label: 'HEALTHY', limit: 5 } });
  if (v.confidence < 0.5) out.push({ tool: 'quarn_scan_token', reason: 'retry once sources recover', args: { address } });
  return checkActions(out);
}
