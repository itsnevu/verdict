import { db } from './index'

const SQL = `
CREATE TABLE IF NOT EXISTS pools (
  pool TEXT PRIMARY KEY,
  kind TEXT NOT NULL DEFAULT 'v4',
  manager TEXT,
  pool_id TEXT,
  token0 TEXT NOT NULL,
  token1 TEXT NOT NULL,
  base TEXT,
  quote TEXT,
  base_is_token0 INTEGER,
  fee INTEGER,
  created_block INTEGER,
  last_indexed_block INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS swaps (
  tx_hash TEXT NOT NULL,
  log_index INTEGER NOT NULL,
  block INTEGER NOT NULL,
  ts INTEGER NOT NULL,
  pool TEXT NOT NULL,
  sender TEXT,
  side TEXT NOT NULL,
  amount0 TEXT NOT NULL,
  amount1 TEXT NOT NULL,
  price_quote REAL,
  price_usd REAL,
  price_whype REAL,
  PRIMARY KEY (tx_hash, log_index)
);
CREATE INDEX IF NOT EXISTS swaps_pool_ts ON swaps (pool, ts);
CREATE INDEX IF NOT EXISTS swaps_ts ON swaps (ts);
CREATE INDEX IF NOT EXISTS swaps_sender ON swaps (sender);
CREATE TABLE IF NOT EXISTS blocks (block INTEGER PRIMARY KEY, ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS token_meta (
  address TEXT PRIMARY KEY, symbol TEXT, name TEXT, decimals INTEGER, logo_url TEXT, updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tax_cache (
  token TEXT PRIMARY KEY, direct_swaps INTEGER NOT NULL, tax_bps INTEGER, computed_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS ohlcv (
  pool TEXT NOT NULL, tf TEXT NOT NULL, bucket_ts INTEGER NOT NULL,
  o REAL NOT NULL, h REAL NOT NULL, l REAL NOT NULL, c REAL NOT NULL, v REAL NOT NULL,
  PRIMARY KEY (pool, tf, bucket_ts)
);
CREATE TABLE IF NOT EXISTS index_errors (ts INTEGER NOT NULL, pool TEXT, reason TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS installs (ts INTEGER NOT NULL, day TEXT NOT NULL, ip_hash TEXT NOT NULL, ua TEXT);
CREATE INDEX IF NOT EXISTS installs_ts ON installs (ts);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, wallet TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
);
-- signing a phone in from a signed-in computer (QR). Only hashes of the QR code and of the phone's claim secret are kept.
-- support tickets and feedback from signed-in wallets (app.quarn.xyz/support)
CREATE TABLE IF NOT EXISTS support_tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT, wallet TEXT NOT NULL, kind TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL,
  token TEXT, contact TEXT, status TEXT NOT NULL DEFAULT 'open', created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS support_tickets_wallet ON support_tickets (wallet, created_at);
CREATE TABLE IF NOT EXISTS pairings (
  id TEXT PRIMARY KEY, code_hash TEXT NOT NULL UNIQUE, wallet TEXT NOT NULL, desktop_sid TEXT NOT NULL,
  status TEXT NOT NULL, claim_hash TEXT UNIQUE, device TEXT, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
);
`

function addColumn(table: string, col: string, type: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]
  if (!cols.some((c) => c.name === col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`)
}

export function migrate() {
  db.exec(SQL)
  addColumn('pools', 'kind', "TEXT NOT NULL DEFAULT 'v4'")
  addColumn('pools', 'manager', 'TEXT')
  addColumn('pools', 'pool_id', 'TEXT')
  addColumn('pools', 'base', 'TEXT')
  addColumn('pools', 'quote', 'TEXT')
  addColumn('pools', 'base_is_token0', 'INTEGER')
  addColumn('swaps', 'price_quote', 'REAL')
  addColumn('ohlcv', 'source', "TEXT NOT NULL DEFAULT 'own'")
  addColumn('pools', 'chain', "TEXT NOT NULL DEFAULT 'elysium'")
  addColumn('swaps', 'chain', "TEXT NOT NULL DEFAULT 'elysium'")
  addColumn('ohlcv', 'chain', "TEXT NOT NULL DEFAULT 'elysium'")
  db.exec('CREATE INDEX IF NOT EXISTS swaps_chain_pool_ts ON swaps (chain, pool, ts)')
  addColumn('pools', 'dec_base', 'INTEGER')
  addColumn('pools', 'dec_quote', 'INTEGER')
  addColumn('pools', 'start_block', 'INTEGER')
  // the wallet that sent each swap's transaction (v4 logs only name the router), filled by the indexer
  addColumn('swaps', 'trader', 'TEXT')
  db.exec('CREATE INDEX IF NOT EXISTS swaps_trader_ts ON swaps (trader, ts)')
  db.exec('CREATE INDEX IF NOT EXISTS swaps_untraded ON swaps (block) WHERE trader IS NULL')
  // a phone signed in from a computer: its label ("iPhone · Safari") and the ref of its own API session (to revoke it)
  addColumn('sessions', 'device', 'TEXT')
  addColumn('sessions', 'api_ref', 'TEXT')
  db.exec('CREATE INDEX IF NOT EXISTS sessions_wallet ON sessions (wallet)')
}
