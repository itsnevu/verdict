/** Single source of truth for tool names and their cost. nextActions may only reference these. */
export const TOOLS = {
  quarn_scan_token: { cost: 1, write: false },
  quarn_agent_brief: { cost: 0.2, write: false },
  quarn_list_runners: { cost: 0.5, write: false },
  quarn_token_history: { cost: 0.5, write: false },
  quarn_explain_score: { cost: 0.5, write: false },
  quarn_compare_tokens: { cost: 1, write: false }, // per address
  quarn_budget: { cost: 0, write: false },
  quarn_registry_search: { cost: 0.2, write: false },
  quarn_registry_check: { cost: 1, write: false },
  quarn_watch_token: { cost: 1, write: true, scope: 'watch' },
  quarn_register_mcp: { cost: 1, write: true, scope: 'registry' },
  quarn_attest_token: { cost: 2, write: true, scope: 'attest' },
  quarn_read_contract: { cost: 0.5, write: false },
  quarn_decode_tx: { cost: 0.5, write: false },
  quarn_wallet_holdings: { cost: 1, write: false },
  quarn_wallet_score: { cost: 3, write: false },
  quarn_wallet_approvals: { cost: 1, write: false },
  quarn_prepare_revoke: { cost: 1, write: false },
  quarn_simulate_tx: { cost: 0.5, write: false },
  quarn_lint_solidity: { cost: 0.2, write: false },
  quarn_check_policy: { cost: 0.5, write: false },
  quarn_track_record: { cost: 0, write: false },
  quarn_wash_check: { cost: 1, write: false },
  quarn_holder_map: { cost: 1, write: false },
  quarn_token_tax: { cost: 1, write: false },
  quarn_lp_status: { cost: 1, write: false },
  quarn_deployer_history: { cost: 1, write: false },
  quarn_trace_funding: { cost: 1, write: false },
  quarn_label_address: { cost: 0.2, write: false },
  quarn_wallet_moves: { cost: 1, write: false },
  quarn_wallet_pnl: { cost: 2, write: false },
  quarn_prepare_swap: { cost: 1, write: false },
  quarn_bridge_check: { cost: 1, write: false },
  quarn_preflight: { cost: 3, write: false },
  quarn_bundle_check: { cost: 1, write: false },
  quarn_exit_plan: { cost: 1, write: false },
  quarn_whats_changed: { cost: 0.5, write: false },
} as const;

export type ToolName = keyof typeof TOOLS;
export const TOOL_NAMES = Object.keys(TOOLS) as ToolName[];
export const isTool = (n: string): n is ToolName => n in TOOLS;
