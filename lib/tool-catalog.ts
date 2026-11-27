// Generated from agent/packages/mcp-server/src/mcp/{tools,skill-tools}.ts. Do not edit by hand.
export type ToolGroup = 'Judge' | 'Inspect' | 'Act' | 'Prove' | 'Account';
export type Tool = { name: string; group: ToolGroup; cost: string; text: string };

export const toolCatalog: Tool[] = [
  {
    name: "quarn_scan_token",
    group: "Judge",
    cost: "1 unit",
    text: "Judge whether a token is still alive before you act on it. Returns a deterministic score 0-100, label (HEALTHY, WATCH, DECAYING, COLLAPSING, DEAD), confidence, flags and the full signal breakdown. Use once right before deciding to enter or hold. Do NOT call it repeatedly to monitor a token; use quarn_watch_token instead. If you only need a sentence to forward to a human, use quarn_agent_brief (0.2 units). Results are cached 45s."
  },
  {
    name: "quarn_agent_brief",
    group: "Judge",
    cost: "0.2 units",
    text: "Get only the one-paragraph rating for a token, ready to pass to a human. Use when you are short on context or cost. Do NOT use when you need the numbers to decide; use quarn_scan_token."
  },
  {
    name: "quarn_explain_score",
    group: "Judge",
    cost: "0.5 units",
    text: "Explain how a token's score was built: per-signal raw value, signal score, weight, contribution, the normalisation points, and every override applied. Pass `signal` to focus on one signal. Use when a score surprises you or before overruling it."
  },
  {
    name: "quarn_compare_tokens",
    group: "Judge",
    cost: "1 unit per address",
    text: "Scan 2-5 tokens and rank them by score in one call. Use when choosing between candidates."
  },
  {
    name: "quarn_list_runners",
    group: "Judge",
    cost: "0.5 units",
    text: "List recently judged tokens ranked by score, optionally filtered by label or minimum score. Use to discover candidates or find healthier alternatives. Only returns tokens that were already scanned; it does not search the whole chain."
  },
  {
    name: "quarn_token_history",
    group: "Judge",
    cost: "0.5 units",
    text: "Return the stored score timeline of one token for the last N hours (1-720), oldest first. Use to see direction (decaying or recovering). Does not fetch fresh data; call quarn_scan_token for the current state."
  },
  {
    name: "quarn_watch_token",
    group: "Judge",
    cost: "1 unit",
    text: "Monitor a token and get alerted (optional webhook) when it decays: score drops >20 in 1h, PUMP_EXHAUSTED appears, dev share rises >10 points, or liquidity falls >40% in 1h. Use instead of polling quarn_scan_token. Requires scope \"watch\" and an idempotencyKey."
  },
  {
    name: "quarn_wash_check",
    group: "Judge",
    cost: "1 unit",
    text: "Detect wash trading and fake volume: volume many times liquidity, perfectly balanced buys and sells, heavy volume with no price movement, bot-sized trades, and wallets bouncing the token back and forth onchain. Use before trusting a token's volume."
  },
  {
    name: "quarn_holder_map",
    group: "Judge",
    cost: "1 unit",
    text: "Bubble map of a token: the largest holders active in the recent window, sized by their real balance and share of supply, linked when they moved the token to each other. Also checks for bundlers: wallets that bought in the same block at launch, or were funded with HYPE by the same wallet, and how much supply they still hold. Use to spot clusters, concentrated supply and bundled launches. Approximate."
  },
  {
    name: "quarn_token_tax",
    group: "Judge",
    cost: "1 unit",
    text: "Observed buy and sell tax of a token, measured from recent swaps onchain (the part taken to the token contract or a fee wallet in the same transaction). Use before buying a token that may tax trades. Reports what was taken, not what the code could charge later; pair with quarn_read_contract."
  },
  {
    name: "quarn_lp_status",
    group: "Judge",
    cost: "1 unit",
    text: "Can the liquidity be pulled? Finds the deepest pool and reports who holds the LP: burned, held by contracts (possible lockers) or by plain wallets (can rug any time). For Uniswap v3/v4 it explains that positions are NFTs and cannot be locked like LP tokens."
  },
  {
    name: "quarn_wallet_score",
    group: "Judge",
    cost: "3 units",
    text: "Judge a whole wallet on Elysium: scans up to 8 held tokens and counts risky approvals, then summarises how much of the wallet is in dying tokens."
  },
  {
    name: "quarn_read_contract",
    group: "Inspect",
    cost: "0.5 units",
    text: "Read a token or contract before trusting it: owner and whether ownership is renounced, pause state, upgradeable proxy, and risky functions found in the bytecode (mint, blacklist, adjustable fees/taxes, trading switches, limits). Also reports other scanned contracts with identical bytecode (clones). Heuristic: a function can exist without being reachable."
  },
  {
    name: "quarn_decode_tx",
    group: "Inspect",
    cost: "0.5 units",
    text: "Explain any transaction hash on a supported EVM chain: status, function called (name looked up by selector), value, gas, and decoded Transfer/Approval events. Use when a user pastes a hash and asks what happened."
  },
  {
    name: "quarn_wallet_holdings",
    group: "Inspect",
    cost: "1 unit",
    text: "List the tokens a wallet received recently and still holds, with balances. Window-limited (recent blocks only), so very old holdings can be missing; the result says how far back it looked."
  },
  {
    name: "quarn_deployer_history",
    group: "Inspect",
    cost: "1 unit plus scans",
    text: "Everything a deployer has launched before. Pass a wallet, or a token (its launcher is found from the first mint). Lists contracts created from that wallet, judges each token, and flags serial ruggers."
  },
  {
    name: "quarn_trace_funding",
    group: "Inspect",
    cost: "1 unit",
    text: "Where did a wallet get its money? Lists the first wallets and contracts that sent it tokens in the recent window, labelled (CEX, mixer, bridge, mint) where known. Mixer funding is a strong rug signal. Native ETH funding needs a tracing node and is not covered."
  },
  {
    name: "quarn_label_address",
    group: "Inspect",
    cost: "0.2 units",
    text: "What is this address? Known labels (CEX hot wallets, mixers, routers, burn) plus onchain traits: token, liquidity pool, Safe multisig with its threshold, or a plain wallet with its activity."
  },
  {
    name: "quarn_wallet_moves",
    group: "Inspect",
    cost: "1 unit",
    text: "Track a whale or dev wallet: its recent token moves, marking sells and buys against the token's pools. Pass token to follow one token. Combine with quarn_watch_token for alerts."
  },
  {
    name: "quarn_wallet_pnl",
    group: "Inspect",
    cost: "2 units",
    text: "Is this wallet a good trader or a bot? Buys and sells against pools in the recent window valued at current prices, holdings in USD, and an activity profile. True historical PnL needs historical prices; the result says so."
  },
  {
    name: "quarn_wallet_approvals",
    group: "Act",
    cost: "1 unit",
    text: "Find live token approvals a wallet has granted (recent window) and rate each spender: unlimited amount, plain wallet instead of contract, unknown router. Use before asking the user to revoke."
  },
  {
    name: "quarn_prepare_revoke",
    group: "Act",
    cost: "1 unit",
    text: "Prepare unsigned approve(spender, 0) transactions, simulated from the wallet. Pass pairs, or all: true to revoke every live approval found (kill switch). Nothing is signed or sent: hand the transactions to the user's wallet."
  },
  {
    name: "quarn_prepare_swap",
    group: "Act",
    cost: "1 unit",
    text: "Prepare a swap the user signs in their own wallet: judges the target token, checks QUARN.md rules if given, and returns a prefilled Uniswap link on the right chain. Refuses to prepare when the rating or the rules say no. Nothing is signed for the user."
  },
  {
    name: "quarn_simulate_tx",
    group: "Act",
    cost: "0.5 units",
    text: "Simulate a transaction without sending it (eth_call + gas estimate): does it succeed, and if not, why. Use before asking the user to sign anything."
  },
  {
    name: "quarn_bridge_check",
    group: "Act",
    cost: "1 unit",
    text: "Before bridging: compares the token on both chains (liquidity, volume, price, whether a market exists at all) so the user does not bridge into a dead or fake pool, and points to the official Elysium bridge."
  },
  {
    name: "quarn_lint_solidity",
    group: "Act",
    cost: "0.2 units",
    text: "Check Solidity source for the mistakes that most often lose funds (tx.origin auth, unchecked calls, missing reentrancy guard, delegatecall, open initialize, uncapped mint, weak randomness…). Use before deploying a contract the agent wrote. Not an audit."
  },
  {
    name: "quarn_check_policy",
    group: "Act",
    cost: "0.5 units",
    text: "Check an intended action against the user's QUARN.md rules (min score, max USD per transaction, no unlimited approvals, allowed venues, minimum token age, blocked addresses). If a token is given its live rating is used. Call before preparing any transaction."
  },
  {
    name: "quarn_attest_token",
    group: "Prove",
    cost: "2 units",
    text: "Write the current rating for a token to the QuarnOracle contract on Elysium, so other agents and smart contracts can read and verify it (score, label, confidence, flags and a keccak256 commitment to the exact inputs). Use after quarn_scan_token when the rating must be provable onchain. Do NOT call it to monitor; it costs gas. If the same inputs are already onchain it returns the existing record without a new transaction. Requires scope \"attest\" and an idempotencyKey."
  },
  {
    name: "quarn_track_record",
    group: "Prove",
    cost: "free",
    text: "Public accuracy of past ratings: for ratings at least N days old, how often a warning stayed bad and a pass stayed healthy. Use to decide how much to trust a label."
  },
  {
    name: "quarn_register_mcp",
    group: "Prove",
    cost: "1 unit",
    text: "Register a third-party MCP endpoint in the rating registry. It is probed (reachable, TLS, live tool list) and given a trust score. Declare every tool with readOnly true/false and the contract addresses write tools touch; write tools without targets cap trust at 40. Requires scope \"registry\" and an idempotencyKey."
  },
  {
    name: "quarn_registry_search",
    group: "Prove",
    cost: "0.2 units",
    text: "Search registered third-party MCP endpoints by URL or tool name, ranked by trust. Use before connecting to an unknown MCP server."
  },
  {
    name: "quarn_registry_check",
    group: "Prove",
    cost: "1 unit",
    text: "Re-probe one registered MCP endpoint (by id or URL) and recompute its trust score with the breakdown. Use right before you call that server."
  },
  {
    name: "quarn_budget",
    group: "Account",
    cost: "free",
    text: "Return your remaining cost units for today (UTC) and when the quota resets. Call before a batch of scans."
  },
  {
    name: "quarn_preflight",
    group: "Judge",
    cost: "3 units",
    text: "One call before buying a token on Elysium: rating, contract risks, observed buy/sell tax, whether liquidity can be pulled, bundled launch wallets and (optionally) your QUARN.md rules, merged into GO, CAUTION or NO with the reasons. NO means do not buy."
  },
  {
    name: "quarn_whats_changed",
    group: "Judge",
    cost: "0.5 units",
    text: "What changed on a token since a time (default 24 h ago): score and label move, flags added or cleared, liquidity change and every signal whose value moved. Use for portfolio check-ins instead of re-reading full scans."
  },
  {
    name: "quarn_bundle_check",
    group: "Inspect",
    cost: "1 unit",
    text: "Was the launch bundled? Wallets that bought in the same block or transaction in the first ~60 s, and wallets first funded by the same address, with how much supply they still hold (clean, light, moderate, heavy)."
  },
  {
    name: "quarn_exit_plan",
    group: "Act",
    cost: "1 unit",
    text: "How to sell without wrecking the price: estimated price impact, what arrives after the observed sell tax, the largest sell under your max impact and how many chunks to split into, with a prefilled Uniswap link you sign. Constant-product estimate; concentrated pools can be worse."
  }
];
