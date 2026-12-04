// The slice of the moves data rendered at build time (app/moves/page.tsx builds it, MovesBoard reads it).
// A plain module with no client code, so the server page can import its constants.
import type { QuarterFile } from "@/lib/types";

/** cards per category (the quarter file carries 40) */
export const MAX = 40;
/** the category the page opens on */
export const DEFAULT_KIND: keyof QuarterFile["moves"] = "new";

/** Latest quarter, default category only. Never put this into useData's cache: it is not the whole file. */
export interface MovesInitial {
  q: string;
  moves: Partial<QuarterFile["moves"]>;
  /** the funds that appear in this quarter's moves, with their original filing date for it */
  funds: Record<string, { name: string; initials: string; filed: string | null }>;
  /** most recent original filing among all tracked funds for q (from the full funds.json) */
  lastFiled: string | null;
}
