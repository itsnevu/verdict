import type { EarlyBuy, Label } from '@quarn/core';
import type { AgentCall, AlertRow, Endpoint, Invite, ScoreRow, Session, Store, User, UserKey, Watch } from './types.js';

/** In-process store. Same semantics as PgStore; used by tests, stdio mode and local dev. */
export class MemoryStore implements Store {
  scores: ScoreRow[] = [];
  snapshots: { address: string; ts: string; inputs: unknown }[] = [];
  funding: { address: string; wallet: string; fundedBy: string | null; ts: string }[] = [];
  watches = new Map<string, Watch>();
  alerts = new Map<string, AlertRow>();
  endpoints = new Map<string, Endpoint>();
  calls: AgentCall[] = [];
  scopes = new Map<string, string[]>();

  async saveScan(r: Parameters<Store['saveScan']>[0]) {
    this.snapshots.push({ address: r.inputs.address, ts: r.ts, inputs: r.inputs });
    this.scores.push({
      address: r.rating.address, symbol: r.rating.symbol, ts: r.ts, score: r.rating.score, label: r.rating.label,
      confidence: r.rating.confidence, flags: r.rating.flags, engineVersion: r.rating.engineVersion, rating: r.rating, brief: r.brief, liqUsd: r.inputs.market?.liqUsd ?? null,
    });
  }
  async saveFundingLinks(address: string, buys: EarlyBuy[], ts: string) {
    for (const b of buys) this.funding.push({ address, wallet: b.wallet, fundedBy: b.fundingSource, ts });
  }
  async latestScores(q: { label?: Label; minScore?: number; limit: number }) {
    const latest = new Map<string, ScoreRow>();
    for (const s of this.scores) { const p = latest.get(s.address); if (!p || p.ts <= s.ts) latest.set(s.address, s); }
    return [...latest.values()]
      .filter((s) => (!q.label || s.label === q.label) && (q.minScore === undefined || (s.score ?? -1) >= q.minScore))
      .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.address.localeCompare(b.address))
      .slice(0, q.limit);
  }
  async ratingRecord(address: string, atIso?: string) {
    const sec = (x: string) => Math.floor(Date.parse(x) / 1000);
    const snaps = this.snapshots.filter((s) => s.address === address && (!atIso || sec(s.ts) === sec(atIso))).sort((a, b) => b.ts.localeCompare(a.ts));
    const snap = snaps[0];
    const score = snap && this.scores.find((s) => s.address === address && s.ts === snap.ts);
    return snap && score ? { score, inputs: snap.inputs as import('@quarn/core').TokenInputs } : null;
  }
  async history(address: string, sinceIso: string) {
    return this.scores.filter((s) => s.address === address && s.ts >= sinceIso).sort((a, b) => a.ts.localeCompare(b.ts));
  }
  async scoreAtOrAfter(address: string, atIso: string) {
    return this.scores.filter((s) => s.address === address && s.ts >= atIso).sort((a, b) => a.ts.localeCompare(b.ts))[0] ?? null;
  }

  async getWatchByKey(owner: string, k: string) { return [...this.watches.values()].find((w) => w.ownerKey === owner && w.idempotencyKey === k) ?? null; }
  async upsertWatch(w: Watch) { this.watches.set(w.id, w); }
  async watchersOf(address: string, nowIso: string) { return [...this.watches.values()].filter((w) => w.address === address && w.watchedUntil > nowIso); }
  async dueWatches(nowIso: string, limit: number) {
    return [...this.watches.values()].filter((w) => w.nextPollAt <= nowIso && w.watchedUntil > nowIso).sort((a, b) => a.nextPollAt.localeCompare(b.nextPollAt)).slice(0, limit);
  }
  async setNextPoll(address: string, iso: string) { for (const w of this.watches.values()) if (w.address === address) w.nextPollAt = iso; }

  async insertAlert(a: AlertRow) {
    if (this.alerts.has(a.dedupeKey)) return false;
    this.alerts.set(a.dedupeKey, a);
    return true;
  }
  async listAlerts(address?: string) { return [...this.alerts.values()].filter((a) => !address || a.address === address); }

  async getEndpointByKey(owner: string, k: string) { return [...this.endpoints.values()].find((e) => e.ownerKey === owner && e.idempotencyKey === k) ?? null; }
  async getEndpoint(idOrUrl: string) { return this.endpoints.get(idOrUrl) ?? [...this.endpoints.values()].find((e) => e.url === idOrUrl) ?? null; }
  async saveEndpoint(e: Endpoint) { this.endpoints.set(e.id, e); }
  async searchEndpoints(q: { query?: string; minTrust?: number; limit: number }) {
    const needle = q.query?.toLowerCase();
    return [...this.endpoints.values()]
      .filter((e) => !needle || e.url.toLowerCase().includes(needle) || e.declaredTools.some((t) => t.name.toLowerCase().includes(needle) || (t.description ?? '').toLowerCase().includes(needle)))
      .filter((e) => q.minTrust === undefined || (e.trust ?? 0) >= q.minTrust)
      .sort((a, b) => (b.trust ?? 0) - (a.trust ?? 0) || a.url.localeCompare(b.url))
      .slice(0, q.limit);
  }

  async recordCall(c: AgentCall) { this.calls.push(c); }
  async unitsUsedSince(quotaKey: string, sinceIso: string) {
    return this.calls.filter((c) => c.quotaKey === quotaKey && c.ts >= sinceIso && c.ok).reduce((a, c) => a + c.costUnits, 0);
  }
  async totalCalls() { return this.calls.length; }
  async scanCalls() { return this.calls.filter((c) => c.tool === 'quarn_scan_token' && c.ok && c.address && c.authenticated); }

  async scopesFor(k: string) { return this.scopes.get(k) ?? []; }
  async grantScopes(k: string, s: string[]) { this.scopes.set(k, [...new Set([...(this.scopes.get(k) ?? []), ...s])]); }
  async dropScopes(k: string) { this.scopes.delete(k); }

  invites = new Map<string, Invite>();
  users = new Map<string, User>();
  nonces = new Map<string, string>();
  sessions = new Map<string, Session>();
  userKeys = new Map<string, UserKey>();

  async createInvite(i: Invite) { this.invites.set(i.codeHash, { ...i }); }
  async listInvites() { return [...this.invites.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)); }
  async revokeInvite(h: string) { const i = this.invites.get(h); if (!i) return false; i.revoked = true; return true; }
  async redeemInvite(h: string, now: string) {
    const i = this.invites.get(h);
    if (!i || i.revoked || i.uses >= i.maxUses || (i.expiresAt && i.expiresAt <= now)) return false;
    i.uses += 1;
    return true;
  }
  async getUser(a: string) { return this.users.get(a) ?? null; }
  async createUser(u: User) { if (!this.users.has(u.address)) this.users.set(u.address, { ...u }); }
  async touchUser(a: string, now: string) { const u = this.users.get(a); if (u) u.lastLoginAt = now; }
  async putNonce(n: string, exp: string) { this.nonces.set(n, exp); }
  async takeNonce(n: string, now: string) { const exp = this.nonces.get(n); this.nonces.delete(n); return !!exp && exp > now; }
  async createSession(s: Session) { this.sessions.set(s.tokenHash, { ...s }); }
  async getSession(h: string, now: string) { const s = this.sessions.get(h); return s && s.expiresAt > now ? { ...s } : null; }
  async deleteSession(h: string) { this.sessions.delete(h); }
  async countUserSessions(a: string, now: string) { let n = 0; for (const s of this.sessions.values()) if (s.address === a && s.expiresAt > now) n++; return n; }
  async deleteUserSession(a: string, prefix: string) {
    for (const [h, s] of this.sessions) if (s.address === a && h.startsWith(prefix)) { this.sessions.delete(h); return true; }
    return false;
  }
  async createUserKey(k: UserKey) { this.userKeys.set(k.id, { ...k }); }
  async listUserKeys(a: string) { return [...this.userKeys.values()].filter((k) => k.address === a).sort((x, y) => y.createdAt.localeCompare(x.createdAt)); }
  async revokeUserKey(a: string, id: string, now: string) {
    const k = this.userKeys.get(id);
    if (!k || k.address !== a || k.revokedAt) return false;
    k.revokedAt = now;
    this.scopes.delete(k.keyHash);
    return true;
  }

  async ping() { return true; }
  async close() {}
}
