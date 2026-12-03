"use client";
// The watchlist: starred funds and stocks, each summarised by what changed in its newest filing.
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { daysBetween } from "@/lib/format";
import { toggleWatch, useQuarter, useReducedMotion, useWatchlist } from "@/lib/state";
import { DataNote, EmptyState, PageHeader, SectionHeading, Skeleton } from "../ui";
import { FundWatchCard, StockWatchCard, type WatchFund } from "./WatchCards";

const noop = () => () => {};
/** false during the static render and hydration, true once the browser (and localStorage) is available */
function useMounted() {
  return useSyncExternalStore(noop, () => true, () => false);
}

const FRESH_DAYS = 14;
const EASE = [0.23, 1, 0.32, 1] as const;

export default function WatchlistView({ funds }: { funds: WatchFund[] }) {
  const wl = useWatchlist();
  const mounted = useMounted();
  const reduced = useReducedMotion();
  const { meta } = useQuarter();
  /** removals from the keyboard happen instantly (no exit motion) */
  const [instant, setInstant] = useState(false);

  const bySlug = new Map(funds.map((f) => [f.slug, f]));
  const asOf = new Date(meta.generatedAt);
  const isFresh = (d: string | null | undefined) => {
    if (!d) return false;
    const n = daysBetween(d, asOf);
    return n >= 0 && n <= FRESH_DAYS;
  };

  const remove = (kind: "funds" | "stocks", id: string, keyboard: boolean) => {
    setInstant(keyboard || reduced);
    toggleWatch(kind, id);
  };

  // newest stars first
  const fundIds = [...wl.funds].reverse();
  const stockIds = [...wl.stocks].reverse();
  const empty = fundIds.length === 0 && stockIds.length === 0;

  // Exiting cards keep their last props, so the exit style is chosen through `custom` at removal time.
  const item = {
    layout: reduced ? false : ("position" as const),
    variants: {
      exit: (inst: boolean) =>
        inst ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, scale: 0.97, transition: { duration: 0.15, ease: EASE } },
    },
    exit: "exit",
    custom: instant,
    transition: { layout: { duration: instant ? 0 : 0.25, ease: EASE } },
  };

  return (
    <div className="page-enter">
      <PageHeader
        title="Your watchlist"
        sub="The funds and stocks you've starred, and what changed in their newest filing. Saved in this browser only."
      />

      <div className="mb-10">
        <DataNote
          quarter={meta.latestQuarter}
          filed={meta.latestFilingDate}
          extra={`each card shows that fund's or stock's newest data; "New filing" = filed within ${FRESH_DAYS} days of the last data update`}
        />
      </div>

      {!mounted ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-[320px]" />
          ))}
        </div>
      ) : empty ? (
        <EmptyState title="Nothing on your watchlist yet">
          Press <span className="font-medium text-text">Watch</span> on any fund or stock page to follow it here. You&apos;ll see what changed
          the moment a new filing lands.
          <span className="mt-5 flex flex-wrap justify-center gap-3">
            <Link href="/funds/" className="press inline-flex h-10 items-center rounded-full bg-accent px-4 text-[14px] font-medium text-on-accent hover:brightness-110">
              Browse funds
            </Link>
            <Link href="/consensus/" className="press inline-flex h-10 items-center rounded-full border border-border px-4 text-[14px] font-medium text-text hover:border-border-strong">
              Open the Consensus Board
            </Link>
          </span>
        </EmptyState>
      ) : (
        <>
          {fundIds.length > 0 && (
            <section aria-labelledby="wl-funds" className="mb-16">
              <SectionHeading
                id="wl-funds"
                title={`Funds (${fundIds.length})`}
                sub="Reported value and the moves in each fund's newest 13F filing."
              />
              <ul className="relative grid gap-4 md:grid-cols-2">
                <AnimatePresence initial={false} mode="popLayout" custom={instant}>
                  {fundIds.map((slug) => {
                    const f = bySlug.get(slug);
                    return (
                      <motion.li key={slug} {...item} className="min-w-0">
                        <FundWatchCard slug={slug} fund={f} fresh={isFresh(f?.f)} onRemove={(kb) => remove("funds", slug, kb)} />
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            </section>
          )}

          {stockIds.length > 0 && (
            <section aria-labelledby="wl-stocks" className="mb-16">
              <SectionHeading id="wl-stocks" title={`Stocks (${stockIds.length})`} sub="How many tracked funds hold each stock, and who bought or sold it last quarter." />
              <ul className="relative grid gap-4 md:grid-cols-2">
                <AnimatePresence initial={false} mode="popLayout" custom={instant}>
                  {stockIds.map((s) => (
                    <motion.li key={s} {...item} className="min-w-0">
                      <StockWatchCard slug={s} funds={bySlug} isFresh={isFresh} onRemove={(kb) => remove("stocks", s, kb)} />
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            </section>
          )}

          <p className="text-[13px] text-muted">
            Add more from{" "}
            <Link href="/funds/" className="font-medium text-text hover:underline hover:underline-offset-4">
              all funds
            </Link>{" "}
            or the{" "}
            <Link href="/consensus/" className="font-medium text-text hover:underline hover:underline-offset-4">
              Consensus Board
            </Link>
            .
          </p>
        </>
      )}
    </div>
  );
}
