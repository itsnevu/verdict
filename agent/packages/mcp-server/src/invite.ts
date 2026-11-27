// Invite codes for the dashboard. The plain code is printed once; only its hash is stored.
//   pnpm invite create [--label "friends"] [--uses 1] [--days 14]
//   pnpm invite list
//   pnpm invite revoke QRN-XXXX-XXXX
import { inviteHash, newInviteCode } from './accounts.js';
import { bootstrap } from './runtime.js';

const [cmd = 'help', ...rest] = process.argv.slice(2);
const flag = (name: string) => { const i = rest.indexOf(`--${name}`); return i >= 0 ? rest[i + 1] : undefined; };

const { svc, shutdown } = await bootstrap({ ...process.env, LOG_LEVEL: process.env.LOG_LEVEL ?? 'error' }, { requireRpc: false });
/** CLI output for the operator (not a log line) */
const say = (s: string) => { process.stdout.write(`${s}
`); };
const store = svc.store;
try {
  if (cmd === 'create') {
    const uses = Math.max(1, Number(flag('uses') ?? 1));
    const days = flag('days');
    const code = newInviteCode();
    const now = new Date();
    await store.createInvite({
      codeHash: inviteHash(code), label: flag('label') ?? 'invite', maxUses: uses, uses: 0, createdAt: now.toISOString(),
      expiresAt: days ? new Date(now.getTime() + Number(days) * 86_400_000).toISOString() : null, revoked: false,
    });
    say(`\n  ${code}\n\n  uses: ${uses}${days ? ` · expires in ${days} days` : ''} · shown once, only its hash is stored\n`);
  } else if (cmd === 'list') {
    for (const i of await store.listInvites()) {
      say(`${i.codeHash.slice(0, 10)}  ${i.label.padEnd(16)} ${i.uses}/${i.maxUses}  ${i.revoked ? 'revoked' : i.expiresAt && i.expiresAt < new Date().toISOString() ? 'expired' : 'active'}  ${i.createdAt.slice(0, 10)}`);
    }
  } else if (cmd === 'revoke' && rest[0]) {
    say((await store.revokeInvite(inviteHash(rest[0]))) ? 'revoked' : 'no such invite');
  } else {
    say('usage: invite create [--label x] [--uses n] [--days d] | invite list | invite revoke <code>');
  }
} finally {
  await shutdown();
}
