# UI rebuild: inventory of the old site

The old landing (scroll-driven, cream/vermilion, GSAP + three.js) was inventoried before the rebuild.
Every item is marked **KEEP** (content or function carried over), **MERGE** (carried over, combined with another item) or **DROP**.
Nothing from the old skin was carried over: colours, fonts, radius, shadows, card style, easing, badges and buttons are all new.

The pre-rebuild uncommitted edits are saved as a git stash entry: `git stash list` → "pre-proxima-rebuild snapshot".

## Pages and sections

| Old location | Type | Function | Assets / copy | Mark | New home |
|---|---|---|---|---|---|
| `/` Splash | intro | boot log once per session | boot lines | DROP | delays LCP; no content lost |
| `/` Header | header | anchor nav, theme toggle, Install + block odometer, mobile menu | nav labels | MERGE | new header: Product, Connect, Changelog, Docs + "Read the docs" / "Connect your agent" |
| `/` Hero phase A | hero | H1, sub, CTA, connect command, terminal demo, WebGL chain mark | "Onchain powers / for your agent.", sub, connect cmd | KEEP copy, DROP WebGL | hero (2 CTAs) + 31 big number + tool marquee |
| `/` Hero phases B–E | pinned story | Y keycap, "measured" track, facts, eye | "Every onchain action waits for a verdict.", "Built to be measured, not promised.", facts | MERGE | numbers section copy; facts become metrics |
| `/` Marquee | band | brand words | words | DROP | replaced by the 31-tool marquee |
| `/` Capabilities | feature list | 36 capabilities in 5 groups, live tags | all items | MERGE | sticky showcase: Judge → Inspect → Act → Prove; every item links to `/docs#…` |
| `/` Connect | form-like | client tabs, copy commands, ask-your-agent prompt, 3 steps | all copy, 5 clients | KEEP | Connect section, same tabs and copy buttons |
| `/` TryLive | form | real scan via `/api/verdict/scan`, 7 deeper read-only skills via `/api/verdict/tool` | samples CRCL / BONER / AI | KEEP | "Paste a token. Get a verdict." (token import pattern) |
| `/` LiveStrip | marquee | latest real verdicts from `/api/verdict/tokens` | — | MERGE | activity timeline beside the scanner |
| `/` Arcade | game | 3 missions, Y/N/A gate, ask/edits/auto modes | missions | KEEP missions + gate, DROP badges, sound, confetti, speedrun | "Try the gate" section |
| `/` Toolkit | cards | sample scans, gate modes, explain bars, VERDICT.md rules, watch, clients, 31 tools | samples, rules, watch text | MERGE | showcase mockups (Judge, Act) + console mock + docs |
| `/` Onchain | feature | Solidity snippet, verify walkthrough, contract notice | snippet, steps, notice | KEEP | Oracle section |
| `/` Roadmap | tabs | 3 levels with statuses, $VDCT accordion | levels, token stages | DROP levels (stale: all 36 capabilities are live), MERGE $VDCT notice | FAQ |
| `/` Install | CTA | platform tabs, steps, lock WebGL | steps | MERGE | Connect section |
| `/` Footer | footer | 3 link columns (all "soon"), glitch wordmark, legal | tagline, legal line | MERGE | 4-column footer + live API status |
| `components/sections/Nexus.tsx` | unused | not rendered | demo numbers | DROP | numbers were illustrative, not real |
| `/api/verdict/*` | API | scan, tokens, tool proxies | — | KEEP | untouched |
| metadata, OG image, icon | SEO | title, description, OG | copy | KEEP | restyled to the new palette |

## What was not carried over, and why

- **Pricing tiers, testimonials, "Secured by", partner logos, usage metrics.** VERDICT has no published prices, no customer quotes, no signing partner and no usage numbers. The pricing pattern became three access cards (no key / with a key / in your contract). The metrics section uses only facts already in the codebase (31 tools, 9 signals, 0 funds held, chain 4663). Nothing was invented.
- **Proxima's own copy, logo, numbers and brand name.** The visual language follows proxima.tools; the words, mark and facts are VERDICT's.
- **Video in the dashboard frame.** The old site has no product recording. The frame holds a live DOM/canvas mock instead.
- **Light theme.** The new design is dark only.

## New routes

`/changelog`, `/changelog/[slug]` (from the agent's real build log), `/docs` (generated from the MCP tool definitions), `/terms`, `/privacy` (drafts describing what the site actually does; need legal review before launch).
