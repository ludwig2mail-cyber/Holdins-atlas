"use client";
// Fund page: one calm block per idea, top to bottom. The global quarter picks the filing shown;
// if the fund did not file that quarter, the nearest earlier filing is shown and the page says so.
import { useMemo, useRef } from "react";
import { useData } from "@/lib/data";
import { count, date, money, pct, quarterLabel } from "@/lib/format";
import { useQuarter } from "@/lib/state";
import type { Fund, FundIndexEntry, FundQuarter, FundQuarterDetail } from "@/lib/types";
import { ShareButton, ShareFrame } from "../ShareFrame";
import { DataNote, FundAvatar, Label, PageHeader, StarButton, StyleTag, Term } from "../ui";
import { Concentration } from "./Concentration";
import { CopycatTeaser } from "./CopycatTeaser";
import { HistorySection } from "./HistorySection";
import { HoldingsList } from "./HoldingsList";
import { HoldingsMap } from "./HoldingsMap";
import { MovesTable } from "./MovesTable";
import { SectorMix } from "./SectorMix";
import { edgarUrl, resolveQuarter, secLabel } from "./util";

export default function FundView({ entry, quarters }: { entry: FundIndexEntry; quarters: FundQuarter[] }) {
  const { quarter, setQuarter } = useQuarter();
  const filed = useMemo(() => quarters.map((x) => x.q), [quarters]);
  const r = resolveQuarter(filed, quarter, entry.name);
  const fq = quarters.find((x) => x.q === r.q) ?? quarters[quarters.length - 1];
  const { data: fund } = useData<Fund>(`fund/${entry.slug}.json`);
  const { data: detail, loading: detailLoading } = useData<FundQuarterDetail>(`fund/${entry.slug}/${fq.q}.json`);
  // While the next quarter's file loads, the previous one stays on screen (dimmed) and is labelled with ITS quarter,
  // so a heading never claims a quarter the rows do not come from.
  const dq = detail?.q ?? fq.q;
  const stale = detailLoading && !!detail;
  const prevQ = filed[filed.indexOf(dq) - 1] ?? null;

  return (
    <div className="page-enter">
      {/* The fallback notice sits right under the title, before any figure from the older filing, so it is read first. */}
      <FundHeader
        entry={entry}
        fq={fq}
        fund={fund}
        notice={r.note && (
          <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-border bg-surface-2 px-5 py-4 text-[13px] text-muted">
            <span>{r.note}</span>
            <button
              type="button"
              onClick={() => setQuarter(fq.q)}
              className="press inline-flex h-10 items-center rounded-full border border-border px-4 text-[12px] font-medium text-text hover:border-border-strong sm:h-8 sm:px-3"
            >
              View the site in {quarterLabel(fq.q)}
            </button>
          </div>
        )}
      />

      <HoldingsMap fund={fund} q={fq.q} name={entry.name} />
      <HistorySection fund={fund} q={fq.q} name={entry.name} />
      <MovesTable detail={detail} q={dq} prevQ={prevQ} stale={stale} />
      <Concentration fq={fq} slug={entry.slug} />
      <SectorMix sectors={fund?.sectors[fq.q]} loading={!fund} q={fq.q} />
      <CopycatTeaser fund={fund} name={entry.name} />
      <HoldingsList detail={detail} q={dq} stale={stale} />
    </div>
  );
}

function FundHeader({ entry, fq, fund, notice }: { entry: FundIndexEntry; fq: FundQuarter; fund: Fund | undefined; notice?: React.ReactNode }) {
  const shareRef = useRef<HTMLDivElement>(null);
  const hasOptionValue = fq.value > fq.stockValue * 1.001;
  const amended = fq.lastFiledAt && fq.lastFiledAt !== fq.filedAt;
  const top5 = fund?.treemaps[fq.q]?.slice(0, 5);

  const stats: { label: React.ReactNode; value: React.ReactNode; sub: React.ReactNode }[] = [
    {
      label: "Stock portfolio",
      value: money(fq.stockValue),
      sub: hasOptionValue ? <><span className="num">{money(fq.value)}</span> incl. <Term term="options">options</Term></> : "Long US stocks only",
    },
    {
      label: "Stock positions",
      value: count(fq.n),
      sub: fq.nOptions > 0 ? <>+ <span className="num">{fq.nOptions.toLocaleString("en-US")}</span> <Term term="options">option</Term> position{fq.nOptions === 1 ? "" : "s"}</> : "No options reported",
    },
    {
      label: "Filed",
      // Year set small and muted (and the value 22px on phones) so the date fits a half-width cell at 375px.
      value: (
        <>
          {date(fq.filedAt).replace(/, \d{4}$/, "")}
          <span className="text-[0.55em] tracking-normal text-muted">, {fq.filedAt.slice(0, 4)}</span>
        </>
      ),
      sub: <>Quarter ended <span className="whitespace-nowrap">{date(fq.period)}</span>{amended ? <> · amended <span className="whitespace-nowrap">{date(fq.lastFiledAt)}</span></> : null}</>,
    },
    {
      label: "SEC CIK",
      value: (
        <a href={edgarUrl(fq.cik || entry.cik)} target="_blank" rel="noreferrer" className="hover:underline hover:decoration-border-strong hover:underline-offset-4">
          {fq.cik || entry.cik}
          <span aria-hidden className="ml-1 text-[16px] text-muted">↗</span>
          <span className="sr-only"> (SEC EDGAR, opens in a new tab)</span>
        </a>
      ),
      sub: "All 13F filings on EDGAR",
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow={
          <div className="flex items-center gap-3">
            <FundAvatar initials={entry.initials} size={44} />
            <StyleTag style={entry.style} />
          </div>
        }
        title={entry.name}
        sub={
          <>
            <span className="text-text">Managed by {entry.manager}.</span> {entry.description}
          </>
        }
        right={
          <div className="flex items-center gap-2">
            <StarButton kind="funds" id={entry.slug} label={entry.name} />
            {/* always rendered so the header does not shift when the fund file arrives; a click before then is a no-op */}
            <ShareButton target={shareRef} filename={`${entry.slug}-${fq.q}`} />
          </div>
        }
      />

      {notice}
      <section aria-label="At a glance" className="mb-4 grid grid-cols-2 gap-px overflow-hidden rounded-[14px] border border-border bg-border lg:grid-cols-4">
        {stats.map((s, i) => (
          <div key={i} className="min-w-0 bg-bg px-4 py-6 sm:px-6">
            <Label>{s.label}</Label>
            <div className="fig mt-3 truncate text-[22px] font-medium leading-none tracking-[-0.02em] text-text sm:text-[30px]">{s.value}</div>
            <div className="mt-2 text-[12px] text-muted">{s.sub}</div>
          </div>
        ))}
      </section>
      <div className="mb-16">
        <DataNote quarter={fq.q} filed={fq.filedAt} />
      </div>

      {top5 && (
        <ShareFrame ref={shareRef} eyebrow={`${quarterLabel(fq.q)} · 13F holdings`} footer={`From SEC Form 13F filed ${date(fq.filedAt)} · weights are shares of the reported stock portfolio · not investment advice`}>
          <div className="flex items-center gap-6">
            <FundAvatar initials={entry.initials} size={84} />
            <div className="min-w-0">
              <div style={{ fontSize: 52, fontWeight: 600, letterSpacing: "-0.025em", lineHeight: 1.05 }}>{entry.name}</div>
              <div style={{ fontSize: 24, color: "var(--muted)", marginTop: 8 }}>{entry.manager}</div>
            </div>
          </div>
          <div className="mt-14 grid grid-cols-[300px_1fr] gap-16">
            <div>
              <div style={{ fontSize: 16, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.06em" }}>Stock portfolio</div>
              <div className="fig" style={{ fontSize: 64, fontWeight: 500, marginTop: 12, lineHeight: 1, letterSpacing: "-0.02em" }}>{money(fq.stockValue)}</div>
              <div style={{ fontSize: 20, color: "var(--muted)", marginTop: 14 }}>{count(fq.n)} stock positions</div>
            </div>
            <div className="flex flex-col gap-4">
              {top5.map((t) => (
                <div key={t.k} className="grid grid-cols-[200px_1fr_90px] items-center gap-5" style={{ fontSize: 22 }}>
                  <span className="num truncate" style={{ fontWeight: 600 }}>{secLabel(t, 16)}</span>
                  <span style={{ height: 10, borderRadius: 6, background: "var(--surface-3)", overflow: "hidden" }}>
                    <span style={{ display: "block", height: "100%", width: `${Math.max(2, (t.w / top5[0].w) * 100)}%`, background: "var(--accent)", borderRadius: 6 }} />
                  </span>
                  <span className="num text-right">{pct(t.w)}</span>
                </div>
              ))}
            </div>
          </div>
        </ShareFrame>
      )}
    </>
  );
}
