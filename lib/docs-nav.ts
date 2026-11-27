// Docs information architecture: sidebar, search, prev/next and the home cards all read from here.
import { toolCatalog, type ToolGroup } from './tool-catalog';
import { docsHref } from './site-data';

export type DocItem = { slug: string; title: string; icon: string; lead: string };
export type DocGroup = { title: string; items: DocItem[] };

export const TOOL_GROUPS: { id: string; group: ToolGroup; title: string; icon: string; lead: string }[] = [
  { id: 'judge', group: 'Judge', title: 'Judge', icon: 'gauge', lead: 'Score tokens and wallets, explain every signal, and watch for decay.' },
  { id: 'inspect', group: 'Inspect', title: 'Inspect', icon: 'scan', lead: 'Read contracts, decode transactions and trace where money came from.' },
  { id: 'act', group: 'Act', title: 'Act', icon: 'shield', lead: 'Prepare and simulate transactions you sign yourself, checked against your rules.' },
  { id: 'prove', group: 'Prove', title: 'Prove', icon: 'stamp', lead: 'Write ratings onchain, publish the track record and vet other MCP servers.' },
  { id: 'account', group: 'Account', title: 'Account', icon: 'wallet', lead: 'Your daily quota of units.' },
];

export const DOC_GROUPS: DocGroup[] = [
  { title: 'Getting Started', items: [
    { slug: '', title: 'Documentation Home', icon: 'book', lead: 'Your guide to Quarn.' },
    { slug: '/connect', title: 'Connect your agent', icon: 'plug', lead: 'Add Quarn to Claude Code, Codex, Cursor or any MCP client.' },
    { slug: '/keys', title: 'Keys & quotas', icon: 'key', lead: 'What needs a key, what each call costs, and how quotas work.' },
  ] },
  { title: 'Tools', items: TOOL_GROUPS.map((g) => ({ slug: `/tools/${g.id}`, title: g.title, icon: g.icon, lead: g.lead })) },
  { title: 'Guides', items: [
    { slug: '/rules', title: 'QUARN.md rules', icon: 'rules', lead: 'Write the rules every action is checked against.' },
    { slug: '/alerts', title: 'Alerts & stop-loss', icon: 'bell', lead: 'Watch tokens instead of polling them.' },
    { slug: '/reports', title: 'Reports & badges', icon: 'file', lead: 'Share a rating as a page or a live badge.' },
  ] },
  { title: 'Reference', items: [
    { slug: '/oracle', title: 'QuarnOracle', icon: 'check', lead: 'Ratings other contracts can read onchain.' },
    { slug: '/http-api', title: 'HTTP API', icon: 'server', lead: 'Every tool as an HTTP route.' },
    { slug: '/scoring', title: 'How the score works', icon: 'bars', lead: 'Nine signals, fixed weights, ordered overrides.' },
    { slug: '/extension', title: 'Browser extension', icon: 'eye', lead: 'Ratings on DexScreener and Uniswap pages.' },
  ] },
];

export const DOC_FLAT = DOC_GROUPS.flatMap((g) => g.items.map((i) => ({ ...i, group: g.title })));

export function neighbours(slug: string) {
  const i = DOC_FLAT.findIndex((d) => d.slug === slug);
  return { prev: i > 0 ? DOC_FLAT[i - 1] : null, next: i >= 0 && i < DOC_FLAT.length - 1 ? DOC_FLAT[i + 1] : null };
}

/** Link to one tool's entry on its group page. */
export function toolHref(name: string) {
  const t = toolCatalog.find((x) => x.name === name);
  const g = TOOL_GROUPS.find((x) => x.group === t?.group);
  return docsHref(`/tools/${g?.id ?? 'judge'}#${name}`);
}

export const QUARN_MD = `# QUARN.md
- never buy below score 55
- max 100 USDC per swap
- only swap through uniswap
- no unlimited approvals
- never touch tokens younger than 1h
- block 0x000000000000000000000000000000000000dead`;

export const ROUTES: [string, string, string][] = [
  ['GET /v1/scan/:addr', 'scan_token', 'cache 45s, 30/min/IP'],
  ['GET /v1/brief/:addr', 'agent_brief', 'cache 45s, 60/min/IP'],
  ['GET /v1/tokens?label&minScore&limit', 'list_runners', '60/min'],
  ['GET /v1/tokens/:addr/history?hours', 'token_history', '60/min'],
  ['GET /v1/explain/:addr?signal', 'explain_score', '60/min'],
  ['GET /v1/compare?addresses=a,b', 'compare_tokens', '60/min'],
  ['GET /v1/budget', 'budget', '60/min'],
  ['POST /v1/watch', 'watch_token', 'scope watch'],
  ['POST /v1/registry · GET /v1/registry', 'registry', 'scope registry for POST'],
  ['POST /v1/attest', 'attest_token', 'scope attest, costs gas'],
  ['GET /v1/contract/:addr · /v1/tx/:hash', 'inspect', '60/min'],
  ['GET /v1/wallet/:addr/{holdings,approvals,score}', 'inspect', '60/min'],
  ['POST /v1/revoke/prepare · /v1/simulate · /v1/lint · /v1/policy/check', 'act', '60/min'],
  ['GET /v1/track-record · /report/:addr · /badge/:addr.svg', 'prove', '60/min'],
  ['GET /v1/health', '', ''],
];

export const SIGNALS: [string, string][] = [
  ['liq_ratio', '0.18'], ['top10_share', '0.18'], ['dev_share', '0.14'], ['vol_mc', '0.14'], ['vol_trend', '0.12'],
  ['unique_ratio', '0.10'], ['holder_growth_24h', '0.08'], ['buy_sell_ratio', '0.04'], ['age_hours', '0.02'],
];
