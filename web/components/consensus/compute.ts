// Client-side recomputation of the consensus rows under the board's filters.
// Every figure is derived from the exported rows (data/quarter/{q}.json); nothing is invented.
import { useSyncExternalStore } from "react";
import type { ConsensusRow, FundIndexEntry, Style } from "@/lib/types";

export interface Filters {
  /** empty = every style */
  styles: Style[];
  minFunds: number;
  /** "" = every sector */
  sector: string;
  newOnly: boolean;
  excludeEtf: boolean;
}

export const DEFAULT_FILTERS: Filters = { styles: [], minFunds: 2, sector: "", newOnly: false, excludeEtf: true };
export const MIN_FUNDS = 2;
export const MAX_FUNDS = 10;
/** The table renders this many rows at a time ("Show more" adds another page). */
export const TABLE_PAGE = 50;
/** The bubble chart plots at most this many stocks (the broadest under the current filters); fewer on phones. */
export const CHART_MAX = 150;
export const CHART_MAX_PHONE = 60;
/** Below this many whole buyer-count groups, the chart fills up to its cap from the next group by $ added. */
const CHART_MIN = 20;

/** What the bubble chart plots. `cut` is the buyer count of a group that is only partly plotted (null when every
 *  plotted column is complete); `from` is the smallest buyer count plotted. */
export interface ChartCut { plotted: Derived[]; cut: number | null; from: number }

/** The broadest rows, in whole buyer-count columns where possible, so no column on the chart silently shows only
 *  part of its stocks. Rows are ranked by buyers then $ added, so a partial column keeps its largest $ added. */
export function chartCut(rows: Derived[], cap: number): ChartCut {
  if (rows.length <= cap) return { plotted: rows, cut: null, from: rows.at(-1)?.buyers ?? 0 };
  let whole = 0;
  for (let i = 0; i < rows.length && i <= cap; i++) {
    if (i === rows.length - 1 || rows[i + 1].buyers !== rows[i].buyers) {
      if (i + 1 > cap) break;
      whole = i + 1;
    }
  }
  if (whole >= CHART_MIN) return { plotted: rows.slice(0, whole), cut: null, from: rows[whole - 1].buyers };
  const plotted = rows.slice(0, cap);
  const last = plotted[plotted.length - 1].buyers;
  return { plotted, cut: rows[cap].buyers === last ? last : null, from: last };
}

const PHONE = "(max-width: 639px)";
/** True below the `sm` breakpoint. The server render (and first client render) assume a wide screen. */
export function usePhone(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(PHONE);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(PHONE).matches,
    () => false,
  );
}

export type Buyer = ConsensusRow["by"][number];
export type Seller = ConsensusRow["sb"][number];

/** A consensus row after filtering its buyer / seller lists. */
export interface Derived {
  k: string; t: string | null; s: string | null; n: string; sec: string; etf: boolean;
  buyers: number; newBuyers: number; added: number; holders: number; sellers: number;
  /** false when a style filter had to count sellers from a shortened `sb` list (the count is then a floor) */
  sellersExact: boolean;
  by: Buyer[]; sb: Seller[];
  /** rank under the current filters (1 = broadest agreement) */
  rank: number;
}

export type FundInfo = Pick<FundIndexEntry, "slug" | "name" | "style" | "initials">;

// The quarter file holds every stock with 2+ buyers (thousands of rows), so this runs over the full set.
// It stays a single linear pass plus one sort; callers memoise it per (quarter, filters).
export function derive(rows: ConsensusRow[], funds: Map<string, FundInfo>, f: Filters): Derived[] {
  const styleSet = f.styles.length ? new Set<Style>(f.styles) : null;
  const okFund = (slug: string) => {
    const st = funds.get(slug)?.style;
    return !styleSet || (st !== undefined && styleSet.has(st));
  };
  const recount = styleSet !== null || f.newOnly;
  const out: Omit<Derived, "rank">[] = [];
  for (const r of rows) {
    if (f.excludeEtf && r.etf) continue;
    if (f.sector && r.sec !== f.sector) continue;
    // Unfiltered, the exported totals are exact. Filtered, buyers are recounted from the full `by` list.
    if (!recount && r.buyers < f.minFunds) continue;
    let by = styleSet ? r.by.filter((b) => okFund(b.f)) : r.by;
    if (f.newOnly) by = by.filter((b) => b.c === "NEW");
    if (recount && by.length < f.minFunds) continue;
    // `sb` lists every seller in the current export; if a later export shortens it for the long tail, a
    // style-filtered seller count from it is only a lower bound, and sellersExact says so.
    const sb = styleSet ? r.sb.filter((b) => okFund(b.f)) : r.sb;
    const sbComplete = r.sb.length >= r.sellers;
    out.push({
      k: r.k, t: r.t, s: r.s, n: r.n, sec: r.sec, etf: r.etf,
      buyers: recount ? by.length : r.buyers,
      newBuyers: recount ? by.reduce((a, b) => a + (b.c === "NEW" ? 1 : 0), 0) : r.newBuyers,
      added: recount ? by.reduce((a, b) => a + (b.vd ?? 0), 0) : r.added,
      holders: r.holders,
      sellers: styleSet ? sb.length : r.sellers,
      sellersExact: !styleSet || sbComplete,
      by, sb,
    });
  }
  out.sort((a, b) => b.buyers - a.buyers || b.added - a.added);
  return out.map((r, i) => ({ ...r, rank: i + 1 }));
}

/** Exact whole-number count with thousands separators ("3,816"). */
export function int(n: number): string {
  return n.toLocaleString("en-US");
}

/** Ticker if known, otherwise the issuer name (data is preliminary; some tickers are missing). */
export function label(r: { t: string | null; n: string }, max = 14): string {
  if (r.t) return r.t;
  return r.n.length > max ? `${r.n.slice(0, max - 1).trimEnd()}…` : r.n;
}

/** Deterministic jitter in [-amp, amp] from the security key, so bubbles stay put between renders. */
export function jitter(key: string, amp = 0.26): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (((h >>> 0) % 1000) / 999 - 0.5) * 2 * amp;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
}
