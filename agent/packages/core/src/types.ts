/** Every adapter call returns this shape. `complete: false` means "do not trust as full truth". */
export interface SourceResult<T> {
  data: T | null;
  fetchedAt: string; // ISO-8601 UTC
  source: string;
  complete: boolean;
  error?: string;
  /** chain block every read was pinned to (decimal string); absent for offchain APIs that cannot be re-read at a block */
  atBlock?: string;
}

export interface MarketData {
  symbol: string | null;
  name: string | null;
  pairAddress: string | null;
  priceUsd: number | null;
  mcUsd: number;
  liqUsd: number;
  /** null = the source did not report it (never coerced to 0: a missing field is not "no trading") */
  vol6hUsd: number | null;
  vol24hUsd: number | null;
  tx24h: number | null;
  buys24h: number | null;
  sells24h: number | null;
  uniqueWallets24h: number | null;
  pairCreatedAt: string | null; // ISO UTC
  /** pool id (Uniswap v4: 32-byte id) as the source reported it; a hint, checked onchain by the pool source */
  poolId?: string | null;
  quoteAddress?: string | null;
  /** price in quote-token units, as the source reported it */
  priceNative?: number | null;
  /** set when the values were read from the pool onchain: every block they came from, so anyone can re-read them */
  onchain?: OnchainMarketProvenance;
  /** the offchain answer for the same pool, kept for comparison only (never scored when onchain data exists) */
  check?: { source: string; mcUsd: number; liqUsd: number; vol24hUsd: number | null; priceUsd: number | null } | null;
}

export interface OnchainMarketProvenance {
  chain: string;
  manager: string;
  poolId: string;
  currency0: string;
  currency1: string;
  tokenIsCurrency0: boolean;
  /** price, in-range liquidity and supply were read at this block */
  atBlock: string;
  /** Swap logs counted for 24h and 6h volume, trades, buys and sells (inclusive) */
  window24h: { fromBlock: string; toBlock: string };
  window6h: { fromBlock: string; toBlock: string };
  /** pool Initialize block (age); null when it was not found in the searched range */
  createdBlock: string | null;
  sqrtPriceX96: string;
  liquidity: string;
  totalSupply: string;
  /** all values in quote-token units; ratios (liq/mc, vol/mc, buys/sells) need nothing else */
  quote: { mc: number; liq: number; vol24h: number; vol6h: number; price: number };
  /** quote → USD for the absolute thresholds only (liquidity under $3,000); offchain, named here */
  quoteUsd: number;
  quoteUsdSource: string;
  /** liquidity is the in-range (virtual) reserves at the current price, the depth a trade meets right now */
  liquidityBasis: 'in-range virtual reserves';
}

export interface HolderData {
  /** share of supply held by the 10 largest holders, excluding pool / LP / burn addresses */
  top10Share: number;
  devShare: number | null;
  holderCount: number;
  holderCount24hAgo: number | null;
  /** true when reconstructed (e.g. from Transfer logs) rather than read from an index */
  approximate?: boolean;
}

export interface EarlyBuy {
  wallet: string;
  amountUsd: number;
  fundingSource: string | null;
}

export interface EarlyBuyerData {
  buys: EarlyBuy[]; // first <= 50 buys, oldest first
}

export interface FundingData {
  wallet: string;
  fundedBy: string | null;
}

export interface ContractFlags {
  honeypot: boolean | null;
  sellFails: boolean | null;
  lpLocked: boolean | null;
}

export interface LaunchMeta {
  createdAt: string | null;
  devAddress: string | null;
  launchpad: string | null;
}

/** Pluggable data source. Unsupported methods return `complete: false` with `data: null`. */
export type SourceMethod = 'getMarket' | 'getHolders' | 'getEarlyBuyers' | 'getFundingSource' | 'getContractFlags' | 'getLaunchMeta';

export interface DataSource {
  readonly name: string;
  /** methods this adapter can actually answer; others are skipped instead of counted as failures */
  readonly supports?: readonly SourceMethod[];
  getMarket(address: string): Promise<SourceResult<MarketData>>;
  getHolders(address: string, ctx?: { pairAddress?: string | null; devAddress?: string | null }): Promise<SourceResult<HolderData>>;
  getEarlyBuyers(address: string, ctx?: { pairAddress?: string | null }): Promise<SourceResult<EarlyBuyerData>>;
  getFundingSource(wallet: string): Promise<SourceResult<FundingData>>;
  getContractFlags(address: string): Promise<SourceResult<ContractFlags>>;
  getLaunchMeta(address: string): Promise<SourceResult<LaunchMeta>>;
}

export interface SourceStatus {
  name: string;
  method: string;
  fetchedAt: string;
  complete: boolean;
  error?: string;
  atBlock?: string;
}

/** Everything the engine needs. Built by `collectInputs`, or loaded from a fixture. */
export interface TokenInputs {
  address: string;
  now: string; // ISO UTC, the evaluation instant
  market: MarketData | null;
  marketFetchedAt: string | null;
  holders: HolderData | null;
  earlyBuyers: EarlyBuyerData | null;
  contract: ContractFlags | null;
  launch: LaunchMeta | null;
  /** coefficient of variation of trade sizes (std/mean); null when unknown */
  sizeVariance: number | null;
  sources: SourceStatus[];
  synthetic?: boolean;
}

/** UNRATED (engine 1.3.0+): too little data to label; the score is provisional, read it with coverage and scoreRange */
export type Label = 'HEALTHY' | 'WATCH' | 'DECAYING' | 'COLLAPSING' | 'DEAD' | 'UNRATED';

export type Flag =
  | 'PUMP_EXHAUSTED'
  | 'MC_COLLAPSED'
  | 'THIN'
  | 'INSIDER_HEAVY'
  | 'WASH_SUSPECT'
  | 'BUNDLED'
  | 'FRESH'
  | 'LOW_CONFIDENCE';

export interface BreakdownRow {
  signal: string;
  raw: number | null;
  score: number | null;
  weight: number;
  effectiveWeight: number;
  contribution: number;
  status: 'ok' | 'unavailable';
}

export interface OverrideHit {
  rule: string;
  effect: string;
}

export interface Rating {
  address: string;
  symbol: string | null;
  score: number | null;
  baseScore: number | null;
  label: Label | null;
  confidence: number;
  flags: Flag[];
  breakdown: BreakdownRow[];
  overrides: OverrideHit[];
  lpLocked: boolean | null;
  missingSignals: string[];
  /** how much of the engine actually spoke: signals with data, out of all, and the share of total weight they carry */
  coverage: { signals: number; of: number; weight: number };
  /**
   * The base score if every dropped signal had been included at its worst (0) or best (100), with the original weights.
   * A 92 on six signals and a 92 on nine are different: the range says how far the dropped ones could have moved it.
   */
  scoreRange: { low: number; high: number } | null;
  engineVersion: string;
  evaluatedAt: string;
}
