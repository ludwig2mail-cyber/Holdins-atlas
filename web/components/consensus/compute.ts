// Client-side recomputation of the consensus rows under the board's filters.
// Every figure is derived from the exported rows (data/quarter/{q}.json); nothing is invented.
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

export type Buyer = ConsensusRow["by"][number];
export type Seller = ConsensusRow["sb"][number];

/** A consensus row after filtering its buyer / seller lists. */
export interface Derived {
  k: string; t: string | null; s: string | null; n: string; sec: string; etf: boolean;
  buyers: number; newBuyers: number; added: number; holders: number; sellers: number;
  by: Buyer[]; sb: Seller[];
  /** rank under the current filters (1 = broadest agreement) */
  rank: number;
}

export type FundInfo = Pick<FundIndexEntry, "slug" | "name" | "style" | "initials">;

export function derive(rows: ConsensusRow[], funds: Map<string, FundInfo>, f: Filters): Derived[] {
  const styleSet = f.styles.length ? new Set<Style>(f.styles) : null;
  const okFund = (slug: string) => !styleSet || (funds.has(slug) && styleSet.has(funds.get(slug)!.style));
  const out: Omit<Derived, "rank">[] = [];
  for (const r of rows) {
    if (f.excludeEtf && r.etf) continue;
    if (f.sector && r.sec !== f.sector) continue;
    let by = styleSet ? r.by.filter((b) => okFund(b.f)) : r.by;
    if (f.newOnly) by = by.filter((b) => b.c === "NEW");
    if (by.length < f.minFunds) continue;
    const sb = styleSet ? r.sb.filter((b) => okFund(b.f)) : r.sb;
    out.push({
      k: r.k, t: r.t, s: r.s, n: r.n, sec: r.sec, etf: r.etf,
      buyers: by.length,
      newBuyers: by.reduce((a, b) => a + (b.c === "NEW" ? 1 : 0), 0),
      added: by.reduce((a, b) => a + (b.vd ?? 0), 0),
      holders: r.holders,
      // sb is capped at 12 names in the export; without a style filter the exact count is known
      sellers: styleSet ? sb.length : r.sellers,
      by, sb,
    });
  }
  out.sort((a, b) => b.buyers - a.buyers || b.added - a.added);
  return out.map((r, i) => ({ ...r, rank: i + 1 }));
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
