import type { Metadata } from "next";
import WatchlistView from "@/components/watchlist/WatchlistView";
import type { WatchFund } from "@/components/watchlist/WatchCards";
import { getFunds } from "@/lib/server-data";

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
    return {
      slug: f.slug,
      name: f.name,
      manager: f.manager,
      style: f.style,
      initials: f.initials,
      lq: f.latestQuarter,
      v: cur?.v ?? 0,
      n: cur?.n ?? 0,
      f: cur?.f ?? "",
      pq,
      pv: pq ? f.q[pq].v : null,
    };
  });
  return <WatchlistView funds={funds} />;
}
