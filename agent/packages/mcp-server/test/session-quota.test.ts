import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { sessionHash } from '../src/accounts.js';
import { makeSvc } from './helpers.js';

const budget = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'quarn_budget', arguments: {} } };
const keyOf = (body: string) => (JSON.parse(body) as { result: { structuredContent: { data: { quotaKey: string } } } }).result.structuredContent.data.quotaKey;

describe('per-user quota behind the dashboard', () => {
  it('a verified X-Quarn-Session gets the wallet as its quota identity; two users never share one', async () => {
    const { svc } = makeSvc();
    const exp = new Date(Date.now() + 3_600_000).toISOString(), now = new Date().toISOString();
    await svc.store.createSession({ tokenHash: sessionHash('qs_alice'), address: '0xaaaa000000000000000000000000000000000001', createdAt: now, expiresAt: exp });
    await svc.store.createSession({ tokenHash: sessionHash('qs_bob'), address: '0xbbbb000000000000000000000000000000000002', createdAt: now, expiresAt: exp });
    const app = buildApp(svc);
    const call = (h: Record<string, string>) => app.inject({ method: 'POST', url: '/mcp', headers: { 'content-type': 'application/json', ...h }, payload: budget });
    const a = keyOf((await call({ 'x-quarn-session': 'qs_alice' })).body);
    const b = keyOf((await call({ 'x-quarn-session': 'qs_bob' })).body);
    expect(a).toBe('user:0xaaaa000000000000000000000000000000000001');
    expect(b).toBe('user:0xbbbb000000000000000000000000000000000002');
  });

  it('a made-up or expired session falls back to the IP, so it cannot buy a fresh quota', async () => {
    const { svc } = makeSvc();
    await svc.store.createSession({ tokenHash: sessionHash('qs_old'), address: '0xcccc000000000000000000000000000000000003', createdAt: new Date(0).toISOString(), expiresAt: new Date(1000).toISOString() });
    const app = buildApp(svc);
    const call = (h: Record<string, string>) => app.inject({ method: 'POST', url: '/mcp', headers: { 'content-type': 'application/json', ...h }, payload: budget });
    expect(keyOf((await call({ 'x-quarn-session': 'qs_forged' })).body)).toMatch(/^ip:/);
    expect(keyOf((await call({ 'x-quarn-session': 'qs_old' })).body)).toMatch(/^ip:/);
    expect(keyOf((await call({})).body)).toMatch(/^ip:/);
  });
});
