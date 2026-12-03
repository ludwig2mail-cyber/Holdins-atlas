"use client";
// Stock page body: quarter-aware stats, price + ownership charts, this quarter's buying vs selling and the holder list.
import dynamic from "next/dynamic";
import { useMemo } from "react";
import { useData } from "@/lib/data";
import { date, quarterLabel } from "@/lib/format";
import { useQuarter } from "@/lib/state";
import type { StockFile } from "@/lib/types";
import { Card, DataNote, EmptyState, Label, SectionHeading, Skeleton, Term, cx } from "../ui";
import { countCol, fundsN, moneyCol } from "./format";
import HoldersList, { type Nearest } from "./HoldersList";
import type { FundRef } from "./types";

const PriceChart = dynamic(() => import("./PriceChart"), { ssr: false, loading: () => <Skeleton className="h-[240px] sm:h-[300px]" /> });
const OwnershipChart = dynamic(() => import("./OwnershipChart"), { ssr: false, loading: () => <Skeleton className="absolute inset-0" /> });

export default function StockView({ slug, ticker, name, funds, filed, initial, initialQ }: {
  slug: string; ticker: string | null; name: string; funds: Record<string, FundRef>;
  /** earliest and latest filing date of the funds holding it, per quarter */
  filed: Record<string, [string, string]>;
  /** the file with only initialQ's holders, rendered at build time so the first view needs no fetch */
  initial?: StockFile;
  initialQ?: string;
}) {
  const { quarter, meta, setQuarter } = useQuarter();
  const { data: full, error } = useData<StockFile>(`stock/${slug}.json`);
  const data = full ?? (quarter === initialQ ? initial : undefined);
  const label = ticker ?? name;

  const { row, prev, nearest } = useMemo(() => {
    const own = data?.ownership ?? [];
    const i = own.findIndex((o) => o.q === quarter);
    const row = i >= 0 ? own[i] : null;
    let nearest: Nearest = null;
    if (data && !(row && row.holders > 0)) {
      // the closest quarter that does have holders: the last one before, else the first one after
      const before = own.filter((o) => o.q < quarter && o.holders > 0).at(-1);
      const after = own.find((o) => o.q > quarter && o.holders > 0);
      if (before) nearest = { q: before.q, holders: before.holders, when: "before" };
      else if (after) nearest = { q: after.q, holders: after.holders, when: "after" };
    }
    return { row, prev: i > 0 ? own[i - 1] : null, nearest };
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
      {nearest && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-[14px] border border-border bg-surface px-5 py-4 sm:px-6">
          <p className="text-[14px] text-text">
            No tracked fund held {label} in {quarterLabel(quarter)}.{" "}
            <span className="text-muted">
              {nearest.when === "before" ? "Last" : "First"} reported in {quarterLabel(nearest.q)}, by {fundsN(nearest.holders)}.
            </span>
          </p>
          <button type="button" onClick={() => setQuarter(nearest.q)}
            className="press h-10 shrink-0 rounded-full border border-border px-4 text-[13px] font-medium text-text hover:border-border-strong">
            Go to {quarterLabel(nearest.q)}
          </button>
        </div>
      )}
      <div className="mb-12 mt-4 sm:mb-16">{note}</div>

      {/* 2. Price with quarter-end ownership markers */}
      <section aria-labelledby="price" className="mb-12 sm:mb-16">
        <SectionHeading
          id="price"
          title="Price and fund ownership"
          sub={
            data && data.prices.length === 0
              ? undefined
              : <>Weekly price. Each dot is a quarter end, sized by how many tracked funds owned {label}. Click a dot to jump to that quarter.</>
          }
        />
        {data && data.prices.length === 0 ? (
          <Card className="px-5 py-8 sm:px-6">
            <p className="text-[15px] font-medium text-text">No price history for {label}</p>
            <p className="mt-2 max-w-xl text-[13px] leading-relaxed text-muted">
              We could not match it to a weekly price series. That usually means the company was delisted, merged or renamed.
              The fund ownership below still comes straight from the filings.
            </p>
          </Card>
        ) : (
          <Card className="p-4 sm:p-6">
            {!data ? (
              <Skeleton className="h-[240px] sm:h-[300px]" />
            ) : (
              <PriceChart prices={data.prices} ownership={data.ownership} quarter={quarter} label={label} />
            )}
            <p className="mt-3 text-[12px] text-muted">Adjusted close, Yahoo Finance. Past prices say nothing about future returns.</p>
          </Card>
        )}
      </section>

      {/* 3 + 4. Ownership timeline and this quarter's buying vs selling */}
      <section aria-label="Ownership over time and this quarter's activity" className="mb-12 grid gap-4 sm:mb-16 lg:grid-cols-3">
        <Card className="flex flex-col p-4 sm:p-6 lg:col-span-2">
          <h2 id="own" className="text-[15px] font-semibold tracking-[-0.01em] text-text">Funds holding, by quarter</h2>
          <p className="mt-1 text-[13px] text-muted">Number of tracked funds that reported a position. Click a bar to see that quarter.</p>
          {/* grows with the activity card next to it on desktop, so the row has no dead space */}
          <div className="relative mt-4 min-h-[220px] flex-1">
            {!data ? <Skeleton className="absolute inset-0" /> : <OwnershipChart ownership={data.ownership} quarter={quarter} label={label} />}
          </div>
          <p className="mt-2 text-[12px] text-muted">Share counts are as reported and are not adjusted for stock splits.</p>
        </Card>
        <Card className="flex flex-col p-4 sm:p-6">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-text">What funds did in {quarterLabel(quarter)}</h2>
          <p className="mt-1 text-[13px] text-muted">Funds that bought (new or added) versus sold (trimmed or exited).</p>
          {!data ? <Skeleton className="mt-6 h-[180px]" /> : <Activity row={row} prev={prev} label={label} />}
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
          <HoldersList rows={data.holders[quarter] ?? []} funds={funds} hasPrev={!!prev} label={label} nearest={nearest} />
        )}
        <div className="mt-4">{note}</div>
      </section>
    </>
  );
}

type Own = StockFile["ownership"][number];

function QuarterStats({ loading, row, prev, quarter, filed }: { loading: boolean; row: Own | null; prev: Own | null; quarter: string; filed: number | null }) {
  const none = !row || row.holders === 0;
  // 0 → 0 is not a "change" worth a number: say it was not held in either quarter
  const d = row && prev && !(none && prev.holders === 0) ? row.holders - prev.holders : null;
  const items: { label: React.ReactNode; value: React.ReactNode; sub: React.ReactNode }[] = [
    {
      label: "Funds holding",
      value: row ? row.holders : 0,
      sub: filed ? <>of <span className="num">{filed}</span> tracked funds that filed</> : "tracked funds",
    },
    { label: "Shares held", value: none ? "—" : countCol(row.shares, true), sub: none ? "none reported" : "by all tracked funds" },
    { label: "Total value", value: none ? "—" : moneyCol(row.value, true), sub: `at the end of ${quarterLabel(quarter)}` },
    {
      label: "Holder change",
      value: d == null ? "—" : d > 0 ? `+${d}` : d < 0 ? `−${Math.abs(d)}` : "0",
      sub:
        d == null ? (
          prev ? `not held in ${quarterLabel(prev.q)} either` : "No earlier quarter to compare"
        ) : (
          <span className={cx(d > 0 && "text-buy", d < 0 && "text-sell")}>
            <span aria-hidden className="mr-1 text-[9px]">{d > 0 ? "▲" : d < 0 ? "▼" : "•"}</span>
            {d === 0 ? "Same as" : <><span className="num">{Math.abs(d)}</span> {d > 0 ? "more" : "fewer"} than</>}{" "}
            <span className="whitespace-nowrap">{quarterLabel(prev!.q)}</span>
          </span>
        ),
    },
  ];
  return (
    <section aria-label={`${quarterLabel(quarter)} at a glance`} className="grid grid-cols-2 gap-px overflow-hidden rounded-[14px] border border-border bg-border lg:grid-cols-4">
      {items.map((it, i) => (
        <div key={i} className="bg-surface px-5 py-6 sm:px-6">
          <Label>{it.label}</Label>
          {loading ? (
            <>
              <Skeleton className="mt-3 h-[30px] w-24" />
              <Skeleton className="mt-3 h-3 w-32" />
            </>
          ) : (
            <>
              <div className="fig mt-3 text-[28px] font-medium leading-none tracking-[-0.02em] text-text sm:text-[32px]">{it.value}</div>
              <div className="mt-2 text-[12px] text-muted">{it.sub}</div>
            </>
          )}
        </div>
      ))}
    </section>
  );
}

/** A quiet in-card message (no nested dashed box inside a card). */
function Quiet({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col justify-center py-8">
      <p className="text-[14px] font-medium text-text">{title}</p>
      <p className="mt-1 text-[13px] text-muted">{children}</p>
    </div>
  );
}

/**
 * Buyers vs sellers as one split bar plus the four moves behind it. The verdict only says "Mostly" with a clear
 * two-to-one margin; anything closer is described as leaning, so 2 vs 3 funds is not sold as a stampede.
 */
function Activity({ row, prev, label }: { row: Own | null; prev: Own | null; label: string }) {
  if (!row || !prev) {
    return <Quiet title="Nothing to compare yet">This is the first quarter we have, so there are no buys or sells to count.</Quiet>;
  }
  const total = row.buyers + row.sellers;
  if (total === 0 && row.holders === 0 && prev.holders === 0) {
    return <Quiet title="Not held">No tracked fund held {label} in {quarterLabel(prev.q)} or {quarterLabel(row.q)}, so there were no buys or sells.</Quiet>;
  }
  if (total === 0) {
    return <Quiet title="No changes this quarter">Every tracked holder kept its {label} position the same in {quarterLabel(row.q)}.</Quiet>;
  }
  const share = row.buyers / total;
  const tone = share > 0.5 ? "buy" : share < 0.5 ? "sell" : "hold";
  // one-sided activity says so plainly; "Mostly" needs a two-to-one margin
  const word =
    row.sellers === 0 ? "Only buying"
      : row.buyers === 0 ? "Only selling"
        : share >= 2 / 3 ? "Mostly buying"
      : share > 0.5 ? "More buying than selling"
        : share === 0.5 ? "Evenly split"
          : share > 1 / 3 ? "More selling than buying"
            : "Mostly selling";
  const glyph = { buy: "▲", sell: "▼", hold: "•" }[tone];
  const moves: [string, number][] = [
    ["New positions", row.new],
    ["Added to", Math.max(0, row.buyers - row.new)],
    ["Trimmed", Math.max(0, row.sellers - row.exits)],
    ["Sold out", row.exits],
  ];
  return (
    <div className="mt-6 flex flex-1 flex-col">
      <div className={cx("flex items-center gap-2 text-[20px] font-semibold leading-tight tracking-[-0.015em]", { buy: "text-buy", sell: "text-sell", hold: "text-text" }[tone])}>
        <span aria-hidden className="text-[12px]">{glyph}</span>
        {word}
      </div>
      <p className="mt-1 text-[13px] text-muted">
        <span className="num">{total}</span> tracked fund{total === 1 ? "" : "s"} changed {total === 1 ? "its" : "their"} {label} position.
      </p>

      <div className="mt-5 flex h-2 gap-[3px]" role="img" aria-label={`${row.buyers} bought, ${row.sellers} sold`}>
        {row.buyers > 0 && <span className="h-full rounded-full bg-buy" style={{ flexGrow: row.buyers }} />}
        {row.sellers > 0 && <span className="h-full rounded-full bg-sell" style={{ flexGrow: row.sellers }} />}
      </div>
      <div className="num mt-2 flex justify-between text-[13px]">
        <span className={row.buyers ? "text-buy" : "text-muted"}><span aria-hidden className="mr-1 text-[10px]">▲</span>{row.buyers} bought</span>
        <span className={row.sellers ? "text-sell" : "text-muted"}>{row.sellers} sold<span aria-hidden className="ml-1 text-[10px]">▼</span></span>
      </div>

      <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-border pt-5">
        {moves.map(([k, v]) => (
          <div key={k}>
            <dt className="text-[12px] text-muted">{k}</dt>
            <dd className="num mt-1 text-[17px] font-medium text-text">{v}</dd>
          </div>
        ))}
      </dl>

      <p className="mt-auto pt-6 text-[12px] leading-relaxed text-muted">A count of what funds did, not a forecast or a recommendation.</p>
    </div>
  );
}
