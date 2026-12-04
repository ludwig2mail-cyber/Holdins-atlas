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
          extra={
            !mounted || empty
              ? undefined
              : `each card uses its own newest filing; "New filing" = filed in the ${FRESH_DAYS} days before the last data update`
          }
        />
      </div>

      {!mounted || empty ? (
        // The static HTML already holds the empty state (the common first visit), so it paints at once and stays the
        // same DOM once localStorage is read; a reader with starred items sees a skeleton instead (WATCHLIST_SCRIPT).
        <div>
          {!mounted && <Skeleton className="wl-skel h-[328px] sm:h-[256px]" />}
          <div className={mounted ? undefined : "wl-empty"}>
            <EmptyState title="Nothing on your watchlist yet">
              Press{" "}
              <span className="mx-0.5 inline-flex h-6 items-center gap-1.5 rounded-full border border-border px-2 align-middle text-[12px] font-medium text-text">
                <svg width="11" height="11" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.2">
                  <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.8z" strokeLinejoin="round" />
                </svg>
                Watch
              </span>{" "}
              on any fund or stock page to follow it here. Each card shows what changed in the newest 13F filing, and flags filings that
              just came in.
              <span className="mt-6 flex flex-col items-stretch gap-3 sm:flex-row sm:justify-center">
                <Link href="/funds/" className="press inline-flex h-10 items-center justify-center rounded-full bg-accent px-4 text-[14px] font-medium text-on-accent hover:brightness-110">
                  Browse funds
                </Link>
                <Link href="/consensus/" className="press inline-flex h-10 items-center justify-center rounded-full border border-border px-4 text-[14px] font-medium text-text hover:border-border-strong">
                  Open the Consensus Board
                </Link>
              </span>
            </EmptyState>
          </div>
        </div>
      ) : (
        <>
          {fundIds.length > 0 && (
            <section aria-labelledby="wl-funds" className="mb-16">
              <SectionHeading
                id="wl-funds"
                title={`Funds (${fundIds.length})`}
                sub="Stock portfolio value and the moves in each fund's newest 13F filing."
              />
              <ul className="relative grid gap-4 md:grid-cols-2">
                <AnimatePresence initial={false} mode="popLayout" custom={instant}>
                  {fundIds.map((slug) => {
                    const f = bySlug.get(slug);
                    return (
                      <motion.li key={slug} {...item} className="min-w-0">
                        <FundWatchCard slug={slug} fund={f} fresh={isFresh(f?.f)} latestQuarter={meta.latestQuarter} onRemove={(kb) => remove("funds", slug, kb)} />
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

          <p className="border-t border-border pt-6 text-[13px] text-muted">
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
