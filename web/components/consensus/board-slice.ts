// The build-time slice of the latest quarter's board: the page renders its default view from it, so the lead
// sentence, chart and first table page are in the HTML instead of waiting for the full (~2 MB) consensus file.
// No React here: the server page builds the slice and the client board reads it.
import type { ConsensusRow } from "@/lib/types";
import { CHART_MAX, CHART_MAX_PHONE, DEFAULT_FILTERS, TABLE_PAGE, TABLE_PAGE_PHONE } from "./limits";

/** A board row without its buyer and seller lists (only an opened row, the network and tooltips show those). */
export type HeadRow = Omit<ConsensusRow, "by" | "sb">;

export interface BoardSlice {
  q: string;
  /** the first rows of the default view, in board order */
  rows: HeadRow[];
  /** rows in the full board (before filters, ETFs included) */
  all: number;
  /** every sector in the full board */
  sectors: string[];
  /** default-view rows of the full board per buyer count (index = funds buying) */
  counts: number[];
}

// chartCut reads one row past its cap to tell a whole buyer-count column from a cut one, so with this many rows
// the chart, the first table page and the lead come out exactly as from the full board.
const HEAD = Math.max(CHART_MAX, CHART_MAX_PHONE, TABLE_PAGE, TABLE_PAGE_PHONE) + 1;

/** Rows derive() keeps under DEFAULT_FILTERS (no style or new-only filter there, so no buyer recount). */
function inDefaultView(r: ConsensusRow): boolean {
  const f = DEFAULT_FILTERS;
  return !(f.excludeEtf && r.etf) && !(f.sector && r.sec !== f.sector) && r.buyers >= f.minFunds;
}

function head(r: ConsensusRow): HeadRow {
  return { k: r.k, t: r.t, s: r.s, n: r.n, sec: r.sec, etf: r.etf, buyers: r.buyers, newBuyers: r.newBuyers,
    sellers: r.sellers, holders: r.holders, added: r.added, sold: r.sold };
}

export function boardSlice(q: string, board: ConsensusRow[]): BoardSlice {
  const view = board.filter(inDefaultView);
  const counts: number[] = [];
  for (const r of view) counts[r.buyers] = (counts[r.buyers] ?? 0) + 1;
  return {
    q,
    rows: view.slice(0, HEAD).map(head),
    all: board.length,
    sectors: [...new Set(board.map((r) => r.sec))],
    counts: Array.from(counts, (n) => n ?? 0),
  };
}

/** The slice as board rows for derive(); their (unknown) buyer and seller lists are left empty. */
export function sliceRows(s: BoardSlice): ConsensusRow[] {
  return s.rows.map((r) => ({ ...r, by: [], sb: [] }));
}
