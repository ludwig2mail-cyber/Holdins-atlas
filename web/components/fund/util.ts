// Small pure helpers for the fund views (no React).
import { quarterLabel } from "@/lib/format";

/** Short display label: ticker if we have one, otherwise the issuer name. */
export function secLabel(x: { t: string | null; n: string }, max = 22): string {
  if (x.t) return x.t;
  return x.n.length > max ? `${x.n.slice(0, max - 1).trimEnd()}…` : x.n;
}

export interface Resolved {
  /** quarter actually shown */
  q: string;
  /** true when the fund filed for the requested quarter */
  exact: boolean;
  /** human sentence explaining a fallback, null when exact */
  note: string | null;
}

/** The fund's filing for `want`, or the nearest earlier one (or its first, if `want` predates its records). */
export function resolveQuarter(filed: string[], want: string, name: string): Resolved {
  if (!filed.length) return { q: want, exact: false, note: null };
  if (filed.includes(want)) return { q: want, exact: true, note: null };
  const earlier = filed.filter((q) => q < want);
  if (earlier.length) {
    const q = earlier[earlier.length - 1];
    return { q, exact: false, note: `${name} has no 13F on record for ${quarterLabel(want)}. Showing ${quarterLabel(q)}, its nearest earlier filing.` };
  }
  const q = filed[0];
  return { q, exact: false, note: `Our records for ${name} start in ${quarterLabel(q)}, so that quarter is shown instead of ${quarterLabel(want)}.` };
}

/** Share (0..1) of `others` strictly below `v`. */
export function shareBelow(v: number, others: number[]): number {
  if (!others.length) return 0;
  return others.filter((o) => o < v).length / others.length;
}

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function edgarUrl(cik: number): string {
  return `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${String(cik).padStart(10, "0")}&type=13F-HR`;
}

/** "2-for-1 split", "1-for-4 reverse split", or a plain adjustment factor. */
export function splitText(f: number): string {
  const r = (x: number) => Math.abs(x - Math.round(x)) < 0.01;
  if (f >= 1 && r(f)) return `${Math.round(f)}-for-1 split`;
  if (f < 1 && r(1 / f)) return `1-for-${Math.round(1 / f)} reverse split`;
  return `share adjustment ×${f.toFixed(3).replace(/\.?0+$/, "")}`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
}

/**
 * Percent with a fixed number of decimals, for columns and legends where values sit side by side
 * ("3.0%" next to "3.7%", never "3%"). Tiny non-zero values read "<0.1%" instead of a misleading "0.0%".
 */
export function pctFixed(v: number | null | undefined, digits = 1): string {
  if (v == null || !isFinite(v)) return "—";
  const floor = 0.5 * 10 ** -digits;
  if (v > 0 && v * 100 < floor) return `<${(10 ** -digits).toFixed(digits)}%`;
  return `${(v * 100).toFixed(digits)}%`.replace("-", "−");
}

/**
 * For diversified funds the top 10 are a thin sliver of a 0–100% axis. When they never reach 60% of the portfolio,
 * the history chart zooms its axis to the top 10 and leaves "everything else" off the stack (still in legend and tooltip).
 * Returns the axis maximum when zoomed, or null for the full 0–100% view.
 */
export function historyZoom(rows: { w: number[] }[]): number | null {
  const peak = Math.max(0, ...rows.map((r) => r.w.reduce((a, b) => a + b, 0)));
  if (peak >= 0.6 || peak <= 0) return null;
  const steps = [0.02, 0.04, 0.06, 0.08, 0.1, 0.12, 0.16, 0.2, 0.24, 0.3, 0.4, 0.5, 0.6];
  return steps.find((s) => s >= peak * 1.04) ?? 0.6;
}

/**
 * Money for columns: always one decimal below 100 ("$4.0B" next to "$1.3B", never "$4B"), so figures line up.
 * Headline figures keep the shorter `money()`.
 */
export function moneyFixed(v: number | null | undefined): string {
  if (v == null || !isFinite(v)) return "—";
  const a = Math.abs(v);
  const sign = v < 0 ? "−" : "";
  const units: [number, string][] = [[1e12, "T"], [1e9, "B"], [1e6, "M"], [1e3, "K"]];
  for (const [d, s] of units) if (a >= d) return `${sign}$${(a / d).toFixed(a / d >= 100 ? 0 : 1)}${s}`;
  return `${sign}$${a.toFixed(0)}`;
}

/**
 * Index of the first history row worth drawing. When none of today's top 10 was held for a long stretch at the start
 * (a fund that turned its whole book over), those empty quarters are cropped, keeping one empty quarter so the rise
 * reads, and never cropping past `keepQ`. Returns 0 when there is nothing to crop.
 */
export function historyStart(rows: { q: string; w: number[] }[], keepQ?: string): number {
  const first = rows.findIndex((r) => r.w.some((x) => x > 0));
  if (first < 0) return 0;
  let start = Math.max(0, first - 1);
  const keep = keepQ ? rows.findIndex((r) => r.q === keepQ) : -1;
  if (keep >= 0) start = Math.min(start, keep);
  return start >= 4 ? start : 0;
}

/**
 * pctFixed for figures that can land exactly on a bound: "100%" and "0%" read as whole numbers ("100.0%" looks
 * like a rounding artefact), everything else keeps its fixed decimals.
 */
export function pctTidy(v: number | null | undefined, digits = 1): string {
  if (v === 0) return "0%";
  if (v != null && Math.abs(v - 1) < 1e-9) return "100%";
  // 99.96% must not round up to a whole book ("100.0%" beside a real "100%")
  if (v != null && v < 1 && (v * 100).toFixed(digits) === (100).toFixed(digits)) return `>${(100 - 10 ** -digits).toFixed(digits)}%`;
  return pctFixed(v, digits);
}

/** Whole percent for a coverage share, except that a share short of complete never reads "100%" ("99.8%" instead). */
export function pctCover(v: number | null | undefined): string {
  if (v == null || !isFinite(v)) return "—";
  return v < 1 && Math.round(v * 100) === 100 ? pctTidy(v) : `${Math.round(v * 100)}%`;
}

// Trailing words of a filed issuer name that say nothing about the company (legal form and filing abbreviations).
const LEGAL = new Set([
  "inc", "in", "corp", "cor", "co", "company", "ltd", "limited", "plc", "pl", "pub", "lp", "l", "p", "llc", "del", "md",
  "hldgs", "hldngs", "hldg", "holdings", "holding", "holdi", "group", "grp", "sa", "ag", "nv", "n", "v", "ab", "se", "&", "the",
  "intl", "international",
]);

/**
 * Short label for a tickerless issuer, for tiles and chart legends: legal form dropped, then the first two words if
 * they fit ("Dish Network Corp" -> "Dish Network", "Western Digital Corp" -> "Western Digital"),
 * otherwise the first word ("Seagate Technology Hldngs Pl" -> "Seagate"). The full filed name stays in tooltips and titles.
 */
export function shortName(n: string, max = 16): string {
  const w = n.split(/\s+/).filter(Boolean);
  while (w.length > 1 && LEGAL.has(w[w.length - 1].toLowerCase().replace(/[.,]/g, ""))) w.pop();
  const two = w.slice(0, 2).join(" ");
  return two.length <= max ? two : w[0].slice(0, max);
}
