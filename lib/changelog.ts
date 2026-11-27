// Release notes. Source: agent/PROGRESS.md and the git history. Newest first.
export type ChangeType = 'New' | 'Update' | 'Breaking';
export type Release = {
  slug: string;
  version: string;
  date: string; // ISO
  title: string;
  summary: string;
  tags: { type: ChangeType; label: string }[];
  sections: { type: ChangeType; title: string; body: string[]; bullets?: string[] }[];
};

export const releases: Release[] = [
  {
    slug: 'build-17',
    version: 'Build 17',
    date: '2026-11-28',
    title: 'Preflight, exit plans and workflows',
    summary: 'One call before buying, a plan for selling, what changed since yesterday, ready-made workflows in your agent, and a Telegram bot on the same tools.',
    tags: [{ type: 'New', label: 'quarn_preflight' }, { type: 'New', label: 'MCP prompts' }, { type: 'New', label: 'Telegram' }],
    sections: [
      {
        type: 'New', title: 'quarn_preflight: GO, CAUTION or NO',
        body: ['Rating, contract risks, observed tax, whether liquidity can be pulled and bundled launch wallets in one call, plus your QUARN.md rules when you pass them. Every reason names the check it came from.'],
        bullets: ['NO: dead or collapsing rating, observed tax of 30% or more, heavy bundle, paused trading, no pool, or a QUARN.md rule', 'CAUTION: mutable tax, mint or blacklist functions, upgradeable proxy, pullable liquidity, or most checks unavailable'],
      },
      {
        type: 'New', title: 'Three more tools',
        body: ['quarn_bundle_check runs the bundler check on its own. quarn_exit_plan estimates impact and tax for a sell and splits it into chunks. quarn_whats_changed diffs a token against its rating from a day ago.'],
      },
      {
        type: 'New', title: 'Workflows as MCP prompts',
        body: ['ape_check, morning_brief, revoke_cleanup and exit_plan show up as slash commands in clients that support MCP prompts (in Claude Code: /mcp__quarn__ape_check). They chain the tools and never sign anything.'],
      },
      {
        type: 'Update', title: 'Alerts and Telegram',
        body: ['Watches now also alert when a token falls from HEALTHY or WATCH to COLLAPSING or DEAD. A Telegram bot answers /check, /scan, /bundle, /exit and /changed with the same tools and quotas.'],
      },
    ],
  },
  {
    slug: 'build-16',
    version: 'Build 16',
    date: '2026-11-27',
    title: 'Quarn moves to Elysium',
    summary: 'Ratings now run on Elysium mainnet (chain 99901), the Kinetiq L2 that settles to HyperEVM and pays gas in HYPE.',
    tags: [{ type: 'Breaking', label: 'Default chain' }, { type: 'New', label: 'Elysium' }, { type: 'New', label: 'HyperEVM' }],
    sections: [
      {
        type: 'Breaking', title: 'Elysium is the default chain',
        body: ['Every tool that takes a chain now defaults to elysium. Market data comes from DexScreener for Elysium and holders from the Elysium RPC.'],
        bullets: ['chain id 99901, gas in HYPE', 'public RPC rpc.elysium.kinetiq.xyz; use a provider endpoint in production', 'explorer at elysium.kinetiq.xyz/explorer', 'QuarnOracle targets chain 99901'],
      },
      {
        type: 'New', title: 'Bridging through HyperEVM',
        body: ['quarn_bridge_check now compares a token on HyperEVM and on Elysium by default and points to the official Elysium bridge.'],
      },
      {
        type: 'Update', title: 'Real Elysium tokens',
        body: ['The examples on this site use real Elysium tokens. Their ratings come from a live scan with the same engine your agent calls.'],
      },
    ],
  },
  {
    slug: 'build-15',
    version: 'Build 15',
    date: '2026-11-27',
    title: 'Hello, Quarn',
    summary: 'A new name, a new mark and a new home at quarn.xyz. Every tool, file and contract now carries the Quarn name.',
    tags: [{ type: 'Breaking', label: 'Tool names' }, { type: 'Breaking', label: 'Domain' }, { type: 'Update', label: 'New mark' }, { type: 'Update', label: 'Ratings' }],
    sections: [
      {
        type: 'Breaking', title: 'New names to update',
        body: ['Reconnect your agent with the commands on the Connect page: the server is now called quarn and lives at quarn.xyz.'],
        bullets: ['MCP tools use the quarn_ prefix, for example quarn_scan_token', 'your rules file is QUARN.md', 'the onchain contract is QuarnOracle, read with ratingOf(token)', 'the SDK is @quarn/sdk and the stdio binary is quarn-mcp', 'environment variables use the QUARN_ prefix'],
      },
      {
        type: 'Update', title: 'Ratings',
        body: ['What a scan returns is now called a rating: a score from 0 to 100, a label, a confidence and the reasons behind it. The scoring engine itself is unchanged, so the same inputs still give the same rating.'],
      },
      {
        type: 'Update', title: 'Existing data carries over',
        body: ['A database migration renames the stored rating column and the tool names in call history, so watches, history and the leaderboard continue where they left off. API keys you already have keep working. 121 of 121 tests pass.'],
      },
    ],
  },
  {
    slug: 'build-14',
    version: 'Build 14',
    date: '2026-11-17',
    title: 'All 36 capabilities live',
    summary: 'The last nine tools, stop-loss alerts and a browser extension. 31 MCP tools, each tested against Robinhood Chain.',
    tags: [{ type: 'New', label: 'Wash check' }, { type: 'New', label: 'LP status' }, { type: 'New', label: 'Deployer history' }, { type: 'New', label: 'Browser extension' }, { type: 'New', label: 'Stop-loss' }],
    sections: [
      {
        type: 'New', title: 'Nine more tools',
        body: ['Every capability on the landing page is now a working MCP tool. The new ones cover trading behaviour, liquidity and the people behind a token.'],
        bullets: ['quarn_wash_check: volume many times liquidity, balanced buys and sells, bot-sized trades', 'quarn_lp_status: who holds the LP, burned or lockable', 'quarn_deployer_history: everything a launcher deployed before', 'quarn_trace_funding, quarn_label_address, quarn_wallet_moves, quarn_wallet_pnl', 'quarn_prepare_swap and quarn_bridge_check'],
      },
      {
        type: 'New', title: 'Stop-loss alerts',
        body: ['quarn_watch_token accepts stopLossBelow. When the rating falls under it, the alert carries a prepared exit link you sign yourself. Stored with migration 0003.'],
      },
      {
        type: 'New', title: 'Browser extension',
        body: ['Shows the score, label, confidence and one-line reason for the Robinhood Chain token you are viewing on DexScreener or Uniswap. It reads only the page URL and never touches your wallet.'],
      },
      {
        type: 'Update', title: 'Tested on mainnet data',
        body: ['Each new tool was run against real Robinhood Chain data: CRCL scored 45/100 on the wash check, its LP came back concentrated, and its deployer was found from the first mint. 121 of 121 tests pass.'],
      },
    ],
  },
  {
    slug: 'build-13',
    version: 'Build 13',
    date: '2026-11-17',
    title: 'Inspect, act and prove',
    summary: 'Ten tools for contracts, wallets and transactions, shareable reports and badges, and alerts in Discord and Telegram.',
    tags: [{ type: 'New', label: 'Contract reader' }, { type: 'New', label: 'Approvals' }, { type: 'New', label: 'QUARN.md' }, { type: 'New', label: 'Reports' }, { type: 'Update', label: 'New mark' }],
    sections: [
      {
        type: 'New', title: 'Ten new tools',
        body: ['Your agent can now look past the token score and into the contract, the wallet and the transaction.'],
        bullets: ['quarn_read_contract: owner, proxy, mint, blacklist, fees, clones', 'quarn_decode_tx on seven EVM chains', 'quarn_wallet_holdings, quarn_wallet_score, quarn_wallet_approvals', 'quarn_prepare_revoke with a kill switch for every live approval', 'quarn_simulate_tx and quarn_lint_solidity', 'quarn_check_policy against your QUARN.md rules', 'quarn_track_record for the public accuracy of past ratings'],
      },
      {
        type: 'New', title: 'Reports, badges and alerts',
        body: ['Every token gets a shareable report at /report/:addr and a live SVG badge at /badge/:addr.svg. Watches can now alert into Discord and Telegram as well as webhooks.'],
      },
      {
        type: 'Update', title: 'A new mark',
        body: ['The brand mark was redrawn. 109 of 109 tests pass.'],
      },
    ],
  },
  {
    slug: 'build-12',
    version: 'Build 12',
    date: '2026-11-16',
    title: 'QuarnOracle on Robinhood Chain',
    summary: 'Mainnet data sources, an onchain oracle any contract can read, and a tool to write ratings to it.',
    tags: [{ type: 'New', label: 'QuarnOracle' }, { type: 'New', label: 'Attest tool' }, { type: 'Update', label: 'Mainnet data' }],
    sections: [
      {
        type: 'Update', title: 'Robinhood Chain mainnet',
        body: ['Market data now comes from DexScreener for chain 4663 and holders are read from the chain itself with getLogs.'],
      },
      {
        type: 'New', title: 'QuarnOracle',
        body: ['A Foundry contract that stores each rating with a keccak256 commitment to its inputs. Contracts can gate on isHealthy(token, minScore, maxAge). It holds no funds and cannot be upgraded.'],
        bullets: ['22 contract tests plus fuzzing, 100% line coverage', 'mainnet deploy script and runbook', 'end to end on a local chain with id 4663: scan, attest, read back, hand over ownership'],
      },
      {
        type: 'New', title: 'Attest from your agent',
        body: ['quarn_attest_token writes the current rating. Scans now return an onchain field that says whether the recorded rating matches the one you just got. 93 of 93 tests pass.'],
      },
    ],
  },
  {
    slug: 'build-11',
    version: 'Build 11',
    date: '2026-11-16',
    title: 'Mainnet readiness',
    summary: 'Fixes from a security audit: SSRF guard, per-owner data, hashed keys, and demo keys refused in production.',
    tags: [{ type: 'Breaking', label: 'Key policy' }, { type: 'Update', label: 'SSRF guard' }, { type: 'Update', label: 'Quotas' }],
    sections: [
      {
        type: 'Breaking', title: 'Stricter API keys',
        body: ['Keys are stored as sha256 hashes. In production, keys shorter than 24 characters or starting with dev, test or demo are refused. Generate new keys with openssl rand -hex 24.'],
      },
      {
        type: 'Update', title: 'Safer by default',
        body: ['Every request to a caller-supplied URL goes through one guard: https only, public IPs only, no redirects, capped bodies.'],
        bullets: ['watches and registry entries belong to the key that created them', 'quota and leaderboard counted per key, or per IP without one', 'X-Forwarded-For ignored unless TRUST_PROXY_HOPS is set', 'the seed script refuses to run in production', 'comparing the same token twice is charged once'],
      },
      {
        type: 'Update', title: 'No fake data on the landing',
        body: ['The landing page shows only real data or clearly marked examples. 82 of 82 tests pass.'],
      },
    ],
  },
  {
    slug: 'build-9',
    version: 'Build 9–10',
    date: '2026-11-16',
    title: 'Docker, compose and smoke tests',
    summary: 'A non-root container with a health check, a full compose stack, and fourteen end-to-end checks.',
    tags: [{ type: 'New', label: 'Docker' }, { type: 'New', label: 'Smoke test' }],
    sections: [
      {
        type: 'New', title: 'Run it anywhere',
        body: ['A multi-stage Dockerfile that runs as a non-root user with a health check, and a compose file with the API, the alert worker, Postgres and Redis.'],
      },
      {
        type: 'New', title: 'Smoke test',
        body: ['scripts/smoke.mjs runs fourteen end-to-end checks, including one real scan. The full stack was verified: migrations applied, the worker polling watches every 60 seconds, and a clean shutdown on SIGTERM. 72 of 72 tests pass.'],
      },
    ],
  },
  {
    slug: 'build-6',
    version: 'Build 6–8',
    date: '2026-11-16',
    title: 'MCP server, alerts and registry',
    summary: 'A stateless MCP server over HTTP and stdio, an alert worker, and a trust-scored registry of other MCP servers.',
    tags: [{ type: 'New', label: 'MCP server' }, { type: 'New', label: 'Alerts' }, { type: 'New', label: 'Registry' }],
    sections: [
      {
        type: 'New', title: 'MCP over HTTP and stdio',
        body: ['POST /mcp and a stdio binary, with every tool validated by Zod, described for language models, and gated by scope, idempotency key and daily quota.'],
      },
      {
        type: 'New', title: 'Alerts instead of polling',
        body: ['A worker checks watched tokens every 60 seconds with jitter and fires on four rules: score drops more than 20 in an hour, PUMP_EXHAUSTED appears, dev share rises more than 10 points, or liquidity falls more than 40%.'],
      },
      {
        type: 'New', title: 'Registry of MCP servers',
        body: ['Register a third-party MCP endpoint and it is probed and given a trust score. Write tools without declared contract targets cap trust at 40.'],
      },
    ],
  },
  {
    slug: 'build-1',
    version: 'Build 1–5',
    date: '2026-11-16',
    title: 'Deterministic scoring engine',
    summary: 'Nine signals, fixed weights and ordered overrides. Same inputs, same rating, every time.',
    tags: [{ type: 'New', label: 'Scoring engine' }, { type: 'New', label: 'HTTP API' }, { type: 'New', label: 'Explain score' }],
    sections: [
      {
        type: 'New', title: 'Nine signals',
        body: ['Liquidity ratio, top 10 share, dev share, volume to market cap, volume trend, unique traders, holder growth, buy/sell ratio and age. Each is clamped piecewise and weighted; missing signals share their weight.'],
      },
      {
        type: 'New', title: 'Labels and overrides',
        body: ['Overrides run in order: honeypot caps at 25, dev share over 50% caps at 35, liquidity under $3,000 caps at 30, no volume after 24 hours is DEAD. Labels go from HEALTHY at 75 and above down to DEAD under 20.'],
      },
      {
        type: 'New', title: 'HTTP API',
        body: ['Every tool has an HTTP route with one response envelope, a 45 second scan cache and per-IP rate limits. quarn_explain_score returns the normalisation points behind every score.'],
      },
    ],
  },
];

export const fmtDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
export const readMinutes = (r: Release) => Math.max(1, Math.round(r.sections.reduce((n, s) => n + s.body.join(' ').split(/\s+/).length + (s.bullets?.join(' ').split(/\s+/).length ?? 0), 0) / 200));
export const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
