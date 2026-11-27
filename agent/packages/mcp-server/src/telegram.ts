import type { QuarnService } from './service.js';
import { runTool } from './mcp/tools.js';

/**
 * Telegram front end for the same tools. Long-polls getUpdates (one consumer: runs inside the worker), answers
 * /check, /scan, /bundle, /exit, /changed. Calls go through runTool like any keyless agent, so the per-chat
 * quota and the budget rules apply. Read-only: it never prepares, signs or sends anything for a chat.
 */
const ADDR = /0x[0-9a-fA-F]{40}/;
const HELP = [
  'Quarn on Elysium. Paste a token address, or:',
  '/check 0x… · GO, CAUTION or NO before you buy',
  '/scan 0x… · rating and why',
  '/bundle 0x… · bundled launch wallets',
  '/exit 0x… 500 · selling $500: impact, tax, chunks',
  '/changed 0x… · what moved in the last 24 h',
  'Information, not financial advice. Quarn never asks for keys or seed phrases.',
].join('\n');

type Update = { update_id: number; message?: { chat: { id: number; type: string }; text?: string } };

export function parseCommand(text: string): { tool: string; args: Record<string, unknown> } | { help: true } | null {
  const t = text.trim();
  const [cmdRaw = ''] = t.split(/\s+/);
  const cmd = cmdRaw.replace(/@\w+$/, '').toLowerCase();
  const address = t.match(ADDR)?.[0];
  if (cmd === '/start' || cmd === '/help') return { help: true };
  if (!address) return cmd.startsWith('/') ? { help: true } : null;
  switch (cmd) {
    case '/scan': return { tool: 'quarn_scan_token', args: { address } };
    case '/bundle': return { tool: 'quarn_bundle_check', args: { address } };
    case '/changed': return { tool: 'quarn_whats_changed', args: { address } };
    case '/exit': {
      const usd = Number(t.slice(t.indexOf(address) + 42).match(/\d+(\.\d+)?/)?.[0] ?? 100);
      return { tool: 'quarn_exit_plan', args: { address, amountUsd: usd > 0 ? usd : 100 } };
    }
    default: return { tool: 'quarn_preflight', args: { address } }; // /check or a bare pasted address
  }
}

export function startTelegram(svc: QuarnService, token: string) {
  const api = (method: string, body: unknown) => fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(40_000),
  }).then((r) => r.json() as Promise<{ ok: boolean; result?: unknown }>);
  let offset = 0, stopped = false;

  async function handle(u: Update) {
    const m = u.message;
    if (!m?.text) return;
    const cmd = parseCommand(m.text);
    if (!cmd) return; // group chatter without an address: stay quiet
    if ('help' in cmd) { await api('sendMessage', { chat_id: m.chat.id, text: HELP, disable_web_page_preview: true }); return; }
    await api('sendChatAction', { chat_id: m.chat.id, action: 'typing' }).catch(() => null);
    const out = await runTool(svc, cmd.tool, cmd.args, { agentId: 'telegram', apiKey: null, ip: `tg:${m.chat.id}` });
    const env = out.envelope as { brief?: string; error?: { message: string; fix?: string } };
    const text = out.ok ? `${env.brief ?? 'Done.'}\n\nhttps://quarn.xyz` : `Could not check: ${env.error?.message ?? 'error'}${env.error?.fix ? `\n${env.error.fix}` : ''}`;
    await api('sendMessage', { chat_id: m.chat.id, text: text.slice(0, 4000), disable_web_page_preview: true });
  }

  const loop = async () => {
    while (!stopped) {
      try {
        const r = await api('getUpdates', { offset, timeout: 25, allowed_updates: ['message'] });
        const ups = (r.ok ? (r.result as Update[]) : []) ?? [];
        for (const u of ups) {
          offset = u.update_id + 1;
          handle(u).catch((e) => svc.log.warn('telegram_reply_failed', { err: (e as Error).message }));
        }
        if (!r.ok) await new Promise((res) => setTimeout(res, 5000));
      } catch (e) {
        svc.log.warn('telegram_poll_failed', { err: (e as Error).message });
        await new Promise((res) => setTimeout(res, 5000));
      }
    }
  };
  void api('setMyCommands', { commands: [
    { command: 'check', description: 'GO / CAUTION / NO before you buy' },
    { command: 'scan', description: 'Rating and why' },
    { command: 'bundle', description: 'Bundled launch wallets' },
    { command: 'exit', description: 'How to sell: impact, tax, chunks' },
    { command: 'changed', description: 'What moved in 24 h' },
  ] }).catch(() => null);
  void loop();
  return { stop() { stopped = true; } };
}
