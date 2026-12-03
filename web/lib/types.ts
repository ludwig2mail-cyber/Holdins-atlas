// Shapes of the precomputed JSON in /public/data (written by pipeline/atlas/export.py).
// Short keys keep the files small: k=security key, t=ticker, s=stock page slug, n=name,
// v=value USD, w=weight (0..1, stocks only), c=change type, sh=shares, dsh=share delta.

export type Style = "value" | "activist" | "macro" | "quant" | "growth" | "multi-strategy";
export type ChangeType = "NEW" | "ADD" | "TRIM" | "EXIT" | "HOLD";

export interface Meta {
  generatedAt: string;
  latestQuarter: string;
  quarters: string[]; // ascending
  quarterInfo: Record<string, { periodEnd: string; deadline: string; filed: number }>;
  fundsTracked: number;
  totalValueLatest: number;
  filedLatest: number;
  latestFilingDate: string | null;
  sp500Sectors: { source: string; period: string; weights: Record<string, number> } | null;
  stocks: number;
  sources: Record<string, string>;
}

export interface Metrics {
  total_return: number;
  cagr: number | null;
  max_drawdown: number;
  volatility: number;
  hit_rate: number | null;
  periods: number;
  years: number;
  spy_cagr: number | null;
  spy_total_return: number;
  spy_max_drawdown: number;
  spy_volatility: number;
  start: string;
  end: string;
  /** average share of each filing's top-10 value that had a price on the copy date (0..1) */
  coverage?: number | null;
  /** filings whose top 10 was at least 80% priced on the copy date (the others sit in cash) */
  scorable_periods?: number;
  total_periods?: number;
  scored?: boolean;
  reason?: string | null;
}

export interface FundIndexEntry {
  slug: string;
  name: string;
  manager: string;
  style: Style;
  description: string;
  cik: number;
  initials: string;
  latestQuarter: string;
  /** per quarter: v=total value, n=#stock positions, f=first filed date, t10=top-10 weight, to=turnover */
  q: Record<string, { v: number; n: number; f: string; t10: number; to: number | null }>;
  top: string[];
  score: { equal?: Metrics; value?: Metrics } | null;
}

export interface Tile {
  k: string;
  t: string | null;
  s: string | null;
  n: string;
  w: number;
  v: number;
  c: ChangeType | null;
}

export interface FundQuarter {
  q: string;
  period: string;
  filedAt: string;
  lastFiledAt: string;
  value: number;
  stockValue: number;
  n: number;
  nOptions: number;
  top10: number;
  turnover: number | null;
  cik: number;
  accessions: string[];
}

export interface Fund {
  slug: string;
  name: string;
  manager: string;
  style: Style;
  description: string;
  cik: number;
  ciks: number[];
  initials: string;
  quarters: FundQuarter[];
  treemaps: Record<string, Tile[]>; // top 30 per quarter
  history: { keys: string[]; labels: string[]; rows: { q: string; w: number[]; other: number }[] };
  sectors: Record<string, Record<string, number>>;
  /** curve rows: [date, portfolio, SPY], both start at 1 */
  score: { equal?: { metrics: Metrics; curve: [string, number, number][] }; value?: { metrics: Metrics; curve: [string, number, number][] } } | null;
}

export interface Holding {
  k: string; t: string | null; s: string | null; n: string; cl: string; sec: string | null;
  sh: number; st: "SH" | "PRN"; v: number; w: number; c: ChangeType | null; dsh: number | null; pct: number | null;
}
export interface OptionPos { k: string; t: string | null; s: string | null; n: string; pc: "Put" | "Call"; sh: number; v: number }
export interface Move {
  k: string; t: string | null; s: string | null; n: string; sb: number; sa: number; dsh: number;
  pct: number | null; vd: number; wb: number; wa: number; split: number | null;
}
export interface FundQuarterDetail {
  q: string;
  holdings: Holding[];
  holdingsTotal: number;
  options: OptionPos[];
  optionsTotal: number;
  moves: Record<"NEW" | "ADD" | "TRIM" | "EXIT", Move[]>;
  moveCounts: Record<ChangeType, number> | null; // null = no previous quarter to compare
}

export interface ConsensusRow {
  k: string; t: string | null; s: string | null; n: string; sec: string;
  /** index fund / ETF rather than an operating company */
  etf: boolean;
  buyers: number; newBuyers: number; sellers: number; holders: number; added: number; sold: number;
  by: { f: string; c: "NEW" | "ADD"; vd: number; wa: number }[];
  sb: { f: string; c: "TRIM" | "EXIT"; vd: number }[];
}
export interface QuarterMove {
  f: string; k: string; t: string | null; s: string | null; n: string; etf: boolean; c: ChangeType;
  vd: number; va: number; wb: number; wa: number; pct: number | null; text: string;
}
export interface QuarterFile {
  q: string;
  periodEnd: string;
  deadline: string;
  filed: number;
  totalValue: number;
  /** the 12 broadest non-ETF consensus rows; the full board (>= 2 buyers, ranked) is consensus/{q}.json */
  consensusTop: ConsensusRow[];
  /** stocks only (ETFs excluded) */
  mostBought: ConsensusRow | null;
  mostSold: ConsensusRow | null;
  moves: { new: QuarterMove[]; exits: QuarterMove[]; adds: QuarterMove[]; cuts: QuarterMove[] };
}

export interface StockFile {
  slug: string; t: string; n: string; sector: string | null; industry: string | null; cusips: string[]; type: string | null;
  prices: [string, number][]; // weekly adjusted close
  ownership: { q: string; holders: number; shares: number; value: number; buyers: number; sellers: number; new: number; exits: number }[];
  holders: Record<string, { f: string; sh: number; v: number; w: number; c: ChangeType | null; dsh: number | null }[]>;
}

export interface SearchIndex {
  funds: { slug: string; name: string; manager: string; style: Style }[];
  stocks: { s: string; t: string; n: string; h: number }[];
}

export interface LatestFiling {
  f: string; name: string; q: string; filedAt: string; form: string; amend: string | null; v: number; url: string;
}

/** Whether a fund's copycat could be scored at all (scorecard.json rows and each fund file's scoreStatus). */
export interface ScoreStatus {
  scored: boolean;
  /** plain-English reason when unscored, e.g. "only 2 of 35 filings had at least 80% of their top-10 value priced on the copy date" */
  reason: string | null;
  /** average share of each filing's top-10 value that had a price on the copy date (0..1) */
  coverage: number | null;
  /** filings whose top 10 was at least 80% priced on the copy date */
  scorablePeriods: number;
  /** all filings the copycat could have followed */
  periods: number;
}

export interface ScoreRow extends Partial<ScoreStatus> {
  slug: string; name: string; style: Style; initials: string;
  /** null when the fund is unscored */
  equal?: Metrics | null;
  value?: Metrics | null;
}

export interface GameRound { slug: string; q: string; tiles: { t: string | null; n: string; w: number }[] }
