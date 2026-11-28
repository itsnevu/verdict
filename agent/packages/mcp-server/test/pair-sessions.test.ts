import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { MAX_SESSIONS_PER_USER, sessionHash } from '../src/accounts.js';
import { makeSvc } from './helpers.js';

const A = '0xaaaa000000000000000000000000000000000001';
const B = '0xbbbb000000000000000000000000000000000002';

async function setup() {
  const { svc } = makeSvc();
  const exp = new Date(Date.now() + 3_600_000).toISOString(), now = new Date().toISOString();
  await svc.store.createSession({ tokenHash: sessionHash('qs_desktopA'), address: A, createdAt: now, expiresAt: exp });
  await svc.store.createSession({ tokenHash: sessionHash('qs_desktopB'), address: B, createdAt: now, expiresAt: exp });
  return { svc, app: buildApp(svc) };
}
const mint = (app: Awaited<ReturnType<typeof setup>>['app'], tok: string) => app.inject({ method: 'POST', url: '/v1/me/sessions', headers: { 'x-quarn-session': tok } });
const me = (app: Awaited<ReturnType<typeof setup>>['app'], tok: string) => app.inject({ url: '/v1/me', headers: { 'x-quarn-session': tok } });

describe('phone pairing sessions', () => {
  it('a signed-in desktop mints a NEW working session for the same wallet; its own keeps working', async () => {
    const { app } = await setup();
    const r = await mint(app, 'qs_desktopA');
    expect(r.statusCode).toBe(200);
    const { token, ref } = r.json().data as { token: string; ref: string };
    expect(token).toMatch(/^qs_/);
    expect(token).not.toBe('qs_desktopA');
    expect(ref).toBe(sessionHash(token).slice(0, 20));
    expect((await me(app, token)).json().data.address).toBe(A);
    expect((await me(app, 'qs_desktopA')).statusCode).toBe(200);
  });

  it('no session, no mint', async () => {
    const { app } = await setup();
    expect((await mint(app, 'qs_forged')).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/v1/me/sessions' })).statusCode).toBe(401);
  });

  it(`stops at ${MAX_SESSIONS_PER_USER} live sessions per wallet`, async () => {
    const { app } = await setup();
    for (let i = 1; i < MAX_SESSIONS_PER_USER; i++) expect((await mint(app, 'qs_desktopA')).statusCode).toBe(200);
    const r = await mint(app, 'qs_desktopA');
    expect(r.statusCode).toBe(409);
    expect(r.json().error.code).toBe('SESSION_LIMIT');
  });

  it('the owner revokes a paired session by ref; the phone is signed out; another wallet cannot revoke it', async () => {
    const { app } = await setup();
    const { token, ref } = (await mint(app, 'qs_desktopA')).json().data as { token: string; ref: string };
    const byOther = await app.inject({ method: 'DELETE', url: `/v1/me/sessions/${ref}`, headers: { 'x-quarn-session': 'qs_desktopB' } });
    expect(byOther.statusCode).toBe(404);
    expect((await me(app, token)).statusCode).toBe(200);
    const byOwner = await app.inject({ method: 'DELETE', url: `/v1/me/sessions/${ref}`, headers: { 'x-quarn-session': 'qs_desktopA' } });
    expect(byOwner.statusCode).toBe(204);
    expect((await me(app, token)).statusCode).toBe(401);
    expect((await app.inject({ method: 'DELETE', url: `/v1/me/sessions/${ref}`, headers: { 'x-quarn-session': 'qs_desktopA' } })).statusCode).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: '/v1/me/sessions/not-hex', headers: { 'x-quarn-session': 'qs_desktopA' } })).statusCode).toBe(400);
  });
});
