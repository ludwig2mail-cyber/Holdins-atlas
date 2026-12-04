"use client";
// Section 5: how concentrated and how busy the portfolio is, compared with every tracked fund that filed the same quarter.
import { useData } from "@/lib/data";
import { count, pct, quarterLabel } from "@/lib/format";
import type { FundIndexEntry, FundQuarter } from "@/lib/types";
import { Card, Label, SectionHeading, Skeleton, Term } from "../ui";
import { median, pctFixed, pctTidy, shareBelow } from "./util";

function rel(v: number, others: number[], more: string, less: string): string {
  if (!others.length) return "No other tracked fund filed this quarter to compare with";
  // Ties count on neither side, so "more than" and "fewer than" are both strictly true.
  const below = shareBelow(v, others);
  const above = others.filter((o) => o > v).length / others.length;
  const [word, share] = below >= above ? [more, below] : [less, above];
  if (share === 1) return `${word} every other tracked fund`;
  if (share === 0) return "In line with the other tracked funds";
  return `${word} ${Math.round(share * 100)}% of tracked funds`;
}

function turnoverWord(t: number): string {
  if (t < 0.05) return "Barely traded";
  if (t < 0.15) return "Light trading";
  if (t < 0.35) return "Active trading";
  return "Very active trading";
}

export function Concentration({ fq, slug }: { fq: FundQuarter; slug: string }) {
  const { data: funds } = useData<FundIndexEntry[]>("funds.json");
  const peers = funds?.filter((f) => f.slug !== slug && f.q[fq.q]).map((f) => f.q[fq.q]);
  const t10s = peers?.map((p) => p.t10) ?? [];
  const med = median(t10s);
  const turns = peers?.map((p) => p.to).filter((x): x is number => x != null) ?? [];

  const line = (node: React.ReactNode) =>
    peers ? <p className="mt-3 text-[13px] leading-relaxed text-muted">{node}</p> : <Skeleton className="mt-3 h-4 w-4/5" />;

  return (
    <section aria-labelledby="concentration" className="mb-20">
      <SectionHeading
        id="concentration"
        title="How concentrated"
        sub={<>Compared with the {peers ? `${peers.length} other` : "other"} tracked funds that filed for {quarterLabel(fq.q)}.</>}
      />
      <Card className="grid divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="p-6">
          <Label className="[&_button]:[text-transform:inherit]"><Term term="top-10 weight">Top-10 weight</Term></Label>
          <div className="fig mt-3 text-[30px] font-medium leading-none tracking-[-0.02em] text-text">{pctTidy(fq.top10)}</div>
          <div className="relative mt-4 h-2 rounded-full bg-surface-3" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fq.top10 * 100)} aria-valuetext={`${pctFixed(fq.top10)} of the stock portfolio in the ten largest positions`} aria-label="Top-10 weight">
            <div
              className="h-full origin-left rounded-full bg-accent transition-transform duration-300 ease-[var(--ease-out)]"
              style={{ transform: `scaleX(${Math.min(1, fq.top10)})` }}
            />
            {med != null && (
              <span aria-hidden className="absolute -top-1 h-4 w-[2px] -translate-x-1/2 rounded-full bg-text" style={{ left: `${med * 100}%` }} />
            )}
          </div>
          {med != null && <div className="mt-2 text-[12px] text-muted">Tick marks the median fund (<span className="num">{pct(med, 0)}</span>)</div>}
          {line(`${rel(fq.top10, t10s, "More concentrated than", "More diversified than")}.`)}
        </div>

        <div className="p-6">
          <Label>Stock positions</Label>
          <div className="fig mt-3 text-[30px] font-medium leading-none tracking-[-0.02em] text-text">{count(fq.n)}</div>
          {line(`${rel(fq.n, peers?.map((p) => p.n) ?? [], "Holds more stocks than", "Holds fewer stocks than")}.`)}
        </div>

        <div className="p-6">
          <Label className="[&_button]:[text-transform:inherit]"><Term term="turnover">Turnover</Term></Label>
          <div className="fig mt-3 text-[30px] font-medium leading-none tracking-[-0.02em] text-text">{fq.turnover == null ? "—" : pctTidy(fq.turnover)}</div>
          {fq.turnover == null
            ? line("First filing on record, so there is nothing to compare against yet.")
            : line(<>{turnoverWord(fq.turnover)}: {rel(fq.turnover, turns, "traded more than", "traded less than")} this quarter.</>)}
        </div>
      </Card>
    </section>
  );
}
