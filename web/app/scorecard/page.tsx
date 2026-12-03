import type { Metadata } from "next";
import Link from "next/link";
import ScorecardView from "@/components/scorecard/ScorecardView";
import { DataNote, PageHeader, Term } from "@/components/ui";
import { date } from "@/lib/format";
import { getMeta, readData } from "@/lib/server-data";
import type { ScoreRow } from "@/lib/types";

export const metadata: Metadata = {
  title: "Copycat Scorecard",
  description:
    "If you had copied each top fund's 10 largest holdings the day its 13F became public, how would you have done versus SPY? A historical, hypothetical backtest for every tracked fund.",
};

const STEPS: { title: string; body: React.ReactNode }[] = [
  { title: "Wait for the filing", body: "Each copy starts on the day the 13F became public, not the quarter end it describes." },
  { title: "Buy the next day", body: "Shares are bought at the close of the next trading day after the filing date." },
  { title: "Top 10 stocks only", body: "Only the ten largest common-stock positions. Options and other securities are left out." },
  { title: "Rebalance on every filing", body: "Each new filing rebuilds the copy. Equal-weighted gives each stock 10%; value-weighted mirrors the fund's own sizing." },
];

export default function ScorecardPage() {
  const meta = getMeta();
  const rows = readData<ScoreRow[]>("scorecard.json");
  const starts = rows.flatMap((r) => [r.equal?.start, r.value?.start]).filter((s): s is string => !!s).sort();
  return (
    <div className="page-enter">
      <PageHeader
        eyebrow={<span className="text-[13px] font-medium text-muted">Historical · hypothetical</span>}
        title="Copycat Scorecard"
        sub={
          <>
            If you had copied this fund&apos;s top 10 holdings on the day each <Term term="13F">13F</Term> became public, and rebalanced at
            every new filing, how would you have done versus <Term term="SPY">SPY</Term>?
          </>
        }
        right={
          <Link href="/battle/" className="press inline-flex h-10 items-center rounded-full border border-border px-4 text-[13px] font-medium text-text hover:border-border-strong">
            Head-to-head battles →
          </Link>
        }
      />

      <section aria-labelledby="method" className="mb-12">
        <h2 id="method" className="sr-only">How the copycat works</h2>
        <ol className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="border-t border-border pt-4">
              <div className="num text-[12px] text-faint" aria-hidden>0{i + 1}</div>
              <div className="mt-2 text-[14px] font-medium text-text">{s.title}</div>
              <p className="mt-1 text-[13px] leading-relaxed text-muted">{s.body}</p>
            </li>
          ))}
        </ol>
        <div className="mt-6">
          <DataNote
            quarter={meta.latestQuarter}
            filed={meta.latestFilingDate}
            extra={<>full history{starts[0] ? ` since ${date(starts[0])}` : ""}, not tied to the quarter selector</>}
          />
        </div>
      </section>

      <ScorecardView rows={rows} />
    </div>
  );
}
