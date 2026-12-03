"use client";
// Stock page body: quarter-aware stats, price + ownership charts, sentiment and the holder list.
import dynamic from "next/dynamic";
import { useMemo } from "react";
import { useData } from "@/lib/data";
import { count, date, money, quarterLabel } from "@/lib/format";
import { useQuarter } from "@/lib/state";
import type { StockFile } from "@/lib/types";
import { Card, DataNote, EmptyState, Label, SectionHeading, Skeleton, Term, cx } from "../ui";
import HoldersList from "./HoldersList";
import type { FundRef } from "./types";

const PriceChart = dynamic(() => import("./PriceChart"), { ssr: false, loading: () => <Skeleton className="h-[240px] sm:h-[300px]" /> });
const OwnershipChart = dynamic(() => import("./OwnershipChart"), { ssr: false, loading: () => <Skeleton className="h-[220px]" /> });
const SentimentGauge = dynamic(() => import("./SentimentGauge"), { ssr: false, loading: () => <Skeleton className="mx-auto h-[132px] w-[220px]" /> });

export default function StockView({ slug, ticker, name, funds, filed }: {
  slug: string; ticker: string | null; name: string; funds: Record<string, FundRef>;
  /** earliest and latest filing date of the funds holding it, per quarter */
  filed: Record<string, [string, string]>;
}) {
  const { quarter, meta } = useQuarter();
  const { data, error } = useData<StockFile>(`stock/${slug}.json`);
  const label = ticker ?? name;

  const { row, prev } = useMemo(() => {
    const own = data?.ownership ?? [];
    const i = own.findIndex((o) => o.q === quarter);
    return { row: i >= 0 ? own[i] : null, prev: i > 0 ? own[i - 1] : null };
  }, [data, quarter]);

  const info = meta.quarterInfo[quarter];
  const range = filed[quarter];
  const note = (
    <DataNote
      quarter={quarter}
      extra={
        <>
          {range ? (
            <>holders filed {range[0] === range[1] ? date(range[0]) : <>{date(range[0])} to {date(range[1])}</>}</>
          ) : (
            "no tracked holder filed"
          )}
          {info ? <> · <Term term="filing deadline">filing deadline</Term> {date(info.deadline)}</> : null}
        </>
      }
    />
  );

  if (error && !data) {
    return <EmptyState title="We couldn’t load this stock">The data file for {label} is missing. Try another stock from search.</EmptyState>;
  }

  return (
    <>
      <QuarterStats loading={!data} row={row} prev={prev} quarter={quarter} filed={info?.filed ?? null} />
      <div className="mb-16 mt-4">{note}</div>

      {/* 2. Price with quarter-end ownership markers */}
      <section aria-labelledby="price" className="mb-16">
        <SectionHeading
          id="price"
          title="Price and fund ownership"
          sub={<>Weekly price. Each dot is a quarter end, sized by how many tracked funds owned {label}. Click a dot to jump to that quarter.</>}
        />
        <Card className="p-4 sm:p-6">
          {!data ? (
            <Skeleton className="h-[240px] sm:h-[300px]" />
          ) : data.prices.length === 0 ? (
            <EmptyState title="No price history yet">We don’t have weekly prices for {label}. Fund ownership below still comes straight from the filings.</EmptyState>
          ) : (
            <PriceChart prices={data.prices} ownership={data.ownership} quarter={quarter} label={label} />
          )}
          <p className="mt-3 text-[12px] text-muted">Adjusted close, Yahoo Finance. Past prices say nothing about future returns.</p>
        </Card>
      </section>

      {/* 3 + 4. Ownership timeline and this quarter's sentiment */}
      <section aria-label="Ownership over time and this quarter's activity" className="mb-16 grid gap-4 lg:grid-cols-3">
        <Card className="p-4 sm:p-6 lg:col-span-2">
          <h2 id="own" className="text-[15px] font-semibold tracking-[-0.01em] text-text">Funds holding, by quarter</h2>
          <p className="mt-1 text-[13px] text-muted">Number of tracked funds that reported a position. Click a bar to see that quarter.</p>
          <div className="mt-4">
            {!data ? <Skeleton className="h-[220px]" /> : <OwnershipChart ownership={data.ownership} quarter={quarter} label={label} />}
          </div>
          <p className="mt-2 text-[12px] text-muted">Share counts are as reported and are not adjusted for stock splits.</p>
        </Card>
        <Card className="flex flex-col p-4 sm:p-6">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-text">What funds did in {quarterLabel(quarter)}</h2>
          <p className="mt-1 text-[13px] text-muted">Funds that bought (new or added) versus sold (trimmed or exited).</p>
          {!data ? <Skeleton className="mt-6 h-[200px]" /> : <Sentiment row={row} prev={prev} label={label} />}
        </Card>
      </section>

      {/* 5. Who owns it */}
      <section aria-labelledby="owners">
        <SectionHeading id="owners" title="Who owns it" sub={<>Tracked funds holding {label} at the end of {quarterLabel(quarter)}, and what they changed.</>} />
        {!data ? (
          <Card className="divide-y divide-border">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="px-5 py-4"><Skeleton className="h-6" /></div>
            ))}
          </Card>
        ) : (
          <HoldersList rows={data.holders[quarter] ?? []} funds={funds} hasPrev={!!prev} />
        )}
        <div className="mt-4">{note}</div>
      </section>
    </>
  );
}

type Own = StockFile["ownership"][number];

function QuarterStats({ loading, row, prev, quarter, filed }: { loading: boolean; row: Own | null; prev: Own | null; quarter: string; filed: number | null }) {
  const d = row && prev ? row.holders - prev.holders : null;
  const items: { label: React.ReactNode; value: React.ReactNode; sub: React.ReactNode }[] = [
    {
      label: "Funds holding",
      value: row ? row.holders : 0,
      sub: filed ? <>of <span className="num">{filed}</span> tracked funds that filed</> : "tracked funds",
    },
    { label: "Shares held", value: row ? count(row.shares) : "—", sub: "by all tracked funds" },
    { label: "Total value", value: row ? money(row.value) : "—", sub: `at the end of ${quarterLabel(quarter)}` },
    {
      label: "Change in holders",
      value: d == null ? "—" : d > 0 ? `+${d}` : d < 0 ? `−${Math.abs(d)}` : "0",
      sub:
        d == null ? (
          "No earlier quarter to compare"
        ) : (
          <span className={cx(d > 0 && "text-buy", d < 0 && "text-sell")}>
            <span aria-hidden className="mr-1 text-[9px]">{d > 0 ? "▲" : d < 0 ? "▼" : "•"}</span>
            {d === 0 ? "Same as" : <><span className="num">{Math.abs(d)}</span> {d > 0 ? "more" : "fewer"} than</>} {quarterLabel(prev!.q)}
          </span>
        ),
    },
  ];
  return (
    <section aria-label={`${quarterLabel(quarter)} at a glance`} className="grid grid-cols-2 gap-px overflow-hidden rounded-[14px] border border-border bg-border lg:grid-cols-4">
      {items.map((it, i) => (
        <div key={i} className="bg-bg px-5 py-6 sm:px-6">
          <Label>{it.label}</Label>
          {loading ? (
            <>
              <Skeleton className="mt-3 h-[30px] w-24" />
              <Skeleton className="mt-3 h-3 w-32" />
            </>
          ) : (
            <>
              <div className="num mt-3 text-[28px] font-medium leading-none tracking-[-0.02em] text-text sm:text-[32px]">{it.value}</div>
              <div className="mt-2 text-[12px] text-muted">{it.sub}</div>
            </>
          )}
        </div>
      ))}
    </section>
  );
}

function Sentiment({ row, prev, label }: { row: Own | null; prev: Own | null; label: string }) {
  if (!row || !prev) {
    return (
      <div className="mt-6 flex flex-1 items-center">
        <EmptyState title="Nothing to compare yet">This is the first quarter we have, so there are no buys or sells to count.</EmptyState>
      </div>
    );
  }
  const total = row.buyers + row.sellers;
  if (total === 0) {
    return (
      <div className="mt-6 flex flex-1 items-center">
        <EmptyState title="No changes this quarter">No tracked fund bought or sold {label} in {quarterLabel(row.q)}.</EmptyState>
      </div>
    );
  }
  const score = row.buyers / total;
  const tone = score >= 0.6 ? "buy" : score <= 0.4 ? "sell" : "hold";
  const word = { buy: "Mostly buying", sell: "Mostly selling", hold: "Mixed" }[tone];
  const glyph = { buy: "▲", sell: "▼", hold: "•" }[tone];
  return (
    <div className="mt-4 flex flex-1 flex-col items-center text-center">
      <SentimentGauge score={score} tone={tone} label={`${word}: ${row.buyers} funds bought and ${row.sellers} sold ${label} in ${quarterLabel(row.q)}`} />
      <div className={cx("-mt-6 text-[20px] font-semibold tracking-[-0.015em]", { buy: "text-buy", sell: "text-sell", hold: "text-text" }[tone])}>
        <span aria-hidden className="mr-1.5 text-[12px] align-middle">{glyph}</span>
        {word}
      </div>
      <div className="num mt-1 text-[14px] text-muted">
        {row.buyers} bought · {row.sellers} sold
      </div>
      {(row.new > 0 || row.exits > 0) && (
        <div className="num mt-1 text-[12px] text-muted">
          {row.new} new position{row.new === 1 ? "" : "s"} · {row.exits} full exit{row.exits === 1 ? "" : "s"}
        </div>
      )}
      <p className="mt-auto pt-6 text-[12px] leading-relaxed text-muted">
        A count of what funds did, not a forecast or a recommendation.
      </p>
    </div>
  );
}
