import { z } from 'zod';

const list = z.string().optional().transform((s) => (s ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean));

const Env = z.object({
  PORT: z.coerce.number().int().default(8080),
  HOST: z.string().default('0.0.0.0'),
  DATABASE_URL: z.string().optional(),
  REDIS_URL: z.string().optional(),
  RPC_URL: z.string().optional(),
  /** RPC that serves historical state, used to find who deployed a contract */
  ARCHIVE_RPC_URL: z.string().optional(),
  RPC_LOG_RANGE: z.coerce.number().int().positive().default(400000),
  /** RPC requests in flight at once, all callers together. Two public Elysium RPCs answer in 0.1-0.5 s, so 5 made every dashboard view queue. */
  RPC_CONCURRENCY: z.coerce.number().int().min(1).max(200).default(24),
  /** RPC requests in flight at once per caller. The dashboard reaches the API as one caller for every user, so 2 serialised a whole scan. */
  RPC_PER_CALLER: z.coerce.number().int().min(1).max(100).default(12),
  DEX_BASE_URL: z.string().default('https://api.dexscreener.com'),
  DEX_CHAIN_ID: z.string().default('elysium'),
  BASEDBOT_BASE_URL: z.string().optional(),
  BASEDBOT_LAUNCH_PATH: z.string().optional(),
  BASEDBOT_SCHEMA_VERIFIED: z.enum(['0', '1']).default('0'),
  /** comma list of adapters to switch off: dexscreener,rpc,basedbot */
  DISABLE_SOURCES: list,
  /** use the bundled synthetic fixtures as a data source (local dev, seed, tests) */
  USE_MOCK_SOURCE: z.enum(['0', '1']).default('0'),
  /** "key:scope1|scope2,key2:scope" */
  API_KEYS: z.string().default(''),
  QUOTA_UNITS_PER_DAY: z.coerce.number().positive().default(500),
  SCAN_CACHE_SECONDS: z.coerce.number().int().positive().default(45),
  /** dashboard sign-in: the domain the Sign-In with Ethereum message must name, session length, keys per account */
  APP_DOMAIN: z.string().default('app.quarn.xyz'),
  SESSION_TTL_HOURS: z.coerce.number().int().positive().default(168),
  MAX_KEYS_PER_USER: z.coerce.number().int().positive().default(10),
  /** public launch: from this ISO time a new wallet signs up without an invite. open since 2026-11-30 (public at deploy time).
   *  Set it to an empty value in agent.env to stay invite-only. */
  PUBLIC_OPEN_AT: z.string().default('2026-11-30T00:00:00Z'),
  LEADERBOARD_MIN_CALLS: z.coerce.number().int().positive().default(200),
  WORKER_INTERVAL_SECONDS: z.coerce.number().int().positive().default(60),
  SNAPSHOT_RETENTION_DAYS: z.coerce.number().int().min(30).default(30),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  /** number of reverse proxies in front of the API (0 = trust none; X-Forwarded-For is ignored) */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  /** local dev only: allow http:// webhooks and probe targets */
  ALLOW_INSECURE_URLS: z.enum(['0', '1']).default('0'),
  NODE_ENV: z.string().default('development'),
  /** QuarnOracle deployment; empty = onchain features off */
  ORACLE_ADDRESS: z.string().regex(/^0x[0-9a-fA-F]{40}$/).optional().or(z.literal('').transform(() => undefined)),
  ORACLE_RPC_URL: z.string().optional(),
  ORACLE_CHAIN_ID: z.coerce.number().int().positive().default(99901),
  /** hot key allowed only to call attest(); never the owner key. Empty = read-only */
  ATTESTER_PRIVATE_KEY: z.string().regex(/^0x[0-9a-fA-F]{64}$/).optional().or(z.literal('').transform(() => undefined)),
});

export type Config = z.infer<typeof Env>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return Env.parse(env);
}

export function parseApiKeys(s: string): { key: string; scopes: string[] }[] {
  return s.split(',').map((x) => x.trim()).filter(Boolean).map((x) => {
    const [key, sc = ''] = x.split(':');
    return { key: key!.trim(), scopes: sc.split('|').map((y) => y.trim()).filter(Boolean) };
  });
}
