import { createPublicClient, http } from 'viem';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BasedBotSource, DexScreenerSource, MockSource, OnchainPoolSource, RpcSource, type DataSource, type TokenInputs } from '@quarn/core';
import type { Config } from './config.js';
import type { ChainRegistry } from './skills/chains.js';

/** Locate the bundled synthetic fixtures (repo checkout or Docker image). */
export function fixturesDir(): string | null {
  const here = fileURLToPath(new URL('.', import.meta.url));
  for (const p of [process.env.FIXTURES_DIR, join(here, '../../../test/fixtures'), join(here, '../fixtures'), '/app/test/fixtures']) {
    if (p && existsSync(p)) return p;
  }
  return null;
}

export function loadFixtures(dir = fixturesDir()): TokenInputs[] {
  if (!dir) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as TokenInputs);
}

/** A MockSource preloaded with the synthetic fixtures (tagged `synthetic: true`). */
export function fixtureSource(now: () => string = () => new Date().toISOString()): MockSource {
  const m = new MockSource('mock', {}, now);
  for (const f of loadFixtures()) {
    m.set(f.address, {
      market: f.market,
      holders: f.holders,
      earlyBuyers: f.earlyBuyers,
      contract: f.contract,
      launch: f.launch,
    });
  }
  return m;
}

/** Uniswap v4 PoolManagers on Elysium (launchpad pools live here) */
const V4_MANAGERS = ['0xe2e105d3f7209a9da11f83ccf3e7398a753823f1', '0x5c54a7293d96b11a29a0256ee8dfdbc3059637da'];

/** Real adapters in priority order, minus anything listed in DISABLE_SOURCES. */
export function buildSources(cfg: Config, chains?: ChainRegistry): DataSource[] {
  // An adapter without its config would only ever answer "not configured" and cost 0.2 confidence on
  // every scan, so it is left out entirely; /v1/health lists what is active.
  const dex = new DexScreenerSource({ baseUrl: cfg.DEX_BASE_URL, chainId: cfg.DEX_CHAIN_ID });
  const all: DataSource[] = [];
  // market data read from the pool onchain first (block-pinned, re-readable); DexScreener is its hint and the fallback
  if (cfg.RPC_URL) all.push(new OnchainPoolSource({ client: (chains ? chains.client('elysium') : createPublicClient({ transport: http(cfg.RPC_URL, { timeout: 15_000 }) })) as never, hint: dex, managers: V4_MANAGERS, chunk: 50_000n }));
  all.push(dex);
  if (cfg.RPC_URL) all.push(new RpcSource({ ...(chains ? { client: chains.client('elysium') as never } : { url: cfg.RPC_URL }), logRange: BigInt(cfg.RPC_LOG_RANGE), chunk: BigInt(cfg.RPC_LOG_RANGE) + 1n }));
  if (cfg.BASEDBOT_BASE_URL && cfg.BASEDBOT_LAUNCH_PATH) {
    all.push(new BasedBotSource({ baseUrl: cfg.BASEDBOT_BASE_URL, launchPath: cfg.BASEDBOT_LAUNCH_PATH, schemaVerified: cfg.BASEDBOT_SCHEMA_VERIFIED === '1' }));
  }
  if (cfg.USE_MOCK_SOURCE === '1') all.unshift(fixtureSource());
  return all.filter((s) => !cfg.DISABLE_SOURCES.includes(s.name));
}
