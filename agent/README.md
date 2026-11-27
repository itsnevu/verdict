# quarn

**Is this token still alive?** quarn gives AI agents a deterministic, explainable on-chain rating before they act. It does not launch tokens, trade, or hold funds.

- MCP first (`POST /mcp`, or stdio via `quarn-mcp`), with an HTTP twin for every tool
- Scores come from fixed piecewise-linear rules, never from an LLM: same input, same output
- Every response: `data`, a one-paragraph `brief`, `_meta` (sources, confidence, cost, degraded) and valid `nextActions`

```
sources (DexScreener, RPC, BasedBot) ── DataSource interface
                 │
        deterministic score engine (packages/core)
                 │
   ┌─────────────┼──────────────┬─────────┐
 HTTP API    MCP server        SDK      worker
```

Packages: `@quarn/core` (engine, adapters, envelope), `@quarn/mcp-server` (HTTP, MCP, worker, DB), `@quarn/sdk` (HTTP client).

## Run it

Requirements: Node 22+, pnpm (`corepack enable`).

```bash
pnpm install
pnpm build
cp .env.example .env

# fully in memory, with the bundled synthetic tokens (0x…a001 to 0x…a005)
USE_MOCK_SOURCE=1 node packages/mcp-server/dist/server.js
open http://localhost:8080/?address=0x000000000000000000000000000000000000a002
```

With Postgres, Redis and the alert worker:

```bash
cp .env.example .env          # set POSTGRES_PASSWORD, API_KEYS, and RPC_URL for holder data
docker compose up -d --build
curl localhost:8080/v1/health
docker compose exec api node dist/seed.js   # optional: synthetic history, registry, leaderboard
docker compose down
```

## Use it over MCP

Remote (Streamable HTTP, stateless, JSON responses):

```bash
claude mcp add --transport http quarn https://quarn.xyz/mcp
```

Local (stdio):

```json
{ "mcpServers": { "quarn": { "command": "node", "args": ["packages/mcp-server/bin/quarn-mcp"], "env": { "USE_MOCK_SOURCE": "0", "QUARN_AGENT_ID": "my-agent" } } } }
```

Identify your agent with the `X-Agent-Id` header or `params._meta.agent_id` on `tools/call`. Write tools need `Authorization: Bearer <key>` with the right scope.

| tool | cost | what it is for |
|---|---|---|
| `quarn_scan_token {address}` | 1 | full rating before acting. Not for monitoring |
| `quarn_agent_brief {address}` | 0.2 | only the paragraph, for context-tight agents |
| `quarn_list_runners {label?, minScore?, limit?}` | 0.5 | ranked list of judged tokens |
| `quarn_token_history {address, hours}` | 0.5 | stored timeline, oldest first |
| `quarn_explain_score {address, signal?}` | 0.5 | per-signal raw, score, weight, contribution, points, overrides |
| `quarn_compare_tokens {addresses[2..5]}` | 1 each | rank candidates |
| `quarn_budget {}` | 0 | remaining daily units |
| `quarn_watch_token {address, webhookUrl?, ttlHours?, idempotencyKey}` | 1 | scope `watch`; alerts instead of polling |
| `quarn_register_mcp {url, declaredTools[], contractTargets[], idempotencyKey}` | 1 | scope `registry`; probe + trust score |
| `quarn_registry_search {query?, minTrust?, limit?}` | 0.2 | find third-party MCP servers by trust |
| `quarn_registry_check {idOrUrl}` | 1 | re-probe one endpoint |
| `quarn_attest_token {address, idempotencyKey}` | 2 | scope `attest`; write the rating to QuarnOracle on Elysium |
| `quarn_read_contract {address, chain?}` | 0.5 | owner, renounced, pause, proxy, risky functions (mint, blacklist, fees), clones |
| `quarn_decode_tx {hash, chain?}` | 0.5 | explain any tx on elysium, ethereum, base, arbitrum, optimism, bsc, polygon |
| `quarn_wallet_holdings {wallet, chain?}` | 1 | tokens held (recent window) with balances |
| `quarn_wallet_score {wallet}` | 3 | judge every held token + risky approvals |
| `quarn_wallet_approvals {wallet, chain?}` | 1 | live approvals rated high / medium / low |
| `quarn_prepare_revoke {wallet, all? \| pairs?}` | 1 | unsigned approve(spender, 0) txs, simulated; `all: true` is the kill switch |
| `quarn_simulate_tx {from, to, data?, value?}` | 0.5 | eth_call + gas, revert reason |
| `quarn_lint_solidity {source}` | 0.2 | fund-losing patterns before deploy (not an audit) |
| `quarn_check_policy {rules, action}` | 0.5 | check an action against QUARN.md |
| `quarn_track_record {horizonDays?}` | 0 | how often past ratings held |
| `quarn_wash_check {address}` | 1 | fake volume: turnover vs liquidity, balanced buys/sells, flat price, bot-sized trades, circular transfers |
| `quarn_lp_status {address}` | 1 | can liquidity be pulled: LP burned / in contracts / in wallets; v3/v4 positions explained |
| `quarn_deployer_history {address}` | 1 | launcher found from the first mint, every contract it deployed, serial-rugger flag |
| `quarn_trace_funding {wallet}` | 1 | first funders, labelled (CEX, mixer, mint) |
| `quarn_label_address {address}` | 0.2 | known labels + traits: pool, Safe multisig, token, wallet activity |
| `quarn_wallet_moves {wallet, token?}` | 1 | whale/dev tracking: recent buys and sells against the pools |
| `quarn_wallet_pnl {wallet}` | 2 | flows at current prices, holdings in USD, bot / trader profile |
| `quarn_prepare_swap {from, to, amount?, rules?}` | 1 | rating + QUARN.md check, then a prefilled Uniswap link you sign |
| `quarn_bridge_check {token, fromChain, toChain}` | 1 | market on both sides before bridging + official bridge |
| `quarn_watch_token {…, stopLossBelow}` | 1 | stop-loss alert with a prepared exit link |

## Use it over HTTP

| route | tool | limits |
|---|---|---|
| `GET /v1/scan/:addr` | scan | cache 45s, 30/min/IP |
| `GET /v1/brief/:addr` | agent_brief | cache 45s, 60/min/IP |
| `GET /v1/tokens?label&minScore&limit` | list_runners | 60/min |
| `GET /v1/tokens/:addr/history?hours` | token_history | 60/min |
| `GET /v1/explain/:addr?signal` | explain_score | 60/min |
| `GET /v1/compare?addresses=a,b` | compare_tokens | 60/min |
| `GET /v1/budget` | budget | 60/min |
| `POST /v1/watch` | watch_token | scope `watch` |
| `POST /v1/registry` · `GET /v1/registry` · `GET /v1/registry/check?id=` | registry | scope `registry` for POST |
| `POST /v1/attest` | attest_token | scope `attest`, costs gas |
| `GET /v1/agents` | leaderboard | active after 200 real calls |
| `GET /v1/contract/:addr` · `GET /v1/tx/:hash` · `GET /v1/wallet/:addr/{holdings,approvals,score}` | inspect | 60/min |
| `POST /v1/revoke/prepare` · `POST /v1/simulate` · `POST /v1/lint` · `POST /v1/policy/check` | act | 60/min |
| `GET /v1/track-record` · `GET /report/:addr` · `GET /badge/:addr.svg` | prove | 60/min |
| `GET /v1/health` | | |

Every response carries `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`.

```json
{
  "data": { "score": 48, "label": "DECAYING", "confidence": 1, "flags": ["PUMP_EXHAUSTED", "MC_COLLAPSED"], "breakdown": [ … ] },
  "brief": "ZOLVA scores 48 (DECAYING, confidence 1). 6h volume is 3.1× market cap but the pace fell 71% against 24h, a pump running out of buyers. Liquidity 14% of MC. 2 flags: PUMP_EXHAUSTED, MC_COLLAPSED.",
  "_meta": { "engineVersion": "1.0.0", "fetchedAt": "…", "sources": [ … ], "confidence": 1, "costUnits": 1, "degraded": false, "agentId": "my-agent" },
  "nextActions": [ { "tool": "quarn_explain_score", "reason": "see which signal drove the score", "args": { "address": "0x…" } } ]
}
```

Errors keep the same shape with `error: {code, message, retryable, fix}`, e.g. `SCOPE_REQUIRED`, `INVALID_ADDRESS`, `TOKEN_NOT_FOUND`, `BUDGET_EXHAUSTED`, `IDEMPOTENCY_CONFLICT`, `RATE_LIMITED`.

## Onchain: QuarnOracle on Elysium

quarn runs on **Elysium mainnet (chain id 99901)**: market data comes from DexScreener (`elysium`), holders from the chain's RPC. Ratings can be written to the `QuarnOracle` contract (`contracts/`), so other agents and smart contracts can read them without trusting this API:

- `quarn_scan_token` returns an `onchain` field: the recorded rating and `matchesCurrent` (same `inputsHash` as the scan you just got).
- `quarn_attest_token` writes the current rating; identical inputs already onchain send no transaction.
- Contracts can gate on `isHealthy(token, minScore, maxAge)`.

The contract holds no funds and is not upgradeable. Deploy runbook and checklist: [contracts/README.md](contracts/README.md).

## How the score works

Nine signals, each mapped through a piecewise-linear clamp, weighted: `liq_ratio` 0.18, `top10_share` 0.18, `dev_share` 0.14, `vol_mc` 0.14, `vol_trend` 0.12, `unique_ratio` 0.10, `holder_growth_24h` 0.08, `buy_sell_ratio` 0.04, `age_hours` 0.02. Missing signals are reported as `unavailable` and their weight is shared proportionally. Overrides then run in order: honeypot cap 25, dev > 50% cap 35, liquidity < $3000 cap 30, no volume after 24h → DEAD, bundled launch × 0.85, wash trading → confidence −0.2. Labels: ≥75 HEALTHY, 55–74 WATCH, 35–54 DECAYING, 20–34 COLLAPSING, < 20 DEAD. The point tables live in `packages/core/src/score/signals.ts`; `quarn_explain_score` returns them.

## Security notes

- Every server-side request to a caller-supplied URL (webhooks, MCP probes) goes through `src/net.ts`: https only, no credentials, no internal host names, every resolved IP must be public, redirects are not followed, bodies are capped. Set `ALLOW_INSECURE_URLS=1` only for local dev.
- API keys are stored as sha256 hashes. With `NODE_ENV=production` (compose sets it) keys shorter than 24 characters or starting with `dev`/`test`/`demo` are refused. Generate keys with `openssl rand -hex 24`.
- Watches and registry entries belong to the API key that created them. Idempotency keys are scoped per key.
- Daily quota is charged to the API key, or to the client IP when there is none. `X-Agent-Id` is for logs only. The leaderboard only counts authenticated calls.
- `X-Forwarded-For` is ignored unless `TRUST_PROXY_HOPS` is set to the number of proxies in front of the API.
- `seed.js` refuses to run with `NODE_ENV=production` unless `ALLOW_SEED=1`.

## Develop

```bash
pnpm test --coverage   # gates: ≥80% lines in core/src/score and mcp-server/src/mcp
pnpm typecheck
pnpm lint              # scripts/lint.mjs: reasoned TODOs, deterministic scoring, banned words, no console.log
pnpm build && pnpm smoke   # end-to-end: health, MCP HTTP + stdio, degraded scan, one live DexScreener scan
python scripts/make-fixtures.py   # regenerate test/fixtures (synthetic: true)
```

Switch an adapter off with `DISABLE_SOURCES=dexscreener` (or `rpc`, `basedbot`): scans still return, with `_meta.degraded: true` and lower confidence.

## Assumptions

- **Chain.** The product targets Elysium mainnet (chain id 99901, live since 2026-07-01); DexScreener `chainId=elysium`, and public RPCs that serve `eth_getLogs` (globalstake, thirdweb, pocket, tatum).
- **BasedBot has no public schema.** The adapter is built from env (`BASEDBOT_BASE_URL` + a path template), the parser accepts a few common field names, and the result is always `complete:false` until `BASEDBOT_SCHEMA_VERIFIED=1`. No schema is invented.
- **Holders from a plain RPC are approximate.** Elysium blocks are ~0.1 s, so the default 400,000-block window covers about 11 hours of Transfer history. Holders who have been quiet longer are not seen; contract holders (pools, the v4 PoolManager, routers) are excluded from the top 10. JSON-RPC nodes have no holder method, so holders are rebuilt from `Transfer` logs over the last `RPC_LOG_RANGE` blocks and re-checked with `balanceOf`. The result is marked `approximate` with confidence −0.3 (section 20). `holder_growth_24h` is not available from an RPC.
- **Wallet holdings and approvals** are read over the wallet's whole history in one `eth_getLogs` from `earliest`; only a wallet over the node's 10,000-log cap falls back to the recent window, and the result says `complete: false`.
- **Unique wallets.** DexScreener's public API has no unique-wallet count, so `unique_ratio` is unavailable unless another source provides it.
- **Honeypot and funding source** need a simulated sell and transaction traces (an indexer / `debug_trace`); a plain RPC cannot do either, so both are `complete:false`, and the honeypot/bundle overrides only apply when another source provides them.
- **Pool/LP/burn addresses** excluded from `top10_share`: the pair address from DexScreener, the zero address, `0x…dEaD`, and the token contract itself.
- **Quota** defaults to 500 units per agent per UTC day; agents without `X-Agent-Id` are counted per IP.
- **Briefs** are English, built from templates in `packages/core/src/score/brief.ts`: numbers and direction, at most 60 words, clauses joined by commas, never em dashes.
- **Fixtures** in `test/fixtures/` are synthetic (`synthetic: true`), generated by `scripts/make-fixtures.py`.

Other decisions, and how to reverse them, are in [DECISIONS.md](DECISIONS.md).
