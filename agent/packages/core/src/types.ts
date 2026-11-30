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
