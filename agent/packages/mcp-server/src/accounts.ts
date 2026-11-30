import { createHash, randomBytes } from 'node:crypto';
import { getAddress, isAddress, verifyMessage, type Hex } from 'viem';
import { parseSiweMessage } from 'viem/siwe';
import { keyHash } from './mcp/tools.js';
import type { Store, UserKey } from './store/types.js';

/**
 * Dashboard accounts, invite-only.
 * - Sign-In with Ethereum (EIP-4361): the wallet signs a message, no transaction and no gas.
 * - A wallet becomes an account the first time it signs in with a valid invite code.
 * - Invite codes, nonces, session tokens and API keys are stored only as hashes.
 * - Keys made here get scopes read + watch + registry. Never attest: attestations spend the server's gas.
 */
export const USER_KEY_SCOPES = ['read', 'watch', 'registry'] as const;
export const NONCE_TTL_MS = 10 * 60_000;

/** publicOpenAt: ISO time from which a new wallet signs up without an invite (unset or unparsable = invite-only). */
export interface AccountsConfig { domain: string; sessionTtlHours: number; maxKeysPerUser: number; publicOpenAt?: string }

/**
 * Open sign-up: at most SIGNUPS_PER_IP new accounts per IP per 24 h, so one person cannot mint wallet after wallet
 * for fresh quotas. High enough for a shared mobile network (CGNAT); invite holders and existing wallets never count.
 * In memory: the API is one process, and a restart only forgets a day of counts.
 */
export const SIGNUPS_PER_IP = 10;
const signups = new Map<string, number[]>();
const DAY = 86_400_000;
function signupAllowed(ip: string | undefined, now: number) {
  if (!ip) return true;
  const hits = (signups.get(ip) ?? []).filter((t) => now - t < DAY);
  signups.set(ip, hits);
  if (signups.size > 50_000) for (const [k, v] of signups) if (!v.some((t) => now - t < DAY)) signups.delete(k);
  return hits.length < SIGNUPS_PER_IP;
}
const noteSignup = (ip: string | undefined, now: number) => { if (ip) signups.set(ip, [...(signups.get(ip) ?? []), now]); };

export const isPublicOpen = (cfg: AccountsConfig, now = Date.now()) => {
  const t = cfg.publicOpenAt ? Date.parse(cfg.publicOpenAt) : NaN;
  return Number.isFinite(t) && now >= t;
};
export type Fail = { ok: false; status: number; code: string; message: string };

const sha = (kind: string, v: string) => createHash('sha256').update(`quarn-${kind}:${v}`).digest('hex');
export const inviteHash = (code: string) => sha('invite', code.trim().toUpperCase());
export const sessionHash = (token: string) => sha('session', token);
const fail = (status: number, code: string, message: string): Fail => ({ ok: false, status, code, message });

/** Human-friendly invite code: QRN-XXXX-XXXX (no 0/O/1/I). */
export function newInviteCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const b = randomBytes(8);
  const s = [...b].map((x) => abc[x % abc.length]).join('');
  return `QRN-${s.slice(0, 4)}-${s.slice(4)}`;
}

export async function issueNonce(store: Store, now = Date.now()) {
  const nonce = randomBytes(16).toString('hex');
  await store.putNonce(nonce, new Date(now + NONCE_TTL_MS).toISOString());
  return nonce;
}

/**
 * SIGNIN_WALLETS: comma-separated wallets that may use the dashboard at all. While it is non-empty, every other wallet
 * is refused at sign-in and its existing sessions stop working. Set it to an empty value to let everyone in again.
 */
const DEFAULT_SIGNIN_WALLETS = '0xed2eb19876aa2d5c1ec2fb6147fa83142f7958a2';
export function walletAllowed(address: string, list = process.env.SIGNIN_WALLETS ?? DEFAULT_SIGNIN_WALLETS) {
  const only = list.toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
  return only.length === 0 || only.includes(address.toLowerCase());
}

export async function signIn(store: Store, cfg: AccountsConfig, input: { message?: unknown; signature?: unknown; invite?: unknown }, now = Date.now(), ip?: string):
  Promise<{ ok: true; token: string; address: string; expiresAt: string; created: boolean } | Fail> {
  if (typeof input.message !== 'string' || typeof input.signature !== 'string' || !/^0x[0-9a-fA-F]+$/.test(input.signature)) {
    return fail(400, 'BAD_REQUEST', 'send the signed message and its signature');
  }
  const m = parseSiweMessage(input.message);
  if (!m.address || !isAddress(m.address) || !m.nonce || !m.domain) return fail(400, 'BAD_MESSAGE', 'not a Sign-In with Ethereum message');
  // APP_DOMAIN may list several hosts, comma separated (e.g. app.quarn.xyz,app.localhost:3001)
  const allowed = cfg.domain.split(',').map((d) => d.trim()).filter(Boolean);
  if (!allowed.includes(m.domain)) return fail(401, 'WRONG_DOMAIN', `this message was made for ${m.domain}, not ${allowed.join(' or ')}`);
  if (m.expirationTime && m.expirationTime.getTime() <= now) return fail(401, 'EXPIRED', 'the sign-in message has expired; sign again');
  if (m.issuedAt && m.issuedAt.getTime() > now + 5 * 60_000) return fail(401, 'BAD_MESSAGE', 'the message is dated in the future');

  const valid = await verifyMessage({ address: m.address, message: input.message, signature: input.signature as Hex }).catch(() => false);
  if (!valid) return fail(401, 'SIGNATURE_INVALID', 'the signature does not match the wallet');

  const address = getAddress(m.address).toLowerCase();
  if (!walletAllowed(address)) return fail(403, 'NOT_ALLOWED', 'Quarn is closed for now. This wallet cannot sign in.');
  const nowIso = new Date(now).toISOString();
  const existing = await store.getUser(address);
  const invite = typeof input.invite === 'string' ? input.invite.trim() : '';
  // ask for an invite before spending the nonce, so the same signed message can be retried with a code
  // from publicOpenAt on, sign-up is open: a new wallet needs no invite (and any code it sends is ignored)
  const open = isPublicOpen(cfg, now);
  if (!existing && !invite && !open) return fail(403, 'INVITE_REQUIRED', 'Quarn is invite-only for now. Enter your invite code.');
  const SIGNUP_LIMIT = () => fail(429, 'SIGNUP_LIMIT', 'Too many new accounts from this network today. Try again tomorrow, or sign in with a wallet that already has an account.');
  // checked before the nonce is spent, so the message can be retried later
  if (!existing && !invite && !signupAllowed(ip, now)) return SIGNUP_LIMIT();

  if (!(await store.takeNonce(m.nonce, nowIso))) return fail(401, 'NONCE_INVALID', 'this sign-in request was already used or expired; sign again');
  if (!existing) {
    // a valid invite always works and is not counted; without one (public sign-up) the per-IP cap applies,
    // also when a made-up code is sent to dodge it
    const viaInvite = invite ? await store.redeemInvite(inviteHash(invite), nowIso) : false;
    if (!viaInvite) {
      if (!open) return fail(403, 'INVITE_INVALID', 'that invite code is not valid, used up or expired');
      if (!signupAllowed(ip, now)) return SIGNUP_LIMIT();
      noteSignup(ip, now);
    }
    await store.createUser({ address, createdAt: nowIso, lastLoginAt: nowIso });
  } else {
    await store.touchUser(address, nowIso);
  }
  const token = `qs_${randomBytes(32).toString('base64url')}`;
  const expiresAt = new Date(now + cfg.sessionTtlHours * 3_600_000).toISOString();
  await store.createSession({ tokenHash: sessionHash(token), address, createdAt: nowIso, expiresAt });
  return { ok: true, token, address, expiresAt, created: !existing };
}

/** Live sessions one wallet may hold at once: a stolen session cannot mint an unlimited number of new ones. */
export const MAX_SESSIONS_PER_USER = 10;

/**
 * A NEW session for an already signed-in wallet (phone pairing from a signed-in desktop). The caller's own session is
 * not copied or extended. `ref` (first 20 hex of the token hash) lets the owner revoke it later without the token.
 */
export async function mintSession(store: Store, cfg: AccountsConfig, address: string, now = Date.now()):
  Promise<{ ok: true; token: string; ref: string; expiresAt: string } | Fail> {
  const nowIso = new Date(now).toISOString();
  if ((await store.countUserSessions(address, nowIso)) >= MAX_SESSIONS_PER_USER) return fail(409, 'SESSION_LIMIT', `at most ${MAX_SESSIONS_PER_USER} signed-in devices; revoke one first`);
  const token = `qs_${randomBytes(32).toString('base64url')}`;
  const hash = sessionHash(token);
  const expiresAt = new Date(now + cfg.sessionTtlHours * 3_600_000).toISOString();
  await store.createSession({ tokenHash: hash, address, createdAt: nowIso, expiresAt });
  return { ok: true, token, ref: hash.slice(0, 20), expiresAt };
}

/** The signed-in wallet for a session token, or null. */
export async function sessionUser(store: Store, token: string | undefined, now = Date.now()) {
  if (!token || !token.startsWith('qs_')) return null;
  const s = await store.getSession(sessionHash(token), new Date(now).toISOString());
  return s && walletAllowed(s.address) ? s.address : null;
}

export const publicKey = (k: UserKey) => ({ id: k.id, label: k.label, prefix: k.prefix, scopes: k.scopes, createdAt: k.createdAt, revokedAt: k.revokedAt });

export async function createKey(store: Store, cfg: AccountsConfig, address: string, label: unknown, now = Date.now()):
  Promise<{ ok: true; key: string; meta: ReturnType<typeof publicKey> } | Fail> {
  const name = typeof label === 'string' && label.trim() ? label.trim().slice(0, 60) : 'Untitled key';
  const live = (await store.listUserKeys(address)).filter((k) => !k.revokedAt);
  if (live.length >= cfg.maxKeysPerUser) return fail(409, 'KEY_LIMIT', `you can have ${cfg.maxKeysPerUser} live keys; revoke one first`);
  const key = `qrn_${randomBytes(24).toString('base64url')}`;
  const k: UserKey = { id: randomBytes(6).toString('hex'), keyHash: keyHash(key), address, label: name, prefix: key.slice(0, 8), scopes: [...USER_KEY_SCOPES], createdAt: new Date(now).toISOString(), revokedAt: null };
  await store.grantScopes(k.keyHash, k.scopes);
  await store.createUserKey(k);
  return { ok: true, key, meta: publicKey(k) };
}
