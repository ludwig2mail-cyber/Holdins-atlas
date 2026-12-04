"use client";
import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";
import { useData } from "@/lib/data";
import { date, daysBetween, money, quarterLabel, signedMoney } from "@/lib/format";
import { useQuarter } from "@/lib/state";
import type { ConsensusRow, LatestFiling, Meta, QuarterFile, QuarterMove } from "@/lib/types";
import { Card, ChangeChip, CountUp, DataNote, Label, SectionHeading, Skeleton, Term, cx } from "../ui";

/** Shown in place of a section body when its file fails to load (instead of skeletons that never resolve). */
function LoadFailed({ what }: { what: string }) {
  return (
    <div role="status" className="flex flex-col items-start gap-1 px-5 py-8 text-[13px] text-muted sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <span><span className="font-medium text-text">Couldn’t load {what}.</span> Check your connection, then reload the page.</span>
      <button type="button" onClick={() => location.reload()} className="press -mx-3 inline-flex h-10 shrink-0 items-center rounded-full px-3 font-medium text-accent hover:bg-accent-soft">Reload</button>
    </div>
  );
}

/** The quarter file, or the slice of the latest one rendered at build time (then nothing is fetched for it). */
function useQuarterFile(initial?: QuarterFile) {
  const { quarter } = useQuarter();
  const own = initial?.q === quarter;
  const r = useData<QuarterFile>(own ? null : `quarter/${quarter}.json`);
  return own ? { data: initial, error: null } : r;
}

const noop = () => () => {};

export function HomeCounters({ meta }: { meta: Meta }) {
  const deadline = meta.quarterInfo[meta.latestQuarter].deadline;
  // Server render uses the export time; the client switches to today after hydration.
  const days = useSyncExternalStore(
    noop,
    () => Math.max(0, daysBetween(deadline)),
    () => Math.max(0, daysBetween(deadline, new Date(meta.generatedAt))),
  );
  const items = [
    { label: "Funds tracked", node: <CountUp value={meta.fundsTracked} format={(v) => Math.round(v).toString()} /> },
    { label: "Assets reported", node: <CountUp value={meta.totalValueLatest} format={(v) => money(v)} /> },
    { label: "Stocks tracked", node: <CountUp value={meta.stocks} format={(v) => Math.round(v).toLocaleString("en-US")} /> },
    {
      label: <>Since <Term term="filing deadline">deadline</Term></>,
      node: <><CountUp value={days} format={(v) => Math.round(v).toString()} /><span className="ml-1.5 text-[15px] font-normal tracking-normal text-muted">{days === 1 ? "day" : "days"}</span></>,
    },
  ];
  return (
    <section aria-label="At a glance" className="mb-20 grid grid-cols-2 gap-px overflow-hidden rounded-[14px] border border-border bg-border lg:grid-cols-4">
      {items.map((it, i) => (
        <div key={i} className="bg-bg px-4 py-5 sm:px-6 sm:py-6">
          <Label className="whitespace-nowrap">{it.label}</Label>
          <div className="mt-3 flex items-baseline text-[28px] font-medium leading-none tracking-[-0.02em] text-text sm:text-[34px]">{it.node}</div>
        </div>
      ))}
    </section>
  );
}

function MoveCard({ eyebrow, tone, title, value, sub, href, children }: {
  eyebrow: string; tone: "buy" | "sell" | "accent"; title: React.ReactNode; value: React.ReactNode; sub: React.ReactNode; href: string | null; children?: React.ReactNode;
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

/** One card slot with nothing to show (the others still have data). */
function NoMove({ eyebrow, tone, quarter }: { eyebrow: string; tone: "buy" | "sell" | "accent"; quarter: string }) {
  return (
    <MoveCard eyebrow={eyebrow} tone={tone} href={null}
      title={<span className="text-[17px] font-medium text-muted">None this quarter</span>}
      value={<span className="font-sans">—</span>}
      sub={<>No tracked fund reported a qualifying move in {quarterLabel(quarter)}.</>} />
  );
}

function StockTitle({ r }: { r: { t: string | null; n: string } }) {
  return (
    <span className="flex min-w-0 items-baseline gap-2">
      {r.t && <span className="num">{r.t}</span>}
      {/* an issuer with no ticker: its name is the title, in the title's size and colour */}
      <span className={cx("truncate", r.t ? "text-[15px] font-normal text-muted" : "text-text")}>{r.n}</span>
    </span>
  );
}

export function QuarterIn30({ initial }: { initial?: QuarterFile }) {
  const { quarter, quarters, isLatest } = useQuarter();
  const { data, error } = useQuarterFile(initial);
  const first = quarter === quarters[0];
  const bought: ConsensusRow | null | undefined = data?.mostBought;
  const sold: ConsensusRow | null | undefined = data?.mostSold;
  const big: QuarterMove | undefined = data?.moves.new.find((m) => !m.etf);
  return (
    <section aria-labelledby="q30" className="mb-20">
      <SectionHeading id="q30" title={isLatest ? "This quarter in 30 seconds" : `${quarterLabel(quarter)} in 30 seconds`} sub={<DataNote quarter={quarter} extra={data ? `${data.filed} funds filed` : undefined} />} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {!data && error ? (
          <Card className="md:col-span-3"><LoadFailed what={`the ${quarterLabel(quarter)} summary`} /></Card>
        ) : !data ? (
          [0, 1, 2].map((i) => <Skeleton key={i} className="h-[220px]" />)
        ) : !bought && !sold && !big ? (
          <Card className="px-6 py-8 md:col-span-3">
            <div className="text-[15px] font-medium text-text">{first ? "Nothing to compare against yet" : "No changes on record"}</div>
            <p className="mt-2 max-w-[560px] text-[13px] leading-relaxed text-muted">
              {first
                ? <>{quarterLabel(quarter)} is the first quarter in the data, so there is no earlier filing to measure buys and sells against. Step forward a quarter to see what changed.</>
                : <>No tracked fund reported a buy, sale or new position in {quarterLabel(quarter)}.</>}
            </p>
          </Card>
        ) : (
          <>
            {bought ? (
              <MoveCard eyebrow="▲ Most bought" tone="buy" title={<StockTitle r={bought} />} value={<>{signedMoney(bought.added - bought.sold)} <span className="font-sans">net</span></>}
                sub={<>{bought.buyers} fund{bought.buyers === 1 ? "" : "s"} bought, {bought.sellers} sold. Largest net dollars added across all tracked funds.</>}
                href={bought.s ? `/stock/${bought.s}/` : null} />
            ) : <NoMove eyebrow="▲ Most bought" tone="buy" quarter={quarter} />}
            {sold ? (
              <MoveCard eyebrow="▼ Most sold" tone="sell" title={<StockTitle r={sold} />} value={<>{signedMoney(sold.added - sold.sold)} <span className="font-sans">net</span></>}
                sub={<>{sold.sellers} fund{sold.sellers === 1 ? "" : "s"} sold, {sold.buyers} bought. Largest net dollars removed across all tracked funds.</>}
                href={sold.s ? `/stock/${sold.s}/` : null} />
            ) : <NoMove eyebrow="▼ Most sold" tone="sell" quarter={quarter} />}
            {big ? (
              <MoveCard eyebrow="✦ Biggest new position" tone="accent" title={<StockTitle r={big} />} value={money(big.vd)}
                sub={big.text} href={`/fund/${big.f}/`} />
            ) : <NoMove eyebrow="✦ Biggest new position" tone="accent" quarter={quarter} />}
          </>
        )}
      </div>
    </section>
  );
}

export function ConsensusPreview({ initial }: { initial?: QuarterFile }) {
  const { quarter, quarters } = useQuarter();
  const { data, error } = useQuarterFile(initial);
  // the quarter file carries the broadest non-ETF rows, already ranked
  const rows = useMemo(() => data?.consensusTop.slice(0, 6), [data]);
  // one dot per buying fund, capped so the column never overflows (the count is in text beside it)
  const max = Math.min(16, rows?.[0]?.buyers ?? 1);
  return (
    <section aria-labelledby="cons" className="mb-20">
      <SectionHeading id="cons" title="Where the funds agree" sub={<>Stocks the most tracked funds bought in {quarterLabel(quarter)} (ETFs excluded). <Term term="consensus">What counts?</Term></>}
        right={<Link href="/consensus/" className="press inline-flex h-10 items-center rounded-full border border-border px-4 text-[13px] font-medium text-text hover:border-border-strong">Open the Consensus Board →</Link>} />
      <Card className="overflow-hidden">
        {/* column header doubles as the dot legend (colour is always named in words) */}
        <div className={cx("hidden grid-cols-[24px_minmax(0,1fr)_200px_120px] items-center gap-4 border-b border-border px-5 py-2.5 text-[12px] text-muted", (!!rows?.length || (!data && !error)) && "sm:grid")}>
          <span className="num">#</span>
          <span>Stock</span>
          <span className="flex items-center gap-3">
            <span className="flex items-center gap-1.5"><span aria-hidden className="h-2 w-2 rounded-full bg-accent" />New position</span>
            <span className="flex items-center gap-1.5"><span aria-hidden className="h-2 w-2 rounded-full bg-buy" />Added</span>
          </span>
          <span className="text-right">Funds buying</span>
        </div>
        {!data && error && <LoadFailed what={`the ${quarterLabel(quarter)} consensus`} />}
        {rows && rows.length === 0 && (
          <p className="px-5 py-8 text-[13px] text-muted">
            {quarter === quarters[0]
              ? <>{quarterLabel(quarter)} is the first quarter in the data, so no fund can show a buy yet. Agreement starts in the next quarter.</>
              : <>No stock was bought by two or more tracked funds in {quarterLabel(quarter)}.</>}
          </p>
        )}
        <ol className="divide-y divide-border">
          {!rows
            ? !error && Array.from({ length: 6 }, (_, i) => <li key={i} className="flex h-[65px] items-center px-5"><Skeleton className="h-5 w-full" /></li>)
            : rows.map((r, i) => {
              const inner = (
                <>
                  <span className="num text-[13px] text-muted">{i + 1}</span>
                  {/* phones: name under the ticker so neither gets cut to a stub */}
                  <span className="flex min-w-0 flex-col text-[14px] sm:flex-row sm:items-baseline sm:gap-2">
                    {r.t && <span className="num shrink-0 font-semibold text-text">{r.t}</span>}
                    <span className={cx("min-w-0 truncate", r.t ? "text-[13px] text-muted sm:text-[14px]" : "text-text")}>{r.n}</span>
                  </span>
                  <span className="hidden items-center gap-1 sm:flex" aria-hidden>
                    {Array.from({ length: max }, (_, j) => (
                      <span key={j} className={cx("h-2 w-2 rounded-full", j < r.newBuyers ? "bg-accent" : j < r.buyers ? "bg-buy" : "bg-surface-3")} />
                    ))}
                  </span>
                  <span className="text-right">
                    <span className="block text-[14px] text-text"><span className="num">{r.buyers}</span> funds</span>
                    <span className="num block text-[12px] text-muted">{signedMoney(r.added)} <span className="font-sans">added</span></span>
                  </span>
                  <span className="sr-only">{r.newBuyers} opened a new position, {r.buyers - r.newBuyers} added to an existing one.</span>
                </>
              );
              const row = "grid grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-4 px-5 py-3.5 sm:grid-cols-[24px_minmax(0,1fr)_200px_120px]";
              return (
                <li key={r.k}>
                  {r.s ? (
                    <Link href={`/stock/${r.s}/`} className={cx(row, "transition-colors duration-150 hover:bg-surface-2 focus-visible:-outline-offset-2")}>{inner}</Link>
                  ) : (
                    <div className={row}>{inner}</div>
                  )}
                </li>
              );
            })}
        </ol>
      </Card>
    </section>
  );
}

export function LatestFilings({ initial }: { initial?: LatestFiling[] }) {
  const fetched = useData<LatestFiling[]>(initial ? null : "latest-filings.json");
  const { data, error } = initial ? { data: initial, error: null } : fetched;
  const { meta } = useQuarter();
  const fresh = (d: string) => daysBetween(d, new Date(meta.generatedAt)) <= 7;
  const rows = data?.slice(0, 8);
  const anyFresh = !!rows?.some((f) => fresh(f.filedAt));
  return (
    <section aria-labelledby="latest">
      <SectionHeading id="latest" title="Latest filings" sub="New 13F reports from tracked funds, newest first."
        right={<Link href="/funds/" className="press inline-flex h-10 items-center rounded-full border border-border px-4 text-[13px] font-medium text-text hover:border-border-strong">All {meta.fundsTracked} funds →</Link>} />
      <Card className="overflow-hidden">
        {!data && error && <LoadFailed what="the latest filings" />}
        <ul className="divide-y divide-border">
          {!rows
            ? !error && Array.from({ length: 8 }, (_, i) => <li key={i} className="flex h-[53px] items-center px-5"><Skeleton className="h-5 w-full" /></li>)
            : rows.map((f) => {
              const isNew = fresh(f.filedAt);
              return (
                // the fund name's link covers the whole row; the EDGAR link sits above it
                <li key={f.url} className="relative flex items-center gap-4 px-5 py-3.5 transition-colors duration-150 has-[a:hover]:bg-surface-2">
                  {anyFresh && <span className={cx("h-1.5 w-1.5 shrink-0 rounded-full", isNew ? "pulse-dot bg-buy" : "bg-transparent")} aria-hidden />}
                  <div className="min-w-0 flex-1">
                    <Link href={`/fund/${f.f}/`} className="block truncate text-[14px] font-medium text-text after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:rounded-[inherit] focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-[var(--focus)]">
                      {f.name}
                    </Link>
                    {/* phones: meta under the name so the name keeps its width */}
                    <div className="mt-0.5 text-[12px] text-muted sm:hidden">
                      {f.form === "13F-HR/A" ? "Amendment · " : ""}{quarterLabel(f.q)} · filed <span className="tabular-nums">{date(f.filedAt)}</span>
                    </div>
                  </div>
                  {/* the quarter is the useful part; "holdings report" is only worth saying when it is an amendment */}
                  <span className="hidden text-[12px] text-muted sm:inline">
                    {f.form === "13F-HR/A" ? `Amendment${f.amend ? ` · ${f.amend.toLowerCase()}` : ""} · ` : ""}{quarterLabel(f.q)}
                  </span>
                  {isNew && <span className="sr-only">New filing</span>}
                  <span className="num text-right text-[13px] text-text sm:w-[72px]">{money(f.v)}</span>
                  <a href={f.url} target="_blank" rel="noreferrer"
                    className="relative z-10 hidden w-[104px] items-center justify-end gap-1 text-right text-[12px] tabular-nums text-muted hover:text-text sm:flex"
                    aria-label={`${f.name} filing on SEC EDGAR, filed ${date(f.filedAt)} (opens in a new tab)`} title="Open the filing on SEC EDGAR">
                    {date(f.filedAt)}
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden><path d="M7 17 17 7M8 7h9v9" /></svg>
                  </a>
                </li>
              );
            })}
        </ul>
      </Card>
    </section>
  );
}

export { ChangeChip };
