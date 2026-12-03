"use client";
// Section 3: how today's ten largest positions grew (or shrank) over every filing on record.
import dynamic from "next/dynamic";
import { quarterLabel } from "@/lib/format";
import type { Fund } from "@/lib/types";
import { SectionHeading, Skeleton, Term } from "../ui";

const HistoryChart = dynamic(() => import("./HistoryChart"), {
  ssr: false,
  loading: () => <Skeleton className="h-[360px]" />,
});

export function HistorySection({ fund, q, name }: { fund: Fund | undefined; q: string; name: string }) {
  const h = fund?.history;
  const first = h?.rows[0]?.q;
  const last = h?.rows[h.rows.length - 1]?.q;
  return (
    <section aria-labelledby="history" className="mb-20">
      <SectionHeading
        id="history"
        title="Portfolio over time"
        sub={
          <>
            Weight of the latest <Term term="top-10 weight">top 10</Term> positions in every filing
            {first && last ? <> from {quarterLabel(first)} to {quarterLabel(last)}</> : null}. Everything else is grouped. The dashed line marks {quarterLabel(q)}.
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
