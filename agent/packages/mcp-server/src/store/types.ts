import type { DeclaredTool, EarlyBuy, Label, ProbeResult, TokenInputs, Rating } from '@quarn/core';

export interface ScoreRow {
  address: string;
  symbol: string | null;
  ts: string;
  score: number | null;
  label: Label | null;
  confidence: number;
  flags: string[];
  engineVersion: string;
  rating: Rating;
  brief: string;
  liqUsd: number | null;
}

export interface Watch {
  /** sha256(ownerKey + address) */
  id: string;
  address: string;
  /** sha256 of the API key that created it; watches are isolated per owner */
  ownerKey: string;
  agentId: string | null;
  webhookUrl: string | null;
  watchedUntil: string;
  nextPollAt: string;
  idempotencyKey: string;
  argsHash: string;
  /** alert with a prepared exit when the score falls below this */
  stopLossBelow?: number | null;
}

export interface AlertRow {
  dedupeKey: string;
  address: string;
  kind: string;
  ts: string;
  payload: Record<string, unknown>;
  delivered: boolean;
}

export interface Endpoint {
  id: string;
  url: string;
  declaredTools: DeclaredTool[];
  contractTargets: string[];
  registeredAt: string;
  ownerAgentId: string | null;
  /** sha256 of the API key that registered it; only that key may update the entry */
  ownerKey: string | null;
  probe: ProbeResult | null;
  trust: number | null;
  idempotencyKey: string;
  argsHash: string;
}

export interface AgentCall {
  agentId: string;
  /** what the daily quota is charged to: key:<hash> when authenticated, else ip:<addr> */
  quotaKey: string;
  /** true when the call carried a valid API key; only these count for the leaderboard */
  authenticated: boolean;
  tool: string;
  address: string | null;
  ts: string;
  costUnits: number;
  durationMs: number;
  ok: boolean;
}

/** Persistence port. `MemoryStore` for tests/dev, `PgStore` (Drizzle) for production. */
/** Dashboard invite. Only the hash of the code is stored. */
export interface Invite { codeHash: string; label: string; maxUses: number; uses: number; createdAt: string; expiresAt: string | null; revoked: boolean }
/** A dashboard account, identified by the wallet that signed in (lowercase). */
export interface User { address: string; createdAt: string; lastLoginAt: string }
export interface Session { tokenHash: string; address: string; createdAt: string; expiresAt: string }
/** An API key created from the dashboard. keyHash is the same hash the scopes table uses. id is a short public handle. */
export interface UserKey { id: string; keyHash: string; address: string; label: string; prefix: string; scopes: string[]; createdAt: string; revokedAt: string | null }

export interface Store {
  saveScan(r: { inputs: TokenInputs; rating: Rating; brief: string; ts: string }): Promise<void>;
  saveFundingLinks(address: string, buys: EarlyBuy[], ts: string): Promise<void>;
  latestScores(q: { label?: Label; minScore?: number; limit: number }): Promise<ScoreRow[]>;
  history(address: string, sinceIso: string): Promise<ScoreRow[]>;
  /** a stored rating with the exact inputs it was computed from: the latest, or the one evaluated at `atIso` */
  ratingRecord(address: string, atIso?: string): Promise<{ score: ScoreRow; inputs: TokenInputs } | null>;
  /** first score at or after `atIso` */
  scoreAtOrAfter(address: string, atIso: string): Promise<ScoreRow | null>;

  getWatchByKey(ownerKey: string, idempotencyKey: string): Promise<Watch | null>;
  upsertWatch(w: Watch): Promise<void>;
  dueWatches(nowIso: string, limit: number): Promise<Watch[]>;
  /** every active watch on a token (all owners) */
  watchersOf(address: string, nowIso: string): Promise<Watch[]>;
  setNextPoll(address: string, iso: string): Promise<void>;

  /** returns false when the dedupe key already exists */
  insertAlert(a: AlertRow): Promise<boolean>;
  listAlerts(address?: string): Promise<AlertRow[]>;

  getEndpointByKey(ownerKey: string, idempotencyKey: string): Promise<Endpoint | null>;
  getEndpoint(idOrUrl: string): Promise<Endpoint | null>;
  saveEndpoint(e: Endpoint): Promise<void>;
  searchEndpoints(q: { query?: string; minTrust?: number; limit: number }): Promise<Endpoint[]>;

  recordCall(c: AgentCall): Promise<void>;
  unitsUsedSince(quotaKey: string, sinceIso: string): Promise<number>;
  totalCalls(): Promise<number>;
  scanCalls(): Promise<AgentCall[]>;

  scopesFor(apiKey: string): Promise<string[]>;
  grantScopes(apiKey: string, scopes: string[]): Promise<void>;
  /** remove a key's scopes entirely: it stops authenticating */
  dropScopes(apiKey: string): Promise<void>;

  // ── dashboard accounts (invite-only) ──
  createInvite(i: Invite): Promise<void>;
  listInvites(): Promise<Invite[]>;
  revokeInvite(codeHash: string): Promise<boolean>;
  /** atomically spends one use; false when unknown, revoked, expired or used up */
  redeemInvite(codeHash: string, nowIso: string): Promise<boolean>;
  getUser(address: string): Promise<User | null>;
  createUser(u: User): Promise<void>;
  touchUser(address: string, nowIso: string): Promise<void>;
  putNonce(nonce: string, expiresAt: string): Promise<void>;
  /** single use: true only the first time, and only before expiry */
  takeNonce(nonce: string, nowIso: string): Promise<boolean>;
  createSession(s: Session): Promise<void>;
  getSession(tokenHash: string, nowIso: string): Promise<Session | null>;
  deleteSession(tokenHash: string): Promise<void>;
  /** live (not expired) sessions of one wallet */
  countUserSessions(address: string, nowIso: string): Promise<number>;
  /** deletes one of this wallet's sessions by the first hex chars of its token hash; false when none matched */
  deleteUserSession(address: string, hashPrefix: string): Promise<boolean>;
  createUserKey(k: UserKey): Promise<void>;
  listUserKeys(address: string): Promise<UserKey[]>;
  /** marks the key revoked and drops its scopes; false when it is not this user's live key */
  revokeUserKey(address: string, id: string, nowIso: string): Promise<boolean>;

  ping(): Promise<boolean>;
  close(): Promise<void>;
}
