# @quarn/core

The engine behind Quarn token ratings, and a verifier that checks any rating against the chain without trusting Quarn.

- **Deterministic.** Nine signals from chain data, fixed weights and normalisation points, no language model. Same inputs, same score.
- **Inputs are explicit.** Every rating ships with an input manifest: per signal the status (`ok`, `no_data`, `source_failed`, `partial`, `stale`), the value used, whether it was used or dropped and reweighted (never read as 0), when it was fetched, and the block or block range it can be re-read at.
- **Coverage travels with the score.** `coverage` (signals used of nine, and their weight) and `scoreRange` (the score with every dropped signal at 0 and at 100). Below confidence 0.6 or 60% signal weight the label is `UNRATED`.
- **Versioned.** `evaluate(inputs, engineVersion)` reproduces the exact rules of every released version, so an old rating always re-runs to its own score.

## Verify a rating

```sh
npx quarn-verify 0x3ded97b83ea81a5c439ca5af1c82815c9c1a2dc7
```

```
PASS  onchain rating  score 84 HEALTHY, engine 1.2.0, evaluated 2026-11-30T20:28:26.000Z, attester 0xBd81…D65A
PASS  fetch inputs    10 fields, evaluated 2026-11-30T20:28:26.857Z
PASS  inputs hash     keccak256 here 0x54ca…ecbd vs onchain 0x54ca…ecbd
PASS  re-run engine   engine 1.2.0 here: 84 HEALTHY vs onchain 84 HEALTHY
```

1. `ratingOf(token)` on QuarnOracle `0xf3115b5170cd672efe62a84428196dbe8354c525` (Elysium, chain 99901).
2. `GET https://quarn.xyz/v1/ratings/<token>?at=<evaluatedAt>`: the recorded inputs behind that rating.
3. `keccak256` of the inputs as canonical JSON (keys sorted, no whitespace, `undefined` dropped) must equal the onchain `inputsHash`.
4. `evaluate(inputs, engineVersion)` here must give the onchain score and label.

Options: `--latest` (verify the latest stored rating instead of the onchain one), `--api`, `--rpc`, `--oracle`.

## Use the engine

```ts
import { evaluate, inputManifest, inputsHash, verifyRating } from '@quarn/core';

const rating = evaluate(inputs);            // score, label, confidence, coverage, scoreRange, breakdown
const manifest = inputManifest(inputs);     // per-signal status, value, handling, fetchedAt, blocks
const hash = inputsHash(inputs);            // what QuarnOracle stores
const report = await verifyRating(token);   // the four steps above
```

## Where market data comes from

Read from the Uniswap v4 pool onchain: price, in-range liquidity and total supply at one block (`PoolManager.extsload`, `totalSupply`), volume, trades, buys and sells from the pool's `Swap` logs over a recorded block range, age from its `Initialize` block. Every market signal is a ratio in quote-token units, so nothing offchain enters it. Quote to USD (offchain, named in the inputs) is only used for the absolute liquidity floor. Unique wallets are not read onchain: a v4 `Swap` sender is the router.
