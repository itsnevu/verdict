# quarn

Connect [Quarn](https://quarn.xyz) to your agent in one command. Quarn gives Claude Code, Codex, Cursor and Droid onchain powers over MCP: token ratings, wallet and contract checks, and transactions prepared for your wallet to sign. Nothing moves without your key.

```sh
npx quarn init
```

It finds the agents installed on this machine, asks for your key (hidden while you type), and adds the `quarn` MCP server to each one. Make a key on your dashboard at https://app.quarn.xyz. Press Enter without a key to use the read-only tools.

| Command | What it does |
|---|---|
| `npx quarn init` | detect agents, ask for the key, add the server |
| `npx quarn init --client codex` | one client only: `claude`, `codex`, `cursor`, `droid` |
| `npx quarn init --scope project` | Claude Code: this folder only (default: every folder) |
| `npx quarn doctor` | check the endpoint and your key, list the tools |

The key can also come from `--key qrn_…` or the `QUARN_KEY` variable. It is never printed and never written into the current folder. Codex reads it from `QUARN_KEY`; Cursor stores it in `~/.cursor/mcp.json`; Claude Code and Droid keep it in their own config.

Endpoint: `https://quarn.xyz/mcp` (MCP over streamable HTTP). Docs: https://docs.quarn.xyz
