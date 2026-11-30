import { describe, expect, it } from 'vitest';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { createSiweMessage } from 'viem/siwe';
import { buildApp } from '../src/http/app.js';
import { inviteHash, newInviteCode } from '../src/accounts.js';
import { handleRpc } from '../src/mcp/protocol.js';
import { T, makeSvc } from './helpers.js';

const DOMAIN = 'app.quarn.xyz';
const accounts = { domain: DOMAIN, sessionTtlHours: 1, maxKeysPerUser: 2 };

async function setup() {
  const { svc } = makeSvc();
  const app = buildApp(svc, { accounts });
  const code = newInviteCode();
  await svc.store.createInvite({ codeHash: inviteHash(code), label: 'test', maxUses: 1, uses: 0, createdAt: new Date().toISOString(), expiresAt: null, revoked: false });
  return { svc, app, code };
}

async function signed(app: ReturnType<typeof buildApp>, opts: { domain?: string; key?: `0x${string}` } = {}) {
  const account = privateKeyToAccount(opts.key ?? generatePrivateKey());
  const { data } = (await app.inject({ method: 'GET', url: '/v1/auth/nonce' })).json() as { data: { nonce: string } };
  const message = createSiweMessage({ address: account.address, chainId: 99901, domain: opts.domain ?? DOMAIN, nonce: data.nonce, uri: `https://${DOMAIN}/login`, version: '1', issuedAt: new Date() });
  return { account, message, signature: await account.signMessage({ message }) };
}

const verify = (app: ReturnType<typeof buildApp>, body: Record<string, unknown>) => app.inject({ method: 'POST', url: '/v1/auth/verify', payload: body });

describe('dashboard accounts', () => {
  it('signs in a new wallet only with an invite, and the invite is single use', async () => {
    const { app, code } = await setup();
    const a = await signed(app);
    const noInvite = await verify(app, { message: a.message, signature: a.signature });
    expect(noInvite.statusCode).toBe(403);
    expect(noInvite.json().error.code).toBe('INVITE_REQUIRED');
    // the same signed message still works once the invite is added (the nonce was not spent)
    const ok = await verify(app, { message: a.message, signature: a.signature, invite: code.toLowerCase() });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().data.created).toBe(true);
    expect(ok.json().data.address).toBe(a.account.address.toLowerCase());

    const b = await signed(app);
    const reused = await verify(app, { message: b.message, signature: b.signature, invite: code });
    expect(reused.json().error.code).toBe('INVITE_INVALID');
  });

  it('opens sign-up to every wallet once publicOpenAt has passed, and not before', async () => {
    const { svc } = makeSvc();
    const past = buildApp(svc, { accounts: { ...accounts, publicOpenAt: new Date(Date.now() - 60_000).toISOString() } });
    const a = await signed(past);
    const r = await verify(past, { message: a.message, signature: a.signature });
    expect(r.statusCode).toBe(200);
    expect(r.json().data.created).toBe(true);

    const future = buildApp(makeSvc().svc, { accounts: { ...accounts, publicOpenAt: new Date(Date.now() + 3_600_000).toISOString() } });
    const b = await signed(future);
    expect((await verify(future, { message: b.message, signature: b.signature })).json().error.code).toBe('INVITE_REQUIRED');
  });

  it('lets an existing account back in without an invite, and never twice with one nonce', async () => {
    const { app, code } = await setup();
    const key = generatePrivateKey();
    const first = await signed(app, { key });
    expect((await verify(app, { ...first, account: undefined, invite: code })).statusCode).toBe(200);
    const again = await signed(app, { key });
    const r = await verify(app, { message: again.message, signature: again.signature });
    expect(r.statusCode).toBe(200);
    expect(r.json().data.created).toBe(false);
    const replay = await verify(app, { message: again.message, signature: again.signature });
    expect(replay.json().error.code).toBe('NONCE_INVALID');
  });

  it('rejects a bad signature and a message for another domain', async () => {
    const { app, code } = await setup();
    const a = await signed(app);
    const other = await signed(app);
    const bad = await verify(app, { message: a.message, signature: other.signature, invite: code });
    expect(bad.json().error.code).toBe('SIGNATURE_INVALID');
    const phish = await signed(app, { domain: 'evil.example' });
    const r = await verify(app, { message: phish.message, signature: phish.signature, invite: code });
    expect(r.json().error.code).toBe('WRONG_DOMAIN');
  });

  it('creates keys that work over MCP with watch scope, never attest, and revokes them', async () => {
    const { svc, app, code } = await setup();
    const a = await signed(app);
    const token = (await verify(app, { message: a.message, signature: a.signature, invite: code })).json().data.token as string;
    const headers = { 'x-quarn-session': token };

    expect((await app.inject({ method: 'GET', url: '/v1/me/keys' })).statusCode).toBe(401);
    const made = await app.inject({ method: 'POST', url: '/v1/me/keys', headers, payload: { label: 'laptop' } });
    expect(made.statusCode).toBe(201);
    const { key, id, scopes, prefix } = made.json().data as { key: string; id: string; scopes: string[]; prefix: string };
    expect(key.startsWith('qrn_')).toBe(true);
    expect(key.startsWith(prefix)).toBe(true);
    expect(scopes).toEqual(['read', 'watch', 'registry']);
    expect(scopes).not.toContain('attest');

    const list = (await app.inject({ method: 'GET', url: '/v1/me/keys', headers })).json().data as { id: string; key?: string }[];
    expect(list).toHaveLength(1);
    expect(list[0]!.key).toBeUndefined(); // the secret is never listed again

    const watch = (apiKey: string, idem: string) => handleRpc(svc, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'quarn_watch_token', arguments: { address: T.rushr, idempotencyKey: idem } } }, { agentId: 'dash', apiKey, ip: '1.1.1.1' });
    const ok = (await watch(key, 'watch-key-0001'))!;
    expect(JSON.stringify(ok.result)).not.toContain('\\"error\\"');
    const attest = (await handleRpc(svc, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'quarn_attest_token', arguments: { address: T.rushr, idempotencyKey: 'attest-key-0001' } } }, { agentId: 'dash', apiKey: key, ip: '1.1.1.1' }))!;
    expect(JSON.stringify(attest.result)).toContain('SCOPE_REQUIRED');

    expect((await app.inject({ method: 'POST', url: '/v1/me/keys', headers, payload: {} })).statusCode).toBe(201);
    expect((await app.inject({ method: 'POST', url: '/v1/me/keys', headers, payload: {} })).json().error.code).toBe('KEY_LIMIT');

    expect((await app.inject({ method: 'DELETE', url: `/v1/me/keys/${id}`, headers })).statusCode).toBe(204);
    expect(await svc.store.scopesFor((await import('../src/mcp/tools.js')).keyHash(key))).toEqual([]);
    const after = (await watch(key, 'watch-key-0002'))!;
    expect(JSON.stringify(after.result)).toContain('SCOPE_REQUIRED');
  });

  it('logs out and refuses another account’s key id', async () => {
    const { svc, app, code } = await setup();
    const a = await signed(app);
    const token = (await verify(app, { message: a.message, signature: a.signature, invite: code })).json().data.token as string;
    const code2 = newInviteCode();
    await svc.store.createInvite({ codeHash: inviteHash(code2), label: 't2', maxUses: 1, uses: 0, createdAt: new Date().toISOString(), expiresAt: null, revoked: false });
    const b = await signed(app);
    const token2 = (await verify(app, { message: b.message, signature: b.signature, invite: code2 })).json().data.token as string;
    const id = (await app.inject({ method: 'POST', url: '/v1/me/keys', headers: { 'x-quarn-session': token2 }, payload: {} })).json().data.id as string;
    expect((await app.inject({ method: 'DELETE', url: `/v1/me/keys/${id}`, headers: { 'x-quarn-session': token } })).statusCode).toBe(404);

    expect((await app.inject({ method: 'POST', url: '/v1/auth/logout', headers: { 'x-quarn-session': token } })).statusCode).toBe(204);
    expect((await app.inject({ method: 'GET', url: '/v1/me', headers: { 'x-quarn-session': token } })).statusCode).toBe(401);
  });
});
