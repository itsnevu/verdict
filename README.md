# Quarn — Onchain powers for your agent

The Quarn site: landing, changelog, docs, terms and privacy. The visual language is dark and technical (a near-black background, dot matrix, 1px rails, mono pill badges, live product mockups); the content is Quarn's own.
The inventory of the old site (KEEP / MERGE / DROP) is in [REBUILD.md](REBUILD.md).

Stack: Next.js 15 (App Router) · TypeScript · Tailwind v4 (tokens as CSS variables) · next/font (Inter, IBM Plex Mono) · Lucide.

## Running

```bash
npm install
npm run dev                       # http://localhost:3001
npm run build && npm run start    # production, port 3001
```

The Quarn API is read from `QUARN_API_URL` (default `http://127.0.0.1:8080`). Without the API the pages still run: the live scan shows a message, the activity feed uses a sample session, and the footer shows "API unreachable".

## Subdomains, login and dashboard

One deployment serves three hosts (see `middleware.ts`): `quarn.xyz` (the site), `docs.quarn.xyz` (docs, rewritten to `/docs/*`) and `app.quarn.xyz` (`/login` and the dashboard, `/app` and `/app/keys`). Locally: `localhost:3001`, `docs.localhost:3001`, `app.localhost:3001`.

- Login is Sign-In with Ethereum (no gas). The dashboard is **invite-only**: a new wallet needs a `QRN-XXXX-XXXX` code; a wallet that already has an account only signs.
- The session lives in the httpOnly cookie `quarn_session`; the `app/api/quarn/*` routes forward it to the API as `X-Quarn-Session`. Routes that change state check the `Origin` header.
- Keys created in the dashboard get the `read`, `watch` and `registry` scopes only (never `attest`), at most 10 per account.
- The dashboard watchlist and QUARN.md are kept in the browser's localStorage.

Site env:

| Variable | Value |
|---|---|
| `QUARN_API_URL` | Quarn API URL (default `http://127.0.0.1:8080`) |
| `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_DOCS_URL` | `https://quarn.xyz`, `https://app.quarn.xyz`, `https://docs.quarn.xyz` (empty = relative paths) |
| `ELYSIUM_RPC_URL` | RPC for the block number in the status bar, native balances and launchpad tracing (default: the public Elysium RPC) |

API env (`agent/`): `APP_DOMAIN` must match the login page host exactly (`app.quarn.xyz`; locally `app.localhost:3001`), `SESSION_TTL_HOURS` (168), `MAX_KEYS_PER_USER` (10). Accounts, sessions and invites need `DATABASE_URL` so they survive a restart.

Creating an invite code (in `agent/`, with the same `DATABASE_URL` as the server):

```bash
npm run invite -- create --label "friend" --uses 1 --days 14   # the code is shown once
npm run invite -- list
npm run invite -- revoke QRN-XXXX-XXXX
```

Never run `next dev` and `next start` from the same `.next` folder at the same time. If a build fails with `WasmHash` or pages render without styles, delete `.next` and build again.

## Layout

```
app/
  layout.tsx            fonts, header, footer, skip link, reveal observer
  page.tsx              order of the landing sections
  globals.css           colour/radius/type tokens + every component style
  changelog/            release list + /changelog/[slug] (TOC, Copy link, Copy for AI)
  docs/                 31 tools (anchor /docs#tool_name), connect, QUARN.md, API, oracle, score
  terms/ privacy/       legal pages with a sticky TOC and a progress bar
  api/quarn/            proxy to the API: scan, tokens, tool, health + auth, me, keys, dash (dashboard)
  (auth)/login          login page (app.quarn.xyz/login)
  (dash)/app            dashboard and API keys (session required)
lib/
  site-data.ts          ALL landing copy and data
  tool-catalog.ts       generated from the MCP tool definitions in agent/ (do not edit by hand)
  changelog.ts          release notes (source: agent/PROGRESS.md + git)
  legal.ts              terms and privacy text (draft flag)
components/
  ui/                   Badge (the only pill), Button, CopyButton, Icon, Reveal
  mock/                 ConsoleMock, CandleChart (canvas + rAF), StepMocks — aria-hidden, inert
  home/                 Hero, ProductView (dock), Showcase, Numbers, LiveScan, Activity, Gate, Access, Connect, Oracle, Faq, Closing
  doc/                  PageHero, Toc (scroll-spy), Progress, LegalPage
  changelog/            ReleaseList, ShareButtons
```

## Changing copy

Edit `lib/site-data.ts`. The tool catalog is regenerated from the MCP server; after a tool in `agent/` changes, update `lib/tool-catalog.ts` from `agent/packages/mcp-server/src/mcp/{tools,skill-tools}.ts`.
The terms and privacy text is still marked Draft (`draft: true` in `lib/legal.ts`). Turn it off once reviewed.

All product text (UI, API messages, docs, logs, scripts) is English. Never ship Indonesian.

## Accessibility and motion

- Contrast: body text ≥ 9:1 on every background, numbers over a glow ≥ 15:1. `--text-muted`/`--text-dim` are only for metadata and decoration.
- 2px `--accent` focus ring with a 2px offset, a skip link, one `h1` per page with no skipped heading levels.
- Tabs, radio groups and accordions use ARIA roles and arrow keys; the gate listens for Y/N/A.
- `prefers-reduced-motion`: the marquee stops and wraps, charts draw once, count-ups and feed rotation are off, reveals use opacity only.
- Numbers in the numbers section are rendered final on the server; count-ups run once and never reset.
