"use client";
// Section 6: where the money sits by sector, next to the S&P 500.
import dynamic from "next/dynamic";
import { date, quarterLabel } from "@/lib/format";
import { useQuarter } from "@/lib/state";
import { EmptyState, SectionHeading, Skeleton, Term } from "../ui";

const SectorChart = dynamic(() => import("./SectorChart"), { ssr: false, loading: () => <Skeleton className="h-[420px]" /> });

export function SectorMix({ sectors, loading, q }: { sectors: Record<string, number> | undefined; loading: boolean; q: string }) {
  const { meta } = useQuarter();
  const spx = meta.sp500Sectors;
  const n = new Set([...Object.keys(sectors ?? {}), ...Object.keys(spx?.weights ?? {})]).size;
  return (
    <section aria-labelledby="sectors" className="mb-20">
      <SectionHeading
        id="sectors"
        title="Sector mix"
        sub={<>Share of the stock portfolio in each sector in {quarterLabel(q)}{spx ? ", next to the S&P 500" : ""}.</>}
        right={
          <ul className="flex gap-4 text-[12px] text-muted" aria-label="Chart key">
            <li className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rounded-[3px] bg-accent" />This fund</li>
            {spx && <li className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rounded-[3px]" style={{ background: "color-mix(in srgb, var(--muted) 72%, var(--surface))" }} />S&amp;P 500</li>}
          </ul>
        }
      />
      <div className="rounded-[14px] border border-border bg-surface p-5 sm:p-6">
        {loading ? (
          <Skeleton className="h-[420px]" />
        ) : !sectors || !Object.keys(sectors).length ? (
          <EmptyState title="No sector data for this quarter" />
        ) : (
          <SectorChart fund={sectors} spx={spx?.weights ?? null} height={Math.max(220, n * 34 + 16)} />
        )}
      </div>
      <p className="mt-3 text-[12px] text-muted">
        Sectors from SEC SIC codes; S&amp;P 500 from <Term term="SPY">SPY</Term>&apos;s N-PORT filing
        {spx ? <> (holdings as of {date(spx.period)}, used for every quarter)</> : null}. &ldquo;Unclassified&rdquo; means no sector is on record for that holding yet.
      </p>
    </section>
  );
}
