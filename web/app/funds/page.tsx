import type { Metadata } from "next";
import FundsIndex, { type FundCard } from "@/components/fund/FundsIndex";
import { getFunds, readData } from "@/lib/server-data";
import type { Fund } from "@/lib/types";
import { shortName } from "@/components/fund/util";

export const metadata: Metadata = {
  title: "Funds",
  description: "Every hedge fund and investor tracked by Holdings Atlas: portfolio size, top holdings and concentration, quarter by quarter, from SEC Form 13F filings.",
};

export default function FundsPage() {
  // Slim per-quarter summaries built at export time: [stock value, filed date, top-10 weight, positions, top 3 [label, is ticker]].
  const cards: FundCard[] = getFunds().map((e) => {
    const f = readData<Fund>(`fund/${e.slug}.json`);
    const q: FundCard["q"] = {};
    for (const x of f.quarters) {
      q[x.q] = [x.stockValue, x.filedAt, x.top10, x.n, (f.treemaps[x.q] ?? []).slice(0, 3).map((t) => [t.t ?? shortName(t.n), !!t.t] as [string, boolean])];
    }
    return { slug: e.slug, name: e.name, manager: e.manager, style: e.style, initials: e.initials, q };
  });
  return <FundsIndex cards={cards} />;
}
