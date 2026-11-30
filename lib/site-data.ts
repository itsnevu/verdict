// All site copy and data. Components read from here (and from tool-catalog.ts) only.
import { toolCatalog, type Tool } from './tool-catalog';

export { toolCatalog, type Tool };

export const brand = {
  name: 'Quarn',
  ticker: '$QRN',
  chain: 'Elysium',
  chainId: 99901,
  version: 'v3.0.0',
  url: 'https://quarn.xyz',
  mcpUrl: 'https://quarn.xyz/mcp',
  tagline: 'An onchain agent that stops at your key.',
  /** null until the contract is deployed; never put a placeholder address here */
  tokenAddress: null as string | null,
  launched: true,
  /** the only places a contract address will ever be announced */
  officialChannels: 'quarn.xyz and the official X account',
  startBlock: 11_400_959,
  /** set to the real public repository (no scheme) once it exists; null hides the link */
  repo: null as string | null,
  /** set to the official X profile URL; null hides the link */
  xUrl: (process.env.NEXT_PUBLIC_X_URL || 'https://x.com/QuarnAgent') as string | null,
  /** where builders reach the team (form, email or X); null hides the "Talk to us" button */
  collabUrl: null as string | null,
};

/**
 * Cross-domain links. Production: NEXT_PUBLIC_SITE_URL=https://quarn.xyz,
 * NEXT_PUBLIC_APP_URL=https://app.quarn.xyz, NEXT_PUBLIC_DOCS_URL=https://docs.quarn.xyz.
 * Unset: the real domains in a production build (so quarn.xyz's "Log in" goes straight to app.quarn.xyz/login, and
 * links from app.* back to the site never land on the dashboard at app.quarn.xyz/), same origin in local dev.
 */
const prod = process.env.NODE_ENV === 'production';
export const urls = {
  site: process.env.NEXT_PUBLIC_SITE_URL ?? (prod ? 'https://quarn.xyz' : ''),
  app: process.env.NEXT_PUBLIC_APP_URL ?? (prod ? 'https://app.quarn.xyz' : ''),
  docs: process.env.NEXT_PUBLIC_DOCS_URL ?? (prod ? 'https://docs.quarn.xyz' : ''),
};
export const siteHref = (p = '/') => `${urls.site}${p}`;
export const appHref = (p = '/login') => `${urls.app}${p}`;
/** p is a docs path such as '' (home), '/connect' or '/tools/judge#quarn_scan_token' */
export const docsHref = (p = '') => (urls.docs ? `${urls.docs}${p || '/'}` : `/docs${p}`);

// old single-page anchors -> the multi-page docs
const DOC_SECTION: Record<string, string> = {
  'quarn-md': '/rules', 'stop-loss': '/alerts#stop-loss', alerts: '/alerts', oracle: '/oracle', reports: '/reports',
  'http-api': '/http-api', extension: '/extension', scoring: '/scoring', tools: '/tools/judge', connect: '/connect',
};
const TOOL_PAGE: Record<string, string> = { Judge: 'judge', Inspect: 'inspect', Act: 'act', Prove: 'prove', Account: 'account' };
/** A docs link from a tool name (quarn_scan_token) or an old section anchor (oracle, quarn-md, …). */
export function docLink(anchor: string) {
  const t = toolCatalog.find((x) => x.name === anchor);
  if (t) return docsHref(`/tools/${TOOL_PAGE[t.group]}#${anchor}`);
  return docsHref(DOC_SECTION[anchor] ?? '');
}

export const short = (h: string, a = 4, b = 4) => `${h.slice(0, a + (h.startsWith('0x') ? 2 : 0))}…${h.slice(-b)}`;

export const cta = {
  primary: { label: 'Connect your agent', href: '/#connect' },
  docs: { label: 'Read the docs', href: docsHref('') },
};

export const nav = [
  { label: 'Product', href: '/#product' },
  { label: 'Connect', href: '/#connect' },
  { label: 'Oracle', href: '/#oracle' },
  { label: 'Changelog', href: '/changelog' },
  { label: 'Docs', href: docsHref('') },
];

/* ───────── Hero ───────── */
export const hero = {
  h1a: 'Onchain powers',
  h1b: 'for your agent.',
  sub: `${brand.name} plugs into Claude Code and Codex over MCP. Your agent reads the chain, checks tokens and wallets, and prepares transactions. Every onchain action gets a rating before you approve it.`,
  trust: 'Nothing is signed for you',
  bigNumber: toolCatalog.length,
  bigLabel: 'MCP tools, built and tested',
};

/* ───────── Console mock (illustrative, aria-hidden) ───────── */
export const consoleMock = {
  // Real Elysium tokens with their real logos. Every score and label is a live scan with the Quarn engine on
  // 27 Nov 2026 (rescan before relying on them). ROBOT is the synthetic demo token (0x…a003), so it gets a
  // generic icon. Never pair a real token with an invented rating.
  tokens: [
    { sym: 'KNTQ', name: 'Kinetiq', score: 55, label: 'Watch', tone: 'watch', logo: '/tokens/kntq.png' },
    { sym: 'eRings', name: 'eRings', score: 95, label: 'Healthy', tone: 'healthy', logo: '/tokens/erings.png' },
    { sym: 'A/ACC', name: 'a/acc', score: 72, label: 'Watch', tone: 'watch', logo: '/tokens/aacc.png' },
    { sym: 'KLEOS', name: 'Kleos', score: 71, label: 'Watch', tone: 'watch', logo: '/tokens/kleos.png' },
    { sym: 'kHYPE', name: 'Kinetiq Staked HYPE', score: 61, label: 'Watch', tone: 'watch', logo: '/tokens/khype.png' },
    { sym: 'AETHER', name: 'Aether', score: 60, label: 'Watch', tone: 'watch', logo: '/tokens/aether.png' },
    { sym: 'PERP', name: 'Perp', score: 59, label: 'Watch', tone: 'watch', logo: '/tokens/perp.png' },
    { sym: 'e/acc', name: 'e/acc', score: 54, label: 'Decaying', tone: 'decaying', logo: '/tokens/eacc.png' },
    { sym: 'HI', name: 'Hi', score: 48, label: 'Decaying', tone: 'decaying', logo: '/tokens/hi.png' },
    { sym: 'OBOL', name: 'Obol', score: 48, label: 'Decaying', tone: 'decaying', logo: '/tokens/obol.png' },
    { sym: 'CRAFT', name: 'Craft', score: 48, label: 'Decaying', tone: 'decaying', logo: '/tokens/craft.png' },
    { sym: 'MAXIMUS', name: 'Maximus', score: 47, label: 'Decaying', tone: 'decaying', logo: '/tokens/maximus.png' },
    { sym: 'QUOTED', name: 'Quoted', score: 46, label: 'Decaying', tone: 'decaying', logo: '/tokens/quoted.png' },
    { sym: 'EACCAT', name: 'eaccat', score: 43, label: 'Decaying', tone: 'decaying', logo: '/tokens/eaccat.png' },
    { sym: 'BLOB', name: 'Blob', score: 40, label: 'Decaying', tone: 'decaying', logo: '/tokens/blob.png' },
    { sym: 'MONTRA', name: 'Montra', score: 37, label: 'Decaying', tone: 'decaying', logo: '/tokens/montra.png' },
    { sym: 'POCKET', name: 'Pocket', score: 30, label: 'Collapsing', tone: 'bad', logo: '/tokens/pocket.png' },
    { sym: 'ROBOT', name: 'demo token', score: 22, label: 'Collapsing', tone: 'bad', logo: null },
  ] as { sym: string; name: string; score: number; label: string; tone: string; logo: string | null }[],
  stats: [
    { k: 'Score', v: '55' },
    { k: 'Confidence', v: '0.70' },
    { k: 'Liquidity', v: '$649K' },
    { k: 'Pair', v: 'WHYPE' },
  ],
  feed: [
    { tool: 'scan_token', res: '55 · WATCH', units: '1', age: '2s' },
    { tool: 'explain_score', res: 'liq_ratio 18%', units: '0.5', age: '4s' },
    { tool: 'wash_check', res: '45 / 100', units: '1', age: '6s' },
    { tool: 'lp_status', res: 'concentrated', units: '1', age: '9s' },
    { tool: 'check_policy', res: '4 / 4 rules ok', units: '0.5', age: '12s' },
    { tool: 'prepare_swap', res: 'link ready', units: '1', age: '14s' },
    { tool: 'simulate_tx', res: 'succeeds · 142k gas', units: '0.5', age: '15s' },
    { tool: 'wallet_approvals', res: '3 unlimited', units: '1', age: '21s' },
  ],
  approvals: [
    { spender: '0x5a1f…e2b0', token: 'WHYPE', amount: '∞', risk: 'unknown', tone: 'bad' },
    { spender: '0x09bd…77c1', token: 'KNTQ', amount: '∞', risk: 'new contract', tone: 'bad' },
    { spender: 'Uniswap router', token: 'WHYPE', amount: '25', risk: 'known', tone: 'healthy' },
    { spender: '0x41fd…e07c', token: 'kHYPE', amount: '∞', risk: 'plain wallet', tone: 'bad' },
  ],
  rules: ['never buy below score 55', 'max $100 per swap', 'only swap through Uniswap', 'no unlimited approvals'],
  signals: [
    { k: 'liq_ratio', v: 0.62 }, { k: 'top10_share', v: 0.79 }, { k: 'dev_share', v: 0.6 },
    { k: 'vol_mc', v: 0.32 }, { k: 'vol_trend', v: 0.55 }, { k: 'holder_growth', v: 0.4 },
  ],
};

/* ───────── Showcase (sticky steps) ───────── */
export type ShowItem = { t: string; href: string; icon: string; isNew?: boolean };
export type ShowStep = { id: string; badge: string; title: string; sub: string; cols: { h: string; items: ShowItem[] }[] };

const d = docLink;

export const showcase: ShowStep[] = [
  {
    id: 'judge', badge: 'Token ratings', title: 'Judge every token.',
    sub: 'A score from 0 to 100, a label and the reason behind it. Built from chain data, never from a language model.',
    cols: [
      { h: 'Score', items: [
        { t: 'Score any token 0–100', href: d('quarn_scan_token'), icon: 'gauge' },
        { t: 'Explain every signal', href: d('quarn_explain_score'), icon: 'list' },
        { t: 'Compare and rank tokens', href: d('quarn_compare_tokens'), icon: 'bars' },
        { t: 'Score a whole wallet', href: d('quarn_wallet_score'), icon: 'wallet' },
      ] },
      { h: 'Detect', items: [
        { t: 'Spot hidden taxes, blacklists, mint', href: d('quarn_read_contract'), icon: 'scan' },
        { t: 'Detect wash trading and fake volume', href: d('quarn_wash_check'), icon: 'activity' },
        { t: 'Check if liquidity can be pulled', href: d('quarn_lp_status'), icon: 'droplet' },
        { t: 'Alert when a token decays', href: d('quarn_watch_token'), icon: 'bell' },
      ] },
    ],
  },
  {
    id: 'inspect', badge: 'Wallets and contracts', title: 'See who is behind it.',
    sub: 'Read contracts, decode transactions, trace where a wallet got its money and spot bundled launches, before your agent trusts it.',
    cols: [
      { h: 'Contracts', items: [
        { t: 'Read a contract: owner, mint, pause, proxy', href: d('quarn_read_contract'), icon: 'file' },
        { t: 'Flag cloned contracts', href: d('quarn_read_contract'), icon: 'copy' },
        { t: 'Decode any tx hash, any EVM chain', href: d('quarn_decode_tx'), icon: 'hash' },
        { t: 'Deployer history by wallet address', href: d('quarn_deployer_history'), icon: 'history' },
      ] },
      { h: 'Wallets', items: [
        { t: 'Check what a wallet holds', href: d('quarn_wallet_holdings'), icon: 'wallet' },
        { t: 'Trace where a wallet got its funds', href: d('quarn_trace_funding'), icon: 'route' },
        { t: 'Label CEX, bridge, mixer, known scam', href: d('quarn_label_address'), icon: 'tag' },
        { t: 'Track whale and dev wallets', href: d('quarn_wallet_moves'), icon: 'eye' },
        { t: 'Wallet PnL: trader or bot', href: d('quarn_wallet_pnl'), icon: 'chart' },
      ] },
      { h: 'Holders', items: [
        { t: 'Bubble map: who holds it and who is linked', href: d('quarn_holder_map'), icon: 'network', isNew: true },
        { t: 'Bundler detection: same-block launch buys and shared funders', href: d('quarn_holder_map'), icon: 'shield', isNew: true },
        { t: 'Supply still held by launch bundlers', href: d('quarn_holder_map'), icon: 'percent', isNew: true },
        { t: 'Observed buy and sell tax from real swaps', href: d('quarn_token_tax'), icon: 'droplet', isNew: true },
      ] },
    ],
  },
  {
    id: 'act', badge: 'Prepared, never signed', title: 'Prepare it. You sign it.',
    sub: 'Revoke approvals, prepare swaps and simulate them first. Every transaction goes to your wallet, checked against your rules.',
    cols: [
      { h: 'Prepare', items: [
        { t: 'Find risky approvals in your wallet', href: d('quarn_wallet_approvals'), icon: 'shield' },
        { t: 'Revoke them in one batch', href: d('quarn_prepare_revoke'), icon: 'undo' },
        { t: 'Prepare swaps you sign yourself', href: d('quarn_prepare_swap'), icon: 'swap' },
        { t: 'Simulate before you sign', href: d('quarn_simulate_tx'), icon: 'play' },
        { t: 'Bridge with a rating on both sides', href: d('quarn_bridge_check'), icon: 'bridge' },
      ] },
      { h: 'Guard', items: [
        { t: 'Enforce your rules in QUARN.md', href: d('quarn-md'), icon: 'rules' },
        { t: 'Stop-loss alert with a prepared exit', href: d('stop-loss'), icon: 'trend' },
        { t: 'Lint Solidity before deploy', href: d('quarn_lint_solidity'), icon: 'code' },
        { t: 'Kill switch: revoke everything', href: d('quarn_prepare_revoke'), icon: 'power' },
      ] },
    ],
  },
  {
    id: 'prove', badge: 'Onchain record', title: 'Ratings anyone can check.',
    sub: `Write ratings to ${brand.chain} with a hash of the inputs behind them. Any contract can ask one question before it acts.`,
    cols: [
      { h: 'Record', items: [
        { t: 'Write ratings onchain', href: d('quarn_attest_token'), icon: 'stamp' },
        { t: 'isHealthy() for other contracts', href: d('oracle'), icon: 'check' },
        { t: 'Public track record of every rating', href: d('quarn_track_record'), icon: 'history' },
      ] },
      { h: 'Share', items: [
        { t: 'Shareable audit report per token', href: d('reports'), icon: 'file' },
        { t: 'Live rating badge for any token', href: d('reports'), icon: 'badge' },
        { t: 'Vet other MCP servers', href: d('quarn_register_mcp'), icon: 'server' },
      ] },
    ],
  },
];

/* ───────── Numbers ───────── */
export const numbers = {
  badge: `${brand.name} in numbers`,
  title: 'Built to be measured, not promised.',
  sub: 'Deterministic scores from chain data. Same inputs, same rating.',
  // every value is a fact from the codebase: tool registry, scoring engine, test suite, contract
  metrics: [
    { value: toolCatalog.length, suffix: '', label: 'MCP tools' },
    { value: 9, suffix: '', label: 'signals per rating' },
    { value: 121, suffix: '', label: 'tests passing' },
    { value: 0, suffix: '', label: 'funds held' },
  ],
};

/* ───────── Live scan (token import pattern) ───────── */
export const tryLive = {
  badge: 'Live scan',
  title: 'Paste a token.',
  title2: 'Get a rating.',
  sub: 'Real onchain data, scored by the same engine your agent calls. Nothing to install.',
  samples: [
    { sym: 'KNTQ', addr: '0xe45a355d9e9cad2ad85f2d03e3ee3102a036acf0', logo: '/tokens/kntq.png' },
    { sym: 'e/acc', addr: '0x8df4f39d592de2aaee15838b265c2392d19a4128', logo: '/tokens/eacc.png' },
    { sym: 'MONTRA', addr: '0x063f7cc5339f92a5fd7baf3d22233044fda1f327', logo: '/tokens/montra.png' },
  ],
  skills: [
    { k: 'quarn_wash_check', l: 'Wash trading', for: 'token' },
    { k: 'quarn_lp_status', l: 'LP pullable?', for: 'token' },
    { k: 'quarn_deployer_history', l: 'Deployer', for: 'token' },
    { k: 'quarn_label_address', l: 'Who is this?', for: 'any' },
    { k: 'quarn_wallet_score', l: 'Wallet score', for: 'wallet' },
    { k: 'quarn_wallet_approvals', l: 'Approvals', for: 'wallet' },
    { k: 'quarn_wallet_holdings', l: 'Holdings', for: 'wallet' },
  ],
  demo: { sym: 'KNTQ', score: 55, label: 'WATCH', conf: 0.7, why: 'deep liquidity · buys outpace sells · 5 signals not visible yet' },
};

export const activity = {
  badge: 'Activity',
  title: 'Every step, on the record.',
  sub: 'New pairs, ratings and alerts as they happen. Live from the API, or an example session while it is offline.',
  // Example feed. Real tokens (KNTQ, kHYPE) only carry the ratings from a live scan on 27 Nov 2026;
  // "new pair" and alert events use the backend's synthetic demo tokens (RUSHR, ZOLVA, NIFTY, ROBOT).
  example: [
    { kind: 'New pair', detail: 'RUSHR / WETH · Uniswap', age: '4s ago', icon: 'plus', tone: 'green', logo: null },
    { kind: 'Rated', detail: 'KNTQ · 55 WATCH', age: '9s ago', icon: 'gauge', tone: 'accent', logo: '/tokens/kntq.png' },
    { kind: 'New pair', detail: 'ZOLVA / WETH · Uniswap', age: '15s ago', icon: 'plus', tone: 'green', logo: null },
    { kind: 'Watch alert', detail: 'ROBOT · liquidity −42% in 1h', age: '22s ago', icon: 'bell', tone: 'orange', logo: null },
    { kind: 'Rated', detail: 'kHYPE · 61 WATCH', age: '31s ago', icon: 'gauge', tone: 'accent', logo: '/tokens/khype.png' },
    { kind: 'Declined', detail: 'ROBOT · 22 COLLAPSING, below your 55', age: '38s ago', icon: 'shield', tone: 'red', logo: null },
    { kind: 'New pair', detail: 'NIFTY / WETH · Uniswap', age: '47s ago', icon: 'plus', tone: 'green', logo: null },
    { kind: 'Swap prepared', detail: '10 HYPE → KNTQ', age: '1m ago', icon: 'swap', tone: 'accent', logo: '/tokens/kntq.png' },
    { kind: 'Signed by you', detail: 'tx 0x8944…44fd', age: '1m ago', icon: 'check', tone: 'green', logo: null },
    { kind: 'Revoke prepared', detail: '3 unlimited approvals → 0', age: '2m ago', icon: 'undo', tone: 'red', logo: null },
    { kind: 'Attested', detail: 'KNTQ · rating written onchain', age: '2m ago', icon: 'stamp', tone: 'violet', logo: '/tokens/kntq.png' },
  ] as { kind: string; detail: string; age: string; icon: string; tone: string; logo: string | null }[],
};

/* ───────── Approval gate (interactive missions) ───────── */
export type StepKind = 'read' | 'search' | 'edit' | 'run' | 'verify';
export type MissionStep = { t: StepKind; label: string; out: string; diff?: string[] };
export type Mission = { id: string; title: string; brief: string; steps: MissionStep[] };

export const gate = {
  badge: 'Approval gate',
  title: 'Every onchain action waits for your key.',
  sub: 'Your agent asks, Quarn judges the token, you decide. Pick a mission and answer the gate with Y, N or A.',
  modes: [
    { id: 'ask', label: 'Ask', hint: 'asks before every change and every signature' },
    { id: 'edits', label: 'Edits', hint: 'prepares changes on its own, asks before signing' },
    { id: 'auto', label: 'Auto', hint: 'runs the whole mission; your wallet still signs' },
  ] as const,
};

export const missions: Mission[] = [
  {
    id: 'check', title: 'Check a token before buying', brief: 'is KNTQ still alive?',
    steps: [
      { t: 'read', label: 'quarn_scan_token KNTQ', out: 'score 55 · WATCH · confidence 0.7' },
      { t: 'search', label: 'liquidity and flow', out: 'liquidity $649K · buys outpace sells' },
      { t: 'edit', label: 'quarn_prepare_swap 10 HYPE → KNTQ', out: 'simulated: −10 HYPE, +KNTQ at market', diff: ['- wallet  10.00 HYPE', '+ wallet  KNTQ (at market)'] },
      { t: 'run', label: 'send to your wallet for signature', out: 'signed by you · tx 0x8944…44fd' },
      { t: 'verify', label: 'quarn_attest_token', out: 'rating recorded onchain' },
    ],
  },
  {
    id: 'revoke', title: 'Clean up risky approvals', brief: 'find and revoke what can drain you',
    steps: [
      { t: 'read', label: 'quarn_wallet_approvals 0x7099…79C8', out: '9 approvals · 3 unlimited' },
      { t: 'search', label: 'judge each spender', out: '2 unknown contracts · 1 deployed yesterday' },
      { t: 'edit', label: 'quarn_prepare_revoke ×3', out: 'one batch transaction', diff: ['- approve  ∞ WHYPE → 0x5a1f…unknown', '- approve  ∞ KNTQ → 0x09bd…new', '+ approve  0 for both'] },
      { t: 'run', label: 'send to your wallet for signature', out: 'risky approvals: 3 → 0' },
      { t: 'verify', label: 'quarn_wallet_approvals', out: 'no unlimited approvals left' },
    ],
  },
  {
    id: 'deploy', title: 'Deploy a contract safely', brief: 'lint, simulate, then ship',
    steps: [
      { t: 'read', label: 'src/Vault.sol', out: '142 lines' },
      { t: 'edit', label: 'quarn_lint_solidity', out: '1 issue: missing reentrancy guard', diff: ['-  function withdraw() external {', '+  function withdraw() external nonReentrant {'] },
      { t: 'run', label: `quarn_simulate_tx → ${brand.chain}`, out: 'simulated deploy ok · 1.2M gas' },
      { t: 'verify', label: 'verify on blockscout', out: 'source verified' },
    ],
  },
];

/* ───────── Access (the pricing pattern, without prices: none are published) ───────── */
export const access = {
  badge: 'Access',
  title: 'Start without a key.',
  sub: 'Read-only tools answer anyone. A key unlocks the rest. Contracts read ratings straight from the chain.',
  plans: [
    {
      name: 'Read-only', price: 'No key', unit: 'quota per IP', featured: false,
      bullets: ['Scan any token', 'Compare and rank up to 5 tokens', 'Explain every signal and weight', 'Score history up to 30 days', 'Try it on this page, nothing to install'],
      cta: { label: 'Try a scan', href: '/#try' },
    },
    {
      name: 'With a key', price: `All ${toolCatalog.length} tools`, unit: 'quota per key', featured: true,
      bullets: ['Watch tokens and get alerts', 'Prepare swaps and revokes you sign', 'Your rules enforced from QUARN.md', 'Re-run any stored rating from its inputs', 'Scoped keys, shown once, stored hashed'],
      cta: { label: 'Connect your agent', href: '/#connect' },
    },
    {
      name: 'In your contract', price: 'isHealthy()', unit: 'one view call', featured: false,
      bullets: ['Read ratings from QuarnOracle', 'Gate on score and maximum age', 'Holds no funds, cannot be upgraded: check the contract', 'Inputs committed with keccak256', 'Address announced only on official channels'],
      cta: { label: 'Read the oracle docs', href: docLink('oracle') },
    },
  ],
  footnote: `read-only without a key · ${toolCatalog.length} tools with one · nothing signed for you`,
};

/* ───────── Connect ───────── */
export const connect = {
  badge: 'Connect',
  title: 'Connect your agent.',
  sub: 'Quarn plugs into Claude Code, Codex, Cursor, OpenClaw, Hermes Agent, Droid and any other MCP client.',
  askTitle: 'Ask your agent to set it up',
  askNote: 'Paste this into your agent. It will ask for your key.',
  askPrompt: [
    'set up the quarn mcp server for this project.',
    '1. read https://quarn.xyz/connect.md and follow the steps for the agent you are running in.',
    '2. ask me for my quarn key when you need it. never guess it, print it back or save it in this repo.',
    '3. when the server is added, tell me if i need to restart you. then list the quarn tools to check it works.',
  ].join('\n'),
  clients: [
    { id: 'Claude Code', cmd: 'claude mcp add --transport http quarn https://quarn.xyz/mcp --header "Authorization: Bearer qrn_your_key"', note: 'Run it in your project folder, then start claude there.' },
    { id: 'Codex', cmd: 'export QUARN_KEY=qrn_your_key\ncodex mcp add quarn --url https://quarn.xyz/mcp --bearer-token-env-var QUARN_KEY', note: 'Put the export line in your shell profile too.' },
    { id: 'Cursor', cmd: '{\n  "mcpServers": {\n    "quarn": {\n      "url": "https://quarn.xyz/mcp",\n      "headers": { "Authorization": "Bearer qrn_your_key" }\n    }\n  }\n}', note: 'Add it to ~/.cursor/mcp.json.' },
    { id: 'Droid', cmd: 'droid mcp add quarn https://quarn.xyz/mcp --type http --header "Authorization: Bearer qrn_your_key"', note: 'Run it in your project folder.' },
    { id: 'Other', cmd: 'url:    https://quarn.xyz/mcp\nheader: Authorization: Bearer qrn_your_key', note: 'Any client that speaks MCP over streamable HTTP.' },
  ],
  steps: [
    { t: 'Get a key', d: 'Make one on your dashboard. It is shown once.' },
    { t: 'Add it to your agent', d: 'Pick your agent and copy the command.' },
    { t: 'Check it works', d: `Start a new session and ask: "list the quarn tools". You should see ${toolCatalog.length}.` },
  ],
  readOnly: 'No key? Read-only tools work without one: scan, compare, explain, history.',
  works: ['Claude Code', 'Codex', 'Cursor', 'OpenClaw', 'Hermes Agent', 'Droid', 'Any MCP client', 'HTTP API', 'SDK'],
};

/* ───────── Oracle ───────── */
export const oracle = {
  badge: `Verify · onchain on ${brand.chain}`,
  address: '0xf3115b5170cd672efe62a84428196dbe8354c525',
  attester: '0xBd81fbA7B5F36263f89c824A6098eDdAa6f0D65A',
  roles: [
    { k: 'Attester', v: '0xBd81fbA7B5F36263f89c824A6098eDdAa6f0D65A', d: 'The Quarn server key. It can only write ratings: isAttester(address) returns true for it.' },
    { k: 'Owner', v: 'read owner() on the contract', d: 'Adds or removes attesters and can pause. It cannot change or delete a rating.' },
  ],
  howToCheck: [
    'GET quarn.xyz/v1/ratings/<token>: the inputs, inputsHash, the onchain copy and whether they match.',
    'keccak256 of the inputs as canonical JSON (sorted keys, no spaces) must equal inputsHash.',
    'ratingOf(token) on the contract must return the same inputsHash, written by an attester.',
    'Re-run the engine version named in the rating on those inputs: same score, same label.',
  ],
  explorer: 'https://elysium.kinetiq.xyz/explorer/address/0xf3115b5170cd672efe62a84428196dbe8354c525',
  title: 'Re-run any rating yourself.',
  sub: `Every rating is stored with the exact inputs it used, each with the time it was fetched and the source that gave it. Fetch them, hash them, re-run the engine and compare. Attested ratings are also written to QuarnOracle on ${brand.chain}, with the keccak256 of those inputs, so a contract can check them with isHealthy().`,
  solidity: `interface IQuarnOracle {
  function isHealthy(address token, uint8 minScore, uint64 maxAge)
    external view returns (bool);
}

// refuse to touch dying tokens
require(
  IQuarnOracle(ORACLE).isHealthy(token, 55, 1 hours),
  "quarn: not healthy"
);`,
  facts: [
    { k: '0', v: 'funds held' },
    { k: 'No', v: 'upgrades' },
    { k: '2', v: 'roles' },
    { k: '~68k', v: 'gas per rating' },
  ],
  verify: [
    { n: 'Scan', d: 'quarn_scan_token returns the score plus an input manifest: per signal ok, no data, source failed, partial or stale, with fetch times.' },
    { n: 'Fetch the inputs', d: 'quarn_verify_rating, or GET /v1/ratings/<token>, returns the exact recorded inputs behind a stored rating.' },
    { n: 'Hash', d: 'keccak256 of the canonical inputs: same data, same hash.' },
    { n: 'Re-run', d: 'The fixed engine scores those inputs again; a failed source is dropped and reweighted, never read as 0.' },
  ],
  /** what the contract will do once deployed: written and tested, not live */
  plannedNote: 'QuarnOracle is live on Elysium mainnet. Check every figure below against the contract yourself.',
  notice: `QuarnOracle: 0xf3115b5170cd672efe62a84428196dbe8354c525 on ${brand.chain} (chain 99901). This is the only official address, also announced on ${brand.officialChannels}. Any other address is not ours.`,
};

/* ───────── Builders (collab CTA) ───────── */
// Requirements mirror what the registry really checks (agent/packages/core/src/registry.ts):
// trust = declaration 40% + probe 40% + age 20%; a write tool without contract targets caps trust at 40.
export const builders = {
  badge: 'For builders',
  title: 'Building tools that put agents onchain?',
  sub: 'If you make skills, MCP servers or SDKs that connect AI agents to a blockchain, list them in the Quarn registry. Agents check a server’s trust score before they connect to it.',
  reqTitle: 'What we list',
  requirements: [
    { t: 'Onchain only. ', d: 'Your tools read from or write to a blockchain: any EVM chain.' },
    { t: 'MCP over HTTPS. ', d: 'A reachable endpoint with a live tool list; Quarn probes it, including TLS.' },
    { t: 'Every tool declared. ', d: 'Mark each tool read-only or write, with a real description.' },
    { t: 'Write tools name their contracts. ', d: 'Without contract targets, trust is capped at 40.' },
  ],
  ctaList: 'List your MCP server',
  ctaTalk: 'Talk to us about building',
  ctaBrowse: 'Browse the registry',
  parts: [
    { k: 'declaration', v: 0.95, w: '40%' },
    { k: 'probe', v: 0.9, w: '40%' },
    { k: 'age', v: 0.6, w: '20%' },
  ],
  tools: [
    { n: 'read_pool', write: false },
    { n: 'quote_swap', write: false },
    { n: 'bridge_out', write: true },
  ],
};

/* ───────── FAQ ───────── */
export const faq = [
  { q: 'Does Quarn hold my funds or sign for me?', a: 'No. Quarn prepares unsigned transactions and simulates them. Your own wallet signs every one. The service and the oracle contract hold no funds.' },
  { q: 'Is the score made by an AI model?', a: 'No. Nine signals from chain data are clamped, weighted and combined by a deterministic engine. The same inputs always give the same rating, and quarn_explain_score shows every weight and normalisation point.' },
  { q: 'What do I need a key for?', a: 'Read-only tools work without one: scan, compare, explain and history. A key unlocks watches, alerts, prepared transactions, the registry and onchain attestation. Keys are scoped, shown once and stored as hashes.' },
  { q: 'Which chains does it cover?', a: `Wallet, contract and transaction tools take a chain: Elysium, HyperEVM, Ethereum, Base, Arbitrum, Optimism, BNB Chain or Polygon. Token ratings currently read ${brand.chain} markets (chain id ${brand.chainId}), and quarn_bridge_check compares a token on both sides of a bridge.` },
  { q: 'Which agents can use it?', a: 'Claude Code, Codex, Cursor, OpenClaw, Hermes Agent, Droid and any client that speaks MCP over streamable HTTP. There is also a plain HTTP API, an SDK and a browser extension for DexScreener and Uniswap.' },
  { q: `Is there a ${brand.ticker} token or contract address?`, a: `${brand.ticker} is not launched and there is no contract. Any address will be published only on ${brand.officialChannels}. Anything else is not us.` },
];

/* ───────── Closing ───────── */
export const closing = {
  left: { badge: 'No custody', title: 'Signed by you.', sub: 'Quarn prepares and simulates. Your wallet signs. Nothing moves without your key, and nothing is held for you.' },
  right: { badge: 'Get started', title: 'Nothing runs without your key.', sub: 'Plug Quarn into your agent in one line. Every onchain action gets a rating first.' },
};

/* ───────── Footer ───────── */
export const footer = {
  cols: [
    { h: 'Product', l: [{ t: 'Overview', href: '/#product' }, { t: 'Live scan', href: '/#try' }, { t: 'Approval gate', href: '/#gate' }, { t: 'Oracle', href: '/#oracle' }, { t: 'For builders', href: '/#builders' }, { t: 'Changelog', href: '/changelog' }] },
    { h: 'Learn', l: [{ t: 'Documentation', href: docsHref('') }, { t: 'All tools', href: docLink('tools') }, { t: 'HTTP API', href: docLink('http-api') }, { t: 'Browser extension', href: docLink('extension') }] },
    { h: 'Legal', l: [{ t: 'Terms of Service', href: '/terms' }, { t: 'Privacy Policy', href: '/privacy' }] },
  ],
  legal: `© 2026 ${brand.name}`,
};

/** Community links. Set them in env; an unset one shows as a dimmed icon. */
export const socials = {
  x: process.env.NEXT_PUBLIC_X_URL || 'https://x.com/QuarnAgent',
};
