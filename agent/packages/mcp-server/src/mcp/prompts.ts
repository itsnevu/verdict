/**
 * MCP prompts: ready-made workflows that clients show as slash commands (Claude Code: /mcp__quarn__ape_check).
 * Each one only tells the agent which Quarn tools to chain and what to report; nothing here signs or sends.
 */
interface PromptArg { name: string; description: string; required: boolean }
interface PromptDef { name: string; title: string; description: string; arguments: PromptArg[]; text(a: Record<string, string>): string }

const ADDR = /^0x[0-9a-fA-F]{40}$/;

export const PROMPTS: PromptDef[] = [
  {
    name: 'ape_check',
    title: 'Ape check',
    description: 'Everything to check before buying a token: preflight, bundlers, exit plan. Ends with GO, CAUTION or NO.',
    arguments: [{ name: 'token', description: 'token address (0x…)', required: true }, { name: 'usd', description: 'how much you plan to buy, in USD', required: false }],
    text: (a) => `Check token ${a.token} on Elysium before I buy${a.usd ? ` about $${a.usd}` : ''}.
1. Call quarn_preflight with address ${a.token}${a.usd ? ` and amountUsd ${a.usd}` : ''}. If a QUARN.md file exists in this project, pass its contents as rules.
2. If the verdict is not NO, call quarn_exit_plan with address ${a.token}${a.usd ? ` and amountUsd ${a.usd}` : ' and amountUsd 100'} to see whether I could get out again.
3. Answer in at most 6 lines: the verdict (GO, CAUTION or NO) first, then the reasons in plain words, then the exit estimate. Do not prepare a swap unless I ask.`,
  },
  {
    name: 'morning_brief',
    title: 'Morning brief',
    description: 'Wallet check-in: what you hold, what changed overnight, risky approvals, what to do first.',
    arguments: [{ name: 'wallet', description: 'wallet address (0x…)', required: true }],
    text: (a) => `Give me a morning brief for wallet ${a.wallet} on Elysium.
1. Call quarn_wallet_score with wallet ${a.wallet}.
2. For each held token with a rating, call quarn_whats_changed with sinceHours 12 (at most 6 tokens, largest first).
3. Call quarn_wallet_approvals with wallet ${a.wallet}.
4. Reply as a short list: tokens that got worse first (with what changed), then tokens that are fine in one line, then the number of high-risk approvals. End with the one thing I should do first today. Do not prepare any transaction.`,
  },
  {
    name: 'revoke_cleanup',
    title: 'Revoke cleanup',
    description: 'Find risky approvals and prepare revokes for you to sign.',
    arguments: [{ name: 'wallet', description: 'wallet address (0x…)', required: true }],
    text: (a) => `Clean up approvals for wallet ${a.wallet}.
1. Call quarn_wallet_approvals with wallet ${a.wallet} and show me the high-risk ones first (token, spender, why).
2. Ask me which to revoke. Only after I answer, call quarn_prepare_revoke with exactly those pairs (or onlyHighRisk true if I say "all risky").
3. Show the prepared transactions; I sign them in my own wallet.`,
  },
  {
    name: 'exit_plan',
    title: 'Exit plan',
    description: 'How to sell a position without wrecking the price.',
    arguments: [{ name: 'token', description: 'token address (0x…)', required: true }, { name: 'usd', description: 'position size in USD', required: true }, { name: 'max_impact', description: 'max price impact per sell in %, default 3', required: false }],
    text: (a) => `I want to sell about $${a.usd} of ${a.token}.
1. Call quarn_exit_plan with address ${a.token}, amountUsd ${a.usd}${a.max_impact ? `, maxImpactPct ${a.max_impact}` : ''}.
2. Call quarn_whats_changed with address ${a.token} and sinceHours 6 so I know whether to hurry.
3. Tell me in a few lines: impact, tax, what arrives, how many sells to split into, and whether anything got worse recently. Give the link; I sign.`,
  },
];

export function promptList() {
  return PROMPTS.map((p) => ({ name: p.name, title: p.title, description: p.description, arguments: p.arguments }));
}

export function getPrompt(name: string, args: Record<string, unknown>): { ok: true; result: unknown } | { ok: false; message: string } {
  const p = PROMPTS.find((x) => x.name === name);
  if (!p) return { ok: false, message: `unknown prompt ${name}` };
  const a: Record<string, string> = {};
  for (const arg of p.arguments) {
    const v = args[arg.name];
    if (v === undefined || v === null || v === '') { if (arg.required) return { ok: false, message: `missing argument ${arg.name}` }; continue; }
    const s = String(v).trim().slice(0, 64);
    if ((arg.name === 'token' || arg.name === 'wallet') && !ADDR.test(s)) return { ok: false, message: `${arg.name} must be a 0x + 40 hex address` };
    if ((arg.name === 'usd' || arg.name === 'max_impact') && !/^\d+(\.\d+)?$/.test(s)) return { ok: false, message: `${arg.name} must be a number` };
    a[arg.name] = s;
  }
  return { ok: true, result: { description: p.description, messages: [{ role: 'user', content: { type: 'text', text: p.text(a) } }] } };
}
