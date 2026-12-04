"use client";
// Copycat Scorecard: one featured equity curve (summary first), then the full leaderboard (details).
import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { useData } from "@/lib/data";
import { date, pct } from "@/lib/format";
import { useReducedMotion } from "@/lib/state";
import type { Fund, Metrics, ScoreRow } from "@/lib/types";
import { Card, EmptyState, Label, Skeleton, StyleTag, Term, cx } from "../ui";
import { FundSelect, HonestyNote, MethodToggle, setMethod, useMethod } from "./controls";
import Leaderboard from "./Leaderboard";
import { ScoreTerm } from "./ScoreTerm";
import { COVERAGE_MIN, SCORABLE_MIN, START_CASH, bestByCagr, coveragePct, fixedPct, cashPeriods, isLevel, leadingSkipped, curveOf, dollars, excessOf, isScored, neededPeriods, reasonText, shortOfPrices } from "./util";

const ScoreCurveChart = dynamic(() => import("./ScoreCurveChart"), {
  ssr: false,
  loading: () => <Skeleton className="h-[280px] w-full sm:h-[340px]" />,
});

function Tile({ label, value, sub }: { label: React.ReactNode; value: React.ReactNode; sub: React.ReactNode }) {
  return (
    <div className="bg-surface px-4 py-5 sm:px-5">
      <Label className="[&_button]:[text-transform:inherit]">{label}</Label>
      <div className="fig mt-3 text-[24px] font-medium leading-none tracking-[-0.02em] text-text sm:text-[28px]">{value}</div>
      <div className="mt-2 text-[12px] text-muted">{sub}</div>
    </div>
  );
}

function Tiles({ m }: { m: Metrics }) {
  const ex = excessOf(m);
  const wins = m.hit_rate != null ? Math.round(m.hit_rate * m.periods) : null;
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[12px] border border-border bg-border lg:grid-cols-4">
      <Tile
        label={<Term term="CAGR">CAGR</Term>}
        value={fixedPct(m.cagr)}
        sub={
          ex == null ? <>SPY <span className="num">{fixedPct(m.spy_cagr)}</span></> : isLevel(ex) ? (
            <>
              {/* within 0.05 pts: no red "▼ 0.0 pts behind" for a copy that matched SPY */}
              <span className="block whitespace-nowrap lg:inline">Level with SPY</span>
              <span className="hidden lg:inline"> · </span>
              <span className="whitespace-nowrap">SPY <span className="num">{fixedPct(m.spy_cagr)}</span></span>
            </>
          ) : (
            <>
              <span className={cx("num block whitespace-nowrap lg:inline", ex >= 0 ? "text-buy" : "text-sell")}>
                <span aria-hidden className="mr-1 text-[9px]">{ex >= 0 ? "▲" : "▼"}</span>
                {(Math.abs(ex) * 100).toFixed(1)} pts {ex >= 0 ? "ahead" : "behind"}
              </span>
              <span className="hidden lg:inline"> · </span>
              <span className="whitespace-nowrap">SPY <span className="num">{fixedPct(m.spy_cagr)}</span></span>
            </>
          )
        }
      />
      <Tile
        label={<><span className="max-sm:hidden">Max </span><Term term="drawdown">drawdown</Term></>}
        value={fixedPct(m.max_drawdown)}
        sub={<>SPY <span className="num">{fixedPct(m.spy_max_drawdown)}</span></>}
      />
      <Tile
        label={<Term term="volatility">Volatility</Term>}
        value={fixedPct(m.volatility)}
        sub={<>SPY <span className="num">{fixedPct(m.spy_volatility)}</span><span className="max-sm:hidden"> · per year</span></>}
      />
      <Tile
        label={<Term term="hit rate">Hit rate</Term>}
        value={fixedPct(m.hit_rate, 0)}
        sub={wins != null ? <>Beat SPY in <span className="num">{wins}</span> of <span className="num">{m.periods}</span> copied periods</> : "—"}
      />
    </div>
  );
}

/**
 * "Price coverage 81% · 21 of 35 filings copied: 6 unpriced before the copy starts, 8 in cash". Filings before the
 * first copyable one only delay the start (no flat stretch); only the later ones are time in cash. `lead` is null
 * until the fund file is loaded, and then the split is left out rather than guessed.
 */
function CoverageLine({ row, m, lead }: { row: ScoreRow; m: Metrics; lead: number | null }) {
  const cov = row.coverage ?? m.coverage ?? null;
  const total = row.periods ?? m.total_periods;
  const copied = row.scorablePeriods ?? m.scorable_periods ?? m.periods;
  const skipped = cashPeriods({ scorablePeriods: copied, periods: total });
  const before = lead == null ? 0 : Math.min(lead, skipped);
  const cash = lead == null ? 0 : skipped - before;
  if (cov == null && total == null) return null;
  return (
    <p className="mt-1 text-[13px] text-muted">
      {cov != null && (
        <>
          <ScoreTerm term="price coverage">Price coverage</ScoreTerm> <span className="num text-text">{coveragePct(cov)}</span>
        </>
      )}
      {cov != null && total != null && " · "}
      {total != null && (
        <>
          <span className="num">{copied}</span> of <span className="num">{total}</span> filings copied
          {before > 0 && (
            <>
              {cash > 0 ? ": " : ", "}
              <span className="whitespace-nowrap"><span className="num">{before}</span> unpriced</span> before the copy starts
            </>
          )}
          {cash > 0 && (
            <>
              {", "}
              <span className="whitespace-nowrap"><span className="num">{cash}</span> <ScoreTerm term="in cash">in cash</ScoreTerm></span>{" "}
              ({cash === 1 ? "the flat stretch" : "flat stretches"} in the chart)
            </>
          )}
        </>
      )}
    </p>
  );
}

/** "4 of 35": figures in the mono face, the word in the sans so it does not read as code. */
function OfTotal({ n, total }: { n: number; total: number }) {
  return (
    <>
      {n}
      <span className="font-sans text-[0.7em] font-normal tracking-normal text-muted"> of </span>
      {total}
    </>
  );
}

/** The honest panel for a fund that cannot be scored: why, how much was priced, and no performance figures. */
function Unscored({ row }: { row: ScoreRow }) {
  const total = row.periods ?? 0;
  const copied = row.scorablePeriods ?? 0;
  const short = shortOfPrices(row);
  return (
    <div className="mt-8">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex h-6 items-center rounded-full border border-border-strong px-2.5 text-[12px] font-medium text-muted">
          {short ? <ScoreTerm term="not scored">Not scored</ScoreTerm> : "Not scored"}
        </span>
        <StyleTag style={row.style} />
      </div>
      <p className="mt-4 max-w-2xl text-[20px] font-medium leading-snug tracking-[-0.01em] text-text sm:text-[24px]">
        {short ? `Not enough price data to score a copy of ${row.name}.` : `A copy of ${row.name} cannot be scored yet.`}
      </p>
      <p className="mt-3 max-w-2xl text-[14px] leading-relaxed text-muted">
        {reasonText(row.reason)}{" "}
        {short && (
          <>
            After any filing below that line the copy would sit in cash, so a growth figure would mostly measure missing prices,
            not the fund&apos;s picks.{" "}
          </>
        )}
        That is why it has no rank, chart or <Term term="CAGR">CAGR</Term> here.
      </p>
      {short && (
        <div className="mt-6 grid grid-cols-1 gap-px overflow-hidden rounded-[12px] border border-border bg-border sm:grid-cols-3">
          <Tile
            label={<ScoreTerm term="price coverage">Price coverage</ScoreTerm>}
            value={coveragePct(row.coverage)}
            sub="of the top-10 value, on average"
          />
          <Tile
            label="Copyable filings"
            value={<OfTotal n={copied} total={total} />}
            sub={<>at least <span className="num">{pct(COVERAGE_MIN, 0)}</span> of the top 10 priced</>}
          />
          <Tile
            label="Needed to be ranked"
            value={<OfTotal n={neededPeriods(total)} total={total} />}
            sub={<><span className="num">{pct(SCORABLE_MIN, 0)}</span> of its filings</>}
          />
        </div>
      )}
    </div>
  );
}

export default function ScorecardView({ rows }: { rows: ScoreRow[] }) {
  const method = useMethod();
  const reduced = useReducedMotion();
  const [picked, setPicked] = useState<string | null>(null);
  const best = useMemo(() => bestByCagr(rows, method), [rows, method]);
  const slug = picked ?? best?.slug ?? rows[0]?.slug;
  const row = rows.find((r) => r.slug === slug);
  const scored = !!row && isScored(row);
  const m = scored ? row?.[method] : null;
  const { data: fund, error } = useData<Fund>(slug && scored ? `fund/${slug}.json` : null);
  const curve = curveOf(fund, method);
  // useData keeps the previous fund while the next one loads: keep its curve on screen (dimmed) so the chart morphs.
  const stale = !!fund && fund.slug !== row?.slug;
  const featured = useRef<HTMLElement>(null);

  const select = (s: string, scroll: boolean) => {
    setPicked(s);
    if (scroll) featured.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  };
  // Switching the weighting compares the same fund under the other method; it must not silently swap in a new "best" fund.
  const changeMethod = (next: typeof method) => {
    if (!picked && slug) setPicked(slug);
    setMethod(next);
  };

  if (!rows.length || !row) {
    return <EmptyState title="No scorecard yet">The copycat backtest has not been computed for any fund yet.</EmptyState>;
  }

  return (
    <>
      <section ref={featured} aria-labelledby="featured" className="mb-20 scroll-mt-24">
        <h2 id="featured" className="sr-only">Featured copycat</h2>
        <Card className="p-5 sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <FundSelect id="score-fund" label="Copy this fund" rows={rows} value={row.slug} onChange={(s) => select(s, false)} className="w-full sm:w-[340px]" />
            {/* an unscored fund has no figures to weigh two ways */}
            {scored && <MethodToggle value={method} onChange={changeMethod} />}
          </div>

          {!scored ? (
            <>
              <Unscored row={row} />
              <div className="mt-4 text-[13px]">
                <Link href={`/fund/${row.slug}/`} className="inline-flex min-h-10 items-center font-medium text-text hover:underline hover:underline-offset-4">
                  What {row.name} owns now →
                </Link>
              </div>
            </>
          ) : m ? (
            <>
              <div className="mt-8 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                {/* sans tabular figures for the headline: Geist Mono gives a comma a full cell ("$76 ,186") at this size */}
                <span className="text-[36px] font-semibold leading-none tracking-[-0.03em] text-text tabular-nums sm:text-[44px]">{dollars(START_CASH * (1 + m.total_return))}</span>
                <span className="text-[14px] text-muted">
                  vs <span className="font-medium text-text tabular-nums">{dollars(START_CASH * (1 + m.spy_total_return))}</span> in <Term term="SPY">SPY</Term>
                </span>
              </div>
              <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
                <span>
                  $10,000 copying <span className="text-text">{row.name}</span>, {date(m.start)} to {date(m.end)} ·{" "}
                  {m.years.toFixed(1)} years
                </span>
                <StyleTag style={row.style} />
              </p>
              <CoverageLine row={row} m={m} lead={fund?.slug === row.slug ? leadingSkipped(fund, m.start) : null} />

              <div className="mt-6">
                {error && !curve ? (
                  <EmptyState title="Couldn't load this chart">The weekly copycat curve for {row.name} did not load. Try again in a moment.</EmptyState>
                ) : curve ? (
                  <div aria-busy={stale} className={cx("transition-opacity duration-200 ease-[var(--ease-out)]", stale && "opacity-50")}>
                    <ScoreCurveChart curve={curve} name={fund?.name ?? row.name} methodKey={`${fund?.slug}:${method}`} />
                  </div>
                ) : fund && !stale ? (
                  <EmptyState title="No curve for this method">This fund has no weekly copycat curve for this weighting.</EmptyState>
                ) : (
                  <Skeleton className="h-[280px] w-full sm:h-[340px]" />
                )}
              </div>

              <div className="mt-6">
                <Tiles m={m} />
              </div>

              {/* 40px rows so each link is a full tap target on a phone */}
              <div className="mt-3 flex flex-wrap gap-x-6 text-[13px]">
                <Link href={`/fund/${row.slug}/`} className="inline-flex min-h-10 items-center font-medium text-text hover:underline hover:underline-offset-4">
                  What {row.name} owns now →
                </Link>
                <Link href={`/battle/?a=${row.slug}`} className="inline-flex min-h-10 items-center font-medium text-accent hover:underline hover:underline-offset-4">
                  Race it against another fund →
                </Link>
              </div>
            </>
          ) : (
            <div className="mt-6">
              <EmptyState title="Not enough history">There are not enough filings to copy {row.name} with this weighting.</EmptyState>
            </div>
          )}
        </Card>
        <HonestyNote className="mt-4" />
      </section>

      <Leaderboard rows={rows} method={method} onMethod={changeMethod} selected={row.slug} onSelect={(s) => select(s, true)} />
    </>
  );
}
