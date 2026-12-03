"use client";
// Section 7: a short, honest look at what copying this fund's filings would have done. If the fund could not be scored
// (too few of its largest holdings had a price on the copy dates) it says so and why, with no curve or CAGR.
// Hidden only when the export has no score information at all.
import dynamic from "next/dynamic";
import Link from "next/link";
import { date, pct } from "@/lib/format";
import type { Fund } from "@/lib/types";
import { Card, Label, SectionHeading, Skeleton, Term } from "../ui";
import { ScoreTerm } from "../scorecard/ScoreTerm";
import { SCORABLE_MIN, cashPeriods, neededPeriods, reasonText, shortOfPrices, statusOfFund } from "../scorecard/util";

const CurveChart = dynamic(() => import("./CurveChart"), { ssr: false, loading: () => <Skeleton className="h-[220px] lg:h-auto lg:min-h-[240px] lg:flex-1" /> });

export function CopycatTeaser({ fund, name }: { fund: Fund | undefined; name: string }) {
  if (!fund) {
    return (
      <section aria-label="Copycat performance" className="mb-20">
        <Skeleton className="mb-4 h-6 w-56" />
        <Skeleton className="h-[300px]" />
      </section>
    );
  }
  const status = statusOfFund(fund);
  const s = fund.score?.equal;
  const scorecardLink = (
    <Link href="/scorecard/" className="press rounded-full border border-border px-4 py-2 text-[13px] font-medium text-text hover:border-border-strong">
      Full scorecard →
    </Link>
  );
  if (status && !status.scored) {
    const short = shortOfPrices(status);
    return (
      <section aria-labelledby="copycat" className="mb-20">
        <SectionHeading
          id="copycat"
          title="If you had copied them"
          sub={<>A hypothetical copy of the top 10 holdings, bought the day after each filing became public, versus <Term term="SPY">SPY</Term>.</>}
          right={scorecardLink}
        />
        {/* text first, then the two figures in a row: a side column left a tall empty block under the short paragraph */}
        <Card className="grid gap-6 p-5 sm:p-6">
          <div className="min-w-0">
            <div className="text-[15px] font-medium text-text">
              {short ? (
                <><ScoreTerm term="not scored">Not scored</ScoreTerm>: not enough price history for {name}&apos;s largest holdings</>
              ) : (
                "Not scored yet"
              )}
            </div>
            <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted">
              {reasonText(status.reason)}{" "}
              {short && (
                <>
                  A fund is scored only when at least <span className="num">{pct(SCORABLE_MIN, 0)}</span> of its filings can be copied
                  this way. Below that, a growth figure
                  would mostly measure missing prices,{" "}
                </>
              )}
              {short ? "so none is shown." : "No growth figure is shown until it can be."}
            </p>
          </div>
          {short && (
            <div className="grid grid-cols-2 gap-6 border-t border-border pt-6 sm:grid-cols-[repeat(2,minmax(0,240px))] sm:gap-10">
              <div>
                <Label className="[&_button]:[text-transform:inherit]"><ScoreTerm term="price coverage">Price coverage</ScoreTerm></Label>
                <div className="fig mt-2 text-[28px] font-medium leading-none tracking-[-0.02em] text-text">{pct(status.coverage, 0)}</div>
                <div className="mt-2 text-[12px] text-muted">of the top-10 value, on average</div>
              </div>
              <div>
                <Label>Copyable filings</Label>
                <div className="mt-2 whitespace-nowrap text-[28px] font-medium leading-none tracking-[-0.02em] text-text">
                  <span className="num">{status.scorablePeriods}</span>
                  <span className="text-[0.55em] font-normal tracking-normal text-muted"> of </span>
                  <span className="num">{status.periods}</span>
                </div>
                <div className="mt-2 text-[12px] text-muted">
                  <span className="num">{neededPeriods(status.periods)}</span> needed to be scored
                </div>
              </div>
            </div>
          )}
        </Card>
      </section>
    );
  }
  if (!s || s.curve.length < 2) return null;
  const cov = status?.coverage ?? s.metrics.coverage ?? null;
  const cash = cashPeriods(status);
  const m = s.metrics;
  const end = s.curve[s.curve.length - 1];
  const beat = m.cagr != null && m.spy_cagr != null ? m.cagr - m.spy_cagr : null;

  return (
    <section aria-labelledby="copycat" className="mb-20">
      <SectionHeading
        id="copycat"
        title="If you had copied them"
        sub={<>Growth of $1 in a hypothetical copy of the top 10 holdings, bought the day after each filing became public, versus <Term term="SPY">SPY</Term>.</>}
        right={scorecardLink}
      />
      <Card className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_260px] lg:gap-10">
        <div className="flex min-w-0 flex-col">
          <ul className="mb-3 flex gap-4 text-[12px] text-muted" aria-label="Chart key">
            <li className="flex items-center gap-1.5"><span aria-hidden className="h-[2px] w-3.5 rounded-full bg-accent" />Copy of {name}</li>
            <li className="flex items-center gap-1.5"><span aria-hidden className="h-[2px] w-3.5 rounded-full" style={{ background: "var(--muted)" }} />SPY</li>
          </ul>
          {/* fills the column on desktop so the chart is as tall as the figures beside it */}
          <CurveChart curve={s.curve} name={name} className="h-[220px] w-full lg:h-auto lg:min-h-[240px] lg:flex-1" />
        </div>
        <div className="flex flex-col gap-6 lg:border-l lg:border-border lg:pl-10">
          <div className="grid grid-cols-2 gap-6 lg:grid-cols-1">
            <div>
              <Label>Copycat <Term term="CAGR">CAGR</Term></Label>
              <div className="fig mt-2 text-[28px] font-medium leading-none tracking-[-0.02em] text-text">{pct(m.cagr)}</div>
              <div className="mt-2 text-[12px] text-muted">per year over <span className="num">{m.years.toFixed(1)}</span> years</div>
            </div>
            <div>
              <Label>SPY CAGR</Label>
              <div className="fig mt-2 text-[28px] font-medium leading-none tracking-[-0.02em] text-muted">{pct(m.spy_cagr)}</div>
              {beat != null && (
                <div className="mt-2 text-[12px] text-muted">
                  <span aria-hidden className="mr-1 text-[9px]">{beat >= 0 ? "▲" : "▼"}</span>
                  <span className="num">{(Math.abs(beat) * 100).toFixed(1)} pts</span> {beat >= 0 ? "ahead of" : "behind"} SPY per year
                </div>
              )}
            </div>
          </div>
          <p className="text-[13px] leading-relaxed text-muted">
            $1 from {date(m.start)} would be <span className="num text-text">${end[1].toFixed(2)}</span> by {date(end[0])}, against{" "}
            <span className="num text-text">${end[2].toFixed(2)}</span> in SPY.
          </p>
          {(cov != null || cash > 0) && (
            <p className="text-[12px] leading-relaxed text-muted">
              {cov != null && (
                <>
                  <ScoreTerm term="price coverage">Price coverage</ScoreTerm> <span className="num text-text">{pct(cov, 0)}</span>.
                </>
              )}
              {cash > 0 && status && (
                <>
                  {" "}
                  <span className="num">{cash}</span> of <span className="num">{status.periods}</span> filings could not be copied; the copy
                  sat <ScoreTerm term="in cash">in cash</ScoreTerm> until the next one (the flat stretches).
                </>
              )}
            </p>
          )}
        </div>
      </Card>
      <p className="mt-3 text-[12px] text-muted">
        Historical and hypothetical: equal-weighted top 10 stocks from each original filing, long positions only, ignoring costs, taxes, shorts and the fund&apos;s own cash. Past results say nothing about the future. Not investment advice.
      </p>
    </section>
  );
}
