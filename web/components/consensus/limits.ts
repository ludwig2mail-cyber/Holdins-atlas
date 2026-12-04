// The board's default filters and display limits. No React here, so the server page can size the build-time slice
// (board-slice.ts) from the same numbers the client uses; compute.ts re-exports all of it.
import type { Style } from "@/lib/types";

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
/** Phones show each row as a card, so they page in smaller steps. */
export const TABLE_PAGE_PHONE = 20;
/** The bubble chart plots at most this many stocks (the broadest under the current filters); fewer on phones. */
export const CHART_MAX = 150;
export const CHART_MAX_PHONE = 60;
