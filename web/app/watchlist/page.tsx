import type { Metadata } from "next";
import WatchlistView from "@/components/watchlist/WatchlistView";
import type { WatchFund } from "@/components/watchlist/WatchCards";
import { getFunds, readData } from "@/lib/server-data";
import type { Fund } from "@/lib/types";

export const metadata: Metadata = {
  title: "Your watchlist",
  description: "The hedge funds and stocks you follow on Holdings Atlas, with what changed in each newest SEC Form 13F filing.",
};

export default function WatchlistPage() {
  // A slim summary per fund (newest quarter only); per-filing details load client-side for starred items.
  const funds: WatchFund[] = getFunds().map((f) => {
    const qs = Object.keys(f.q).sort();
    const i = qs.indexOf(f.latestQuarter);
    const cur = f.q[f.latestQuarter];
    const pq = i > 0 ? qs[i - 1] : null;
    // The headline is the stock portfolio, as on the fund page; the index's `v` also counts option notional.
    const byQ = new Map(readData<Fund>(`fund/${f.slug}.json`).quarters.map((x) => [x.q, x.stockValue]));
    return {
      slug: f.slug,
      name: f.name,
      manager: f.manager,
      style: f.style,
      initials: f.initials,
      lq: f.latestQuarter,
      v: cur?.v ?? 0,
      sv: byQ.get(f.latestQuarter) ?? cur?.v ?? 0,
      n: cur?.n ?? 0,
      f: cur?.f ?? "",
      pq,
      psv: pq ? (byQ.get(pq) ?? null) : null,
    };
  });
  return <WatchlistView funds={funds} />;
}
