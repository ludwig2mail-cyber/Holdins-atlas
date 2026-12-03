"use client";
// Section 7: a short, honest look at what copying this fund's filings would have done. Hidden if there is no score.
import dynamic from "next/dynamic";
import Link from "next/link";
import { date, pct } from "@/lib/format";
import type { Fund } from "@/lib/types";
import { Card, Label, SectionHeading, Skeleton, Term } from "../ui";

const CurveChart = dynamic(() => import("./CurveChart"), { ssr: false, loading: () => <Skeleton className="h-[220px]" /> });

export function CopycatTeaser({ fund, name }: { fund: Fund | undefined; name: string }) {
  if (!fund) {
    return (
      <section aria-label="Copycat performance" className="mb-20">
        <Skeleton className="mb-4 h-6 w-56" />
        <Skeleton className="h-[300px]" />
      </section>
    );
  }
  const s = fund.score?.equal;
  if (!s || s.curve.length < 2) return null;
  const m = s.metrics;
  const end = s.curve[s.curve.length - 1];
  const beat = m.cagr != null && m.spy_cagr != null ? m.cagr - m.spy_cagr : null;

  return (
    <section aria-labelledby="copycat" className="mb-20">
      <SectionHeading
        id="copycat"
        title="If you had copied them"
        sub={<>Growth of $1 in a hypothetical copy of the top 10 holdings, bought the day after each filing became public, versus <Term term="SPY">SPY</Term>.</>}
        right={
          <Link href="/scorecard/" className="press rounded-full border border-border px-4 py-2 text-[13px] font-medium text-text hover:border-border-strong">
            Full scorecard →
          </Link>
        }
      />
      <Card className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_260px] lg:gap-10">
        <div className="min-w-0">
          <ul className="mb-3 flex gap-4 text-[12px] text-muted" aria-label="Chart key">
            <li className="flex items-center gap-1.5"><span aria-hidden className="h-[2px] w-3.5 rounded-full bg-accent" />Copy of {name}</li>
            <li className="flex items-center gap-1.5"><span aria-hidden className="h-[2px] w-3.5 rounded-full" style={{ background: "var(--muted)" }} />SPY</li>
          </ul>
          <CurveChart curve={s.curve} name={name} />
        </div>
        <div className="flex flex-col gap-6 lg:border-l lg:border-border lg:pl-10">
          <div className="grid grid-cols-2 gap-6 lg:grid-cols-1">
            <div>
              <Label>Copycat <Term term="CAGR">CAGR</Term></Label>
              <div className="num mt-2 text-[28px] font-medium leading-none tracking-[-0.02em] text-text">{pct(m.cagr)}</div>
              <div className="num mt-2 text-[12px] text-muted">per year over {m.years.toFixed(1)} years</div>
            </div>
            <div>
              <Label>SPY CAGR</Label>
              <div className="num mt-2 text-[28px] font-medium leading-none tracking-[-0.02em] text-muted">{pct(m.spy_cagr)}</div>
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
        </div>
      </Card>
      <p className="mt-3 text-[12px] text-muted">
        Historical and hypothetical: equal-weighted top 10 stocks from each original filing, long positions only, ignoring costs, taxes, shorts and cash. Past results say nothing about the future. Not investment advice.
      </p>
    </section>
  );
}
