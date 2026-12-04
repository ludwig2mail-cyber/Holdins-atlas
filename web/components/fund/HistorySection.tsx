"use client";
// Section 3: how today's ten largest positions grew (or shrank) over every filing on record.
import dynamic from "next/dynamic";
import { pct, quarterLabel } from "@/lib/format";
import type { Fund } from "@/lib/types";
import { SectionHeading, Skeleton, Term } from "../ui";
import { historyStart, historyZoom, shortName } from "./util";

const HistoryChart = dynamic(() => import("./HistoryChart"), {
  ssr: false,
  loading: () => <Skeleton className="h-[360px]" />,
});

export function HistorySection({ fund, q, name }: { fund: Fund | undefined; q: string; name: string }) {
  const raw = fund?.history;
  // The export cuts a tickerless holding's label to 14 characters ("Norwegian Crui"); name it from the latest
  // treemap's filed name instead, shortened on a word boundary ("Norwegian Cruise").
  const lastQ = raw?.rows[raw.rows.length - 1]?.q;
  const full = raw && {
    ...raw,
    labels: raw.labels.map((l, i) => {
      const k = raw.keys[i];
      const n = k.startsWith("CUSIP:") ? fund?.treemaps[lastQ ?? ""]?.find((t) => t.k === k)?.n : undefined;
      return n ? shortName(n) : l;
    }),
  };
  // Crop a long run of leading quarters in which none of today's top 10 was held (Scion turned its book over).
  const start = full ? historyStart(full.rows, q) : 0;
  const h = full && start ? { ...full, rows: full.rows.slice(start) } : full;
  // the crop can stop early (to keep the page's quarter in view), so name the first quarter any of them was actually held
  const firstHeld = start ? full?.rows.find((r) => r.w.some((x) => x > 0))?.q : undefined;
  const first = h?.rows[0]?.q;
  const last = h?.rows[h.rows.length - 1]?.q;
  const zoom = h ? historyZoom(h.rows) : null;
  // the real peak, not the axis maximum it was rounded up to
  const peak = h ? Math.max(0, ...h.rows.map((r) => r.w.reduce((a, b) => a + b, 0))) : 0;
  return (
    <section aria-labelledby="history" className="mb-20">
      <SectionHeading
        id="history"
        title="Portfolio over time"
        sub={
          <>
            Weight of the latest <Term term="top-10 weight">top 10</Term> positions in every filing
            {first && last ? <> from {quarterLabel(first)} to {quarterLabel(last)}</> : null}
            {firstHeld ? <>; none of them was held before {quarterLabel(firstHeld)}</> : null}.{" "}
            {zoom
              ? <>They never added up to more than <span className="num">{pct(peak, 1)}</span> of the portfolio, so the axis is zoomed to them and everything else is left off the chart.</>
              : <>Everything else is grouped.</>}{" "}
            The dashed line marks {quarterLabel(q)}.
          </>
        }
      />
      <div className="rounded-[14px] border border-border bg-surface p-5 sm:p-6">
        {!h ? <Skeleton className="h-[360px]" /> : h.rows.length < 2 ? (
          <div className="flex h-[200px] items-center justify-center text-[13px] text-muted">Only one filing on record so far, so there is no history to chart yet.</div>
        ) : (
          <HistoryChart history={h} markQ={q} name={name} />
        )}
      </div>
    </section>
  );
}
