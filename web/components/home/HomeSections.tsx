"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useData } from "@/lib/data";
import { date, daysBetween, money, quarterLabel, signedMoney } from "@/lib/format";
import { useQuarter } from "@/lib/state";
import type { ConsensusRow, LatestFiling, Meta, QuarterFile, QuarterMove } from "@/lib/types";
import { Card, ChangeChip, CountUp, DataNote, Label, SectionHeading, Skeleton, Term, TickerLink, cx } from "../ui";

export function HomeCounters({ meta }: { meta: Meta }) {
  const deadline = meta.quarterInfo[meta.latestQuarter].deadline;
  // Server render uses the export time; the client updates to today after hydration.
  const [now, setNow] = useState(() => new Date(meta.generatedAt));
  useEffect(() => setNow(new Date()), []);
  const days = Math.max(0, daysBetween(deadline, now));
  const items = [
    { label: "Funds tracked", node: <CountUp value={meta.fundsTracked} format={(v) => Math.round(v).toString()} /> },
    { label: "Assets in 13F filings", node: <CountUp value={meta.totalValueLatest} format={(v) => money(v)} /> },
    { label: "Latest quarter", node: <span className="num">{quarterLabel(meta.latestQuarter)}</span> },
    { label: <>Days since <Term term="filing deadline">deadline</Term></>, node: <CountUp value={days} format={(v) => Math.round(v).toString()} /> },
  ];
  return (
    <section aria-label="At a glance" className="mb-20 grid grid-cols-2 gap-px overflow-hidden rounded-[14px] border border-border bg-border lg:grid-cols-4">
      {items.map((it, i) => (
        <div key={i} className="bg-bg px-5 py-6 sm:px-6">
          <Label>{it.label}</Label>
          <div className="mt-3 text-[30px] font-medium leading-none tracking-[-0.02em] text-text sm:text-[34px]">{it.node}</div>
        </div>
      ))}
    </section>
  );
}

function MoveCard({ eyebrow, tone, title, value, sub, href, children }: {
  eyebrow: string; tone: "buy" | "sell" | "accent"; title: React.ReactNode; value: string; sub: React.ReactNode; href: string | null; children?: React.ReactNode;
}) {
  const body = (
    <Card className={cx("flex h-full flex-col p-6", href && "lift")}>
      <div className={cx("text-[12px] font-medium uppercase tracking-[0.06em]", { buy: "text-buy", sell: "text-sell", accent: "text-accent" }[tone])}>{eyebrow}</div>
      <div className="mt-5 min-w-0 text-[22px] font-semibold tracking-[-0.02em] text-text">{title}</div>
      <div className="num mt-1 text-[15px] text-muted">{value}</div>
      <div className="mt-auto pt-6 text-[13px] leading-relaxed text-muted">{sub}</div>
      {children}
    </Card>
  );
  return href ? <Link href={href} className="block h-full rounded-[14px]">{body}</Link> : body;
}

function StockTitle({ r }: { r: { t: string | null; n: string } }) {
  return (
    <span className="flex min-w-0 items-baseline gap-2">
      {r.t && <span className="num">{r.t}</span>}
      <span className="truncate text-[15px] font-normal text-muted">{r.n}</span>
    </span>
  );
}

export function QuarterIn30() {
  const { quarter } = useQuarter();
  const { data } = useData<QuarterFile>(`quarter/${quarter}.json`);
  const bought: ConsensusRow | null | undefined = data?.mostBought;
  const sold: ConsensusRow | null | undefined = data?.mostSold;
  const big: QuarterMove | undefined = data?.moves.new.find((m) => !m.etf);
  return (
    <section aria-labelledby="q30" className="mb-20">
      <SectionHeading id="q30" title="This quarter in 30 seconds" sub={<DataNote quarter={quarter} extra={data ? `${data.filed} funds filed` : undefined} />} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {!data ? (
          [0, 1, 2].map((i) => <Skeleton key={i} className="h-[220px]" />)
        ) : (
          <>
            {bought ? (
              <MoveCard eyebrow="▲ Most bought" tone="buy" title={<StockTitle r={bought} />} value={`${signedMoney(bought.added - bought.sold)} net`}
                sub={<>{bought.buyers} fund{bought.buyers === 1 ? "" : "s"} bought, {bought.sellers} sold. Largest net dollars added across all tracked funds.</>}
                href={bought.s ? `/stock/${bought.s}/` : null} />
            ) : <Skeleton className="h-[220px]" />}
            {sold ? (
              <MoveCard eyebrow="▼ Most sold" tone="sell" title={<StockTitle r={sold} />} value={`${signedMoney(sold.added - sold.sold)} net`}
                sub={<>{sold.sellers} fund{sold.sellers === 1 ? "" : "s"} sold, {sold.buyers} bought. Largest net dollars removed across all tracked funds.</>}
                href={sold.s ? `/stock/${sold.s}/` : null} />
            ) : <Skeleton className="h-[220px]" />}
            {big ? (
              <MoveCard eyebrow="✦ Biggest new position" tone="accent" title={<StockTitle r={big} />} value={money(big.vd)}
                sub={big.text} href={`/fund/${big.f}/`} />
            ) : <Skeleton className="h-[220px]" />}
          </>
        )}
      </div>
    </section>
  );
}

export function ConsensusPreview() {
  const { quarter } = useQuarter();
  const { data } = useData<QuarterFile>(`quarter/${quarter}.json`);
  // the quarter file holds every stock with 2+ buyers, ranked; the first six non-ETF rows are the broadest
  const rows = useMemo(() => {
    const out: ConsensusRow[] = [];
    for (const r of data?.consensus ?? []) {
      if (!r.etf) out.push(r);
      if (out.length === 6) break;
    }
    return data ? out : undefined;
  }, [data]);
  // one dot per buying fund, capped so the column never overflows (the count is in text beside it)
  const max = Math.min(16, rows?.[0]?.buyers ?? 1);
  return (
    <section aria-labelledby="cons" className="mb-20">
      <SectionHeading id="cons" title="Where the funds agree" sub={<>Stocks the most tracked funds bought in {quarterLabel(quarter)} (ETFs excluded). <Term term="consensus">What counts?</Term></>}
        right={<Link href="/consensus/" className="press rounded-full border border-border px-4 py-2 text-[13px] font-medium text-text hover:border-border-strong">Open the Consensus Board →</Link>} />
      <Card className="divide-y divide-border">
        {!rows
          ? Array.from({ length: 6 }, (_, i) => <div key={i} className="px-5 py-4"><Skeleton className="h-5" /></div>)
          : rows.map((r, i) => (
            <div key={r.k} className="grid grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-4 px-5 py-4 sm:grid-cols-[24px_minmax(0,1fr)_200px_110px]">
              <span className="num text-[13px] text-faint">{i + 1}</span>
              <TickerLink s={r.s} t={r.t} n={r.n} className="text-[14px]" />
              <div className="hidden items-center gap-1 sm:flex" aria-hidden>
                {Array.from({ length: max }, (_, j) => (
                  <span key={j} className={cx("h-2 w-2 rounded-full", j < r.newBuyers ? "bg-accent" : j < r.buyers ? "bg-buy" : "bg-surface-3")} />
                ))}
              </div>
              <div className="text-right">
                <div className="num text-[14px] text-text">{r.buyers} funds</div>
                <div className="num text-[12px] text-muted">{signedMoney(r.added)}</div>
              </div>
            </div>
          ))}
      </Card>
    </section>
  );
}

export function LatestFilings() {
  const { data, meta } = { ...useData<LatestFiling[]>("latest-filings.json"), meta: useQuarter().meta };
  const fresh = (d: string) => daysBetween(d, new Date(meta.generatedAt)) <= 7;
  return (
    <section aria-labelledby="latest">
      <SectionHeading id="latest" title="Latest filings" sub="New 13F reports from tracked funds, newest first." />
      <Card>
        <ul className="divide-y divide-border">
          {!data
            ? Array.from({ length: 6 }, (_, i) => <li key={i} className="px-5 py-4"><Skeleton className="h-5" /></li>)
            : data.slice(0, 8).map((f) => (
              <li key={f.url} className="flex items-center gap-4 px-5 py-3.5 transition-colors duration-150 hover:bg-surface-2">
                <span className={cx("h-1.5 w-1.5 shrink-0 rounded-full", fresh(f.filedAt) ? "pulse-dot bg-buy" : "bg-surface-3")} aria-hidden />
                <div className="min-w-0 flex-1">
                  <Link href={`/fund/${f.f}/`} className="block truncate text-[14px] font-medium text-text hover:underline hover:underline-offset-4">{f.name}</Link>
                  {/* phones: meta under the name so the name keeps its width */}
                  <div className="mt-0.5 text-[12px] text-muted sm:hidden">
                    {f.form === "13F-HR/A" ? "Amendment" : "Holdings report"} · <span className="num">{date(f.filedAt)}</span>
                  </div>
                </div>
                <span className="hidden text-[12px] text-muted sm:inline">
                  {f.form === "13F-HR/A" ? <>Amendment{f.amend ? ` · ${f.amend.toLowerCase()}` : ""}</> : "Holdings report"} · {quarterLabel(f.q)}
                </span>
                {fresh(f.filedAt) && <span className="sr-only">New filing</span>}
                <span className="num text-right text-[13px] text-text sm:w-[70px]">{money(f.v)}</span>
                <a href={f.url} target="_blank" rel="noreferrer" className="num hidden w-[96px] text-right text-[12px] text-muted hover:text-text sm:block" aria-label={`${f.name} filing on SEC EDGAR, filed ${date(f.filedAt)} (opens in a new tab)`}>
                  {date(f.filedAt)}
                </a>
              </li>
            ))}
        </ul>
      </Card>
    </section>
  );
}

export { ChangeChip };
