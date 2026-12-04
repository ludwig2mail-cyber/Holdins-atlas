// Pure helpers for the Copycat Scorecard and Battles: sorting keys, curve alignment, axis scaling, label spreading.
import type { Fund, Metrics, ScoreRow, ScoreStatus } from "@/lib/types";

export type Method = "equal" | "value";
export const METHOD_LABEL: Record<Method, string> = { equal: "Equal-weighted", value: "Value-weighted" };
export type Curve = [string, number, number][];

/** Growth of this much money is what every chart and figure shows. */
export const START_CASH = 10_000;

// ---------------- scored or not ----------------
/** The method's rules, mirrored from pipeline/atlas/scorecard.py so the copy on screen matches the numbers. */
export const COVERAGE_MIN = 0.8;
export const SCORABLE_MIN = 0.6;

/** A fund is ranked only if the pipeline scored it (older exports have no flag: then having metrics is enough). */
export function isScored(r: ScoreRow): boolean {
  return r.scored !== false && !!(r.equal || r.value);
}

/** Split rows into the ranked leaderboard and the quiet "not scored" group. */
export function splitScored(rows: ScoreRow[]): { scored: ScoreRow[]; unscored: ScoreRow[] } {
  const scored: ScoreRow[] = [];
  const unscored: ScoreRow[] = [];
  for (const r of rows) (isScored(r) ? scored : unscored).push(r);
  unscored.sort((a, b) => a.name.localeCompare(b.name));
  return { scored, unscored };
}

/** The score status of a fund file (scoreStatus), falling back to what the metrics carry. */
export function statusOfFund(f: Fund | undefined): ScoreStatus | null {
  if (!f) return null;
  const st = (f as Fund & { scoreStatus?: ScoreStatus | null }).scoreStatus;
  if (st) return st;
  const m = f.score?.equal?.metrics ?? f.score?.value?.metrics;
  if (!m) return null;
  return {
    scored: m.scored !== false,
    reason: m.reason ?? null,
    coverage: m.coverage ?? null,
    scorablePeriods: m.scorable_periods ?? m.periods,
    periods: m.total_periods ?? m.periods,
  };
}

/** "Only 2 of 35 filings had …" — the pipeline's reason as a sentence. */
export function reasonText(reason: string | null | undefined): string {
  const r = (reason ?? "").trim().replace(/^only 0 of (\d+) filings/i, "none of the $1 filings");
  if (!r) return "Not enough of its largest holdings had a price on the days the copy would have bought them.";
  return r[0].toUpperCase() + r.slice(1) + (/[.!?]$/.test(r) ? "" : ".");
}

/** Filings a fund needs to be copyable to be ranked (the pipeline checks scorable / total >= SCORABLE_MIN). */
export function neededPeriods(periods: number): number {
  return Math.ceil(periods * SCORABLE_MIN - 1e-9);
}

/** True when a fund is unscored because too few filings could be priced (the usual case), not for another reason. */
export function shortOfPrices(s: { scorablePeriods?: number; periods?: number } | null | undefined): boolean {
  return !!s && !!s.periods && (s.scorablePeriods ?? 0) < neededPeriods(s.periods);
}

/** Filings the copycat could not follow (it sat in cash instead). */
export function cashPeriods(s: { scorablePeriods?: number; periods?: number } | null | undefined): number {
  return s && s.periods != null && s.scorablePeriods != null ? Math.max(0, s.periods - s.scorablePeriods) : 0;
}

export function curveOf(f: Fund | undefined, m: Method): Curve | null {
  const c = f?.score?.[m]?.curve;
  return c && c.length >= 2 ? c : null;
}

/** "$27,431" — full dollars for tooltips. */
export function dollars(v: number): string {
  return `$${Math.round(v).toLocaleString("en-US")}`;
}
/** "$20K" — compact dollars for axis ticks (round steps, so the trailing ".0" is dropped). */
export function kDollars(v: number): string {
  if (Math.abs(v) >= 1e6) return `$${(v / 1e6).toFixed(2).replace(/\.?0+$/, "")}M`;
  if (Math.abs(v) >= 1e3) return `$${(v / 1e3).toFixed(v >= 1e5 ? 0 : 1).replace(/\.0$/, "")}K`;
  return `$${Math.round(v)}`;
}
/** "$20.0K" — line-end values keep their decimal, so "$20.0K" sits beside "$31.4K", never "$20K". */
export function endDollars(v: number): string {
  if (Math.abs(v) >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  if (Math.abs(v) >= 1e3) return `$${(v / 1e3).toFixed(v >= 1e5 ? 0 : 1)}K`;
  return `$${Math.round(v)}`;
}

/**
 * Price coverage as a whole percent, except that a share short of complete never reads "100%" (that would claim
 * every top-10 stock had a price on every copy date): it gets one decimal, "99.8%", or ">99.9%". Same rule as the
 * fund page's copycat section, so a fund's coverage reads the same on both pages.
 */
export function coveragePct(v: number | null | undefined): string {
  if (v == null || !isFinite(v)) return "—";
  const r = Math.round(v * 100);
  if (r < 100 || v >= 1) return `${r}%`;
  const d = (v * 100).toFixed(1);
  return d === "100.0" ? ">99.9%" : `${d}%`;
}

/** True when an excess return rounds to 0.0 pts: shown level with SPY, not as a red "▼ 0.0". */
export function isLevel(v: number | null | undefined): boolean {
  return v != null && Math.abs(v) < 0.0005;
}

/**
 * Uncopyable filings that came before the copy's first trade: the copy simply starts later, so they are not
 * time in cash and leave no flat stretch in the chart. Each filing is bought the trading day after it was filed,
 * so every filing dated before the curve's start, except the one bought on it, is one of these.
 */
export function leadingSkipped(f: Fund | undefined, start: string | undefined): number | null {
  if (!f?.quarters?.length || !start) return null;
  const before = f.quarters.filter((q) => q.filedAt && q.filedAt < start).length;
  return Math.max(0, before - 1);
}

/** Weeks a rebased line sits perfectly flat (cash) in runs of 3+ weeks; shorter runs are market holidays. */
export function flatWeeks(rows: [number, number][]): number {
  let total = 0, run = 0;
  for (let i = 1; i <= rows.length; i++) {
    if (i < rows.length && rows[i][1] === rows[i - 1][1]) run++;
    else {
      if (run >= 3) total += run;
      run = 0;
    }
  }
  return total;
}
/** Time-axis label: the year at January ticks only, so half-year ticks never print the same year twice. */
export function yearTick(v: number): string {
  const d = new Date(v);
  return d.getMonth() === 0 && d.getDate() === 1 ? String(d.getFullYear()) : "";
}

/** Percent with a fixed number of decimals ("−34.0%", never "−34%"), so a column of figures lines up. */
export function fixedPct(v: number | null | undefined, digits = 1): string {
  if (v == null || !isFinite(v)) return "—";
  const s = `${Math.abs(v * 100).toFixed(digits)}%`;
  return v < 0 && Number(s.slice(0, -1)) !== 0 ? `−${s}` : s;
}

/** A difference of two rates in percentage points: "+15.9 pts", "−0.8 pts". */
export function pts(v: number | null | undefined): string {
  if (v == null || !isFinite(v)) return "—";
  const a = Math.abs(v * 100).toFixed(1);
  return `${v > 0 && a !== "0.0" ? "+" : v < 0 && a !== "0.0" ? "−" : ""}${a} pts`;
}

/** "×2.85" */
export function multiple(v: number): string {
  return `×${v.toFixed(2)}`;
}

// ---------------- leaderboard sorting ----------------
export type SortKey = "cagr" | "excess" | "total" | "mdd" | "vol" | "hit";
export const SORT_LABEL: Record<SortKey, string> = {
  cagr: "CAGR",
  excess: "Excess vs SPY",
  total: "Total return",
  mdd: "Max drawdown",
  vol: "Volatility",
  hit: "Hit rate",
};
/** Which direction counts as "best first" when a column is first clicked. */
export const BEST_DESC: Record<SortKey, boolean> = { cagr: true, excess: true, total: true, mdd: true, vol: false, hit: true };

export function excessOf(m: Metrics | null | undefined): number | null {
  return m && m.cagr != null && m.spy_cagr != null ? m.cagr - m.spy_cagr : null;
}

export function metricValue(m: Metrics | null | undefined, k: SortKey): number | null {
  if (!m) return null;
  switch (k) {
    case "cagr": return m.cagr;
    case "excess": return excessOf(m);
    case "total": return m.total_return;
    case "mdd": return m.max_drawdown; // negative: closer to zero is better
    case "vol": return m.volatility;
    case "hit": return m.hit_rate;
  }
}

export function sortRows(rows: ScoreRow[], method: Method, key: SortKey, desc: boolean): ScoreRow[] {
  return [...rows].sort((a, b) => {
    const x = metricValue(a[method], key);
    const y = metricValue(b[method], key);
    if (x == null && y == null) return a.name.localeCompare(b.name);
    if (x == null) return 1; // missing values always last
    if (y == null) return -1;
    return desc ? y - x : x - y;
  });
}

/** The best scored copycat by CAGR (never an unscored fund). */
export function bestByCagr(rows: ScoreRow[], method: Method): ScoreRow | undefined {
  return sortRows(rows.filter(isScored), method, "cagr", true)[0];
}

// ---------------- axis scaling ----------------
/** Nice, round y-axis bounds so the chart and our label maths agree on the pixel mapping. */
export function niceRange(lo: number, hi: number, ticks = 4): { min: number; max: number; step: number } {
  const span = Math.max(hi - lo, 1e-9);
  const raw = span / ticks;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= raw) ?? 10 * mag;
  return { min: Math.floor(lo / step) * step, max: Math.ceil(hi / step) * step, step };
}

/**
 * Direct labels at the line ends must never collide. Given each label's value, the axis range and the
 * plot height in px, return a vertical pixel offset per label (positive = down) so labels sit >= gap apart.
 */
export function spreadLabels(values: number[], min: number, max: number, plotH: number, gap: number): number[] {
  const ys = values.map((v) => plotH * (1 - (v - min) / (max - min || 1)));
  const order = ys.map((y, i) => [y, i] as const).sort((a, b) => a[0] - b[0]);
  const placed: number[] = [];
  for (let j = 0; j < order.length; j++) {
    const y = order[j][0];
    placed.push(j === 0 ? y : Math.max(y, placed[j - 1] + gap));
  }
  // if pushed below the plot, slide the whole stack back up
  const overflow = placed[placed.length - 1] - plotH;
  if (overflow > 0) for (let j = 0; j < placed.length; j++) placed[j] -= overflow;
  for (let j = 1; j < placed.length; j++) if (placed[j] < placed[j - 1] + gap) placed[j] = placed[j - 1] + gap;
  const out = new Array<number>(values.length).fill(0);
  order.forEach(([y, i], j) => (out[i] = placed[j] - y));
  return out;
}

// ---------------- battles ----------------
export interface Matchup {
  start: string;
  end: string;
  years: number;
  /** [timestamp ms, growth of $1] — all three start at exactly 1 on `start` */
  a: [number, number][];
  b: [number, number][];
  spy: [number, number][];
  final: { a: number; b: number; spy: number };
  cagr: { a: number; b: number; spy: number };
  mdd: { a: number; b: number; spy: number };
}

const ts = (d: string) => Date.parse(d + "T00:00:00Z");

/** Linear interpolation of column `col` at time t (curve is ascending by date). */
function valueAt(rows: [number, number][], t: number): number {
  if (t <= rows[0][0]) return rows[0][1];
  for (let i = 1; i < rows.length; i++) {
    if (rows[i][0] >= t) {
      const [t0, v0] = rows[i - 1];
      const [t1, v1] = rows[i];
      return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0 || 1);
    }
  }
  return rows[rows.length - 1][1];
}

/** Rebase a series to 1 at time s, keeping only points after s. */
function rebase(rows: [number, number][], s: number): [number, number][] {
  const base = valueAt(rows, s);
  return [[s, 1] as [number, number], ...rows.filter((r) => r[0] > s).map((r) => [r[0], r[1] / base] as [number, number])];
}

function maxDrawdown(rows: [number, number][]): number {
  let peak = -Infinity;
  let worst = 0;
  for (const [, v] of rows) {
    peak = Math.max(peak, v);
    worst = Math.min(worst, v / peak - 1);
  }
  return worst;
}

/** Align two copycat curves on the later of their start dates and rebase both (and SPY) to 1 there. */
export function alignMatchup(ca: Curve, cb: Curve): Matchup {
  const ra = ca.map((r) => [ts(r[0]), r[1]] as [number, number]);
  const rb = cb.map((r) => [ts(r[0]), r[1]] as [number, number]);
  const later = ra[0][0] >= rb[0][0] ? ca : cb;
  const s = Math.max(ra[0][0], rb[0][0]);
  const spyRaw = later.map((r) => [ts(r[0]), r[2]] as [number, number]);
  const a = rebase(ra, s);
  const b = rebase(rb, s);
  const spy = rebase(spyRaw, s);
  const endT = Math.min(a[a.length - 1][0], b[b.length - 1][0], spy[spy.length - 1][0]);
  const clip = (r: [number, number][]) => r.filter((p) => p[0] <= endT);
  const A = clip(a), B = clip(b), S = clip(spy);
  const years = (endT - s) / (365.25 * 86_400_000);
  const fin = (r: [number, number][]) => r[r.length - 1][1];
  const cg = (v: number) => (years > 0 ? v ** (1 / years) - 1 : 0);
  const final = { a: fin(A), b: fin(B), spy: fin(S) };
  return {
    start: new Date(s).toISOString().slice(0, 10),
    end: new Date(endT).toISOString().slice(0, 10),
    years,
    a: A,
    b: B,
    spy: S,
    final,
    cagr: { a: cg(final.a), b: cg(final.b), spy: cg(final.spy) },
    mdd: { a: maxDrawdown(A), b: maxDrawdown(B), spy: maxDrawdown(S) },
  };
}

/** Points revealed up to time t, plus an interpolated point exactly at t so lines grow smoothly. */
export function revealUntil(rows: [number, number][], t: number): [number, number][] {
  if (t >= rows[rows.length - 1][0]) return rows;
  let lo = 0, hi = rows.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (rows[mid][0] <= t) lo = mid;
    else hi = mid - 1;
  }
  const out = rows.slice(0, lo + 1);
  const next = rows[lo + 1];
  if (next && t > rows[lo][0]) {
    const [t0, v0] = rows[lo];
    out.push([t, v0 + ((next[1] - v0) * (t - t0)) / (next[0] - t0)]);
  }
  return out;
}

/** Total return with thousands separators: "+1,024%". */
export function totalPct(v: number | null | undefined): string {
  if (v == null || !isFinite(v)) return "—";
  const s = `${Math.abs(v * 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}%`;
  return v > 0 ? `+${s}` : v < 0 ? `−${s}` : s;
}

// Generic suffixes add length, not meaning, at a line end: "Tiger Global Management" reads as "Tiger Global".
const SUFFIX = /\s+(management|capital|asset|investments?|group|partners|associates|advisors|holdings|trust|corp|company|lp|llc|inc\.?|co\.?|&)$/i;
export function shortName(s: string, max = 19): string {
  let out = s.trim();
  for (let i = 0; i < 4; i++) {
    const next = out.replace(SUFFIX, "");
    if (next === out || !next.includes(" ") && next.length < 4) break;
    out = next;
  }
  return out.length > max ? out.slice(0, max - 1).trimEnd() + "…" : out;
}
