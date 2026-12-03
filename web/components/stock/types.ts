import type { Style } from "@/lib/types";

/** The bits of funds.json a stock page needs, resolved at build time. */
export interface FundRef {
  name: string;
  style: Style;
  initials: string;
}
