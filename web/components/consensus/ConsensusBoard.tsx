"use client";
// The Consensus Board: which stocks several tracked funds bought in the same quarter.
// Quarter comes from the global selector (and the scrubber here); filters recount buyers client-side.
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useData } from "@/lib/data";
import { confettiOnce } from "@/lib/delight";
import { date, money, quarterLabel } from "@/lib/format";
import { useQuarter, useReducedMotion } from "@/lib/state";
import type { ConsensusRow } from "@/lib/types";
import TimeMachine from "../TimeMachine";
import { Card, DataNote, EmptyState, SectionHeading, Skeleton, Term, cx } from "../ui";
import { sliceRows, type BoardSlice } from "./board-slice";
import { ConsensusTable, type Origin } from "./ConsensusTable";
import { CHART_MAX, CHART_MAX_PHONE, DEFAULT_FILTERS, chartCut, derive, int, label, usePhone, type ChartCut, type Derived, type Filters, type FundInfo } from "./compute";
import { FilterBar } from "./Filters";

const BubbleChart = dynamic(() => import("./BubbleChart"), { ssr: false, loading: () => <Skeleton className="h-[340px] sm:h-[440px]" /> });
const NetworkGraph = dynamic(() => import("./NetworkGraph"), { ssr: false, loading: () => <Skeleton className="h-[330px] sm:h-[520px]" /> });

const BIG = 10; // "10+ funds together" earns the one-time confetti
const CONFETTI = "consensus-10";

export default function ConsensusBoard({ fundList, initial }: {
  /** every tracked fund (the board needs only these fields) */
  fundList: FundInfo[];
  /** the latest quarter's default view, rendered at build time while the full board loads */
  initial?: BoardSlice;
}) {
  const router = useRouter();
  const { quarter, quarters, setQuarter, meta } = useQuarter();
  // the full board is its own file, so pages that only show headlines never download it
  const { data: board, loading } = useData<ConsensusRow[]>(`consensus/${quarter}.json`);
  // the quarter of the board on screen (useData keeps the previous quarter's rows while the next one loads)
  const [boardQ, setBoardQ] = useState(quarter);
  if (board && !loading && boardQ !== quarter) setBoardQ(quarter);
  // what the headings name: the quarter of the rows on screen, so a quarter switch never labels the old rows with
  // the new quarter while its board loads (the selector and scrubber already show the new one)
  const shownQ = board ? boardQ : quarter;
  const info = meta.quarterInfo[shownQ];

  const funds = useMemo(() => new Map<string, FundInfo>(fundList.map((f) => [f.slug, f])), [fundList]);

  const [filters, setFiltersState] = useState<Filters>(DEFAULT_FILTERS);
  const userFiltered = useRef(false);
  const setFilters = (f: Filters) => {
    userFiltered.current = true;
    setFiltersState(f);
  };

  // Until the full board arrives, the build-time slice stands in for it, but only in the default view: it holds
  // just the first rows of that view, so any other filter waits (skeletons) for the full board.
  const head = !board && initial?.q === quarter ? initial : undefined;
  const headRows = useMemo(() => (initial ? sliceRows(initial) : undefined), [initial]);
  const source = board ?? (head && isDefault(filters) ? headRows : undefined);
  const partial = !board && source !== undefined;
  const boardSize = board?.length ?? head?.all;

  const rows = useMemo(() => (source ? derive(source, funds, filters) : []), [source, funds, filters]);
  // rows per buyer count (index = funds buying); from the server while only the slice is here
  const counts = useMemo(() => (partial && head ? head.counts : countBuyers(rows)), [partial, head, rows]);
  const total = partial && head ? head.counts.reduce((a, n) => a + n, 0) : rows.length;
  // the chart and the network plot only the broadest rows; the table pages through all of them
  const phone = usePhone();
  const chart = useMemo(() => chartCut(rows, phone ? CHART_MAX_PHONE : CHART_MAX), [rows, phone]);
  const plotted = chart.plotted;
  const top15 = useMemo(() => rows.slice(0, 15), [rows]);
  const sectors = useMemo(() => {
    const s = new Set(board ? board.map((r) => r.sec) : (head?.sectors ?? []));
    if (filters.sector) s.add(filters.sector);
    return [...s].sort((a, b) => (a === "Unclassified" ? 1 : b === "Unclassified" ? -1 : a.localeCompare(b)));
  }, [board, head, filters.sector]);

  // A filter the reader chose surfaced a stock bought by 10+ funds: celebrate once, ever.
  // (A filter chosen while only the slice is here is judged once the full board arrives.)
  useEffect(() => {
    if (!userFiltered.current || !source) return;
    userFiltered.current = false;
    if (rows.some((r) => r.buyers >= BIG)) confettiOnce(CONFETTI);
  }, [rows, source]);

  // expanded rows; value = animate the opening (false when opened from the keyboard)
  const [open, setOpen] = useState<Map<string, boolean>>(() => new Map());
  const toggleRow = (r: Derived, animate: boolean, at: Origin) => {
    const opening = !open.has(r.k);
    setOpen((m) => {
      const next = new Map(m);
      if (next.has(r.k)) next.delete(r.k);
      else next.set(r.k, animate);
      return next;
    });
    if (opening && r.buyers >= BIG) confettiOnce(CONFETTI, at);
  };

  // a bubble without a stock page opens (and scrolls to) its table row; n re-triggers the scroll on repeat clicks
  const reduced = useReducedMotion();
  const [reveal, setReveal] = useState<{ k: string; n: number } | null>(null);
  useEffect(() => {
    if (!reveal) return;
    const el = [...document.querySelectorAll<HTMLElement>(`[data-cons-key="${CSS.escape(reveal.k)}"]`)].find((x) => x.offsetParent !== null);
    (el ?? document.getElementById("cons-table"))?.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
  }, [reveal, reduced]);

  const onPick = (r: Derived, at: Origin) => {
    if (r.buyers >= BIG) confettiOnce(CONFETTI, at);
    if (r.s) {
      router.push(`/stock/${r.s}/`);
      return;
    }
    setOpen((m) => new Map(m).set(r.k, true));
    setReveal((p) => ({ k: r.k, n: (p?.n ?? 0) + 1 }));
  };

  const [showNet, setShowNet] = useState(false);

  const firstQuarter = boardSize === 0 && quarters.indexOf(boardQ) === 0;
  const filtered = filters.styles.length > 0;
  // how the chart note names the buyers it counts
  const who = `${filtered ? "of the selected funds" : "funds"}${filters.newOnly ? " as a new position" : ""}`;
  const big = counts.slice(BIG).reduce((a, n) => a + n, 0);

  /** One empty state for the whole board: a first quarter has nothing to compare, otherwise the filters are too tight. */
  function emptyState() {
    if (firstQuarter) {
      return (
        <EmptyState title="Nothing to compare yet">
          Buying is measured against the previous quarter, and {quarterLabel(shownQ)} is the first one on record. Step forward a quarter to see the board.
        </EmptyState>
      );
    }
    const scope = [
      filtered ? "of the selected funds" : "tracked funds",
      filters.newOnly ? "as a new position" : "",
      filters.sector ? `in ${filters.sector}` : "",
    ].filter(Boolean).join(" ");
    return (
      <EmptyState title="No stock matches these filters">
        No stock was bought by <span className="num">{filters.minFunds}+</span> {scope} in {quarterLabel(shownQ)}.{" "}
        <button type="button" onClick={() => setFilters(DEFAULT_FILTERS)} className="font-medium text-text underline underline-offset-4">Reset filters</button>
      </EmptyState>
    );
  }

  return (
    <>
      {/* 1. Quarter + filters */}
      <Card as="section" aria-label="Quarter and filters" className="mb-12 p-4 sm:p-5">
        <TimeMachine quarters={quarters} value={quarter} onChange={setQuarter} />
        <div className="my-4 h-px bg-border" />
        <FilterBar value={filters} onChange={setFilters} sectors={sectors} />
      </Card>

      {/* 2. Bubble chart */}
      <section aria-labelledby="cons-chart" className="mb-16">
        <SectionHeading
          id="cons-chart"
          title={`Where the funds agreed in ${quarterLabel(shownQ)}`}
          sub={!source ? <Skeleton className="h-4 w-72" /> : rows.length > 0 ? <Lead rows={rows} counts={counts} filtered={filtered} newOnly={filters.newOnly} /> : undefined}
          right={source && rows.length > 0 ? (
            <div className="num text-[13px] text-muted">
              <span className="text-text">{int(total)}</span> stock{total === 1 ? "" : "s"}
              {big > 0 && <> · <span className="text-text">{big}</span> bought by {BIG}+ funds</>}
            </div>
          ) : undefined}
        />
        {source && rows.length === 0 ? (
          emptyState()
        ) : (
          <Card className="p-4 sm:p-6">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[12px] text-muted">
              <span>$ added this quarter</span>
              <span className="flex items-center gap-2">
                <span aria-hidden className="flex items-center gap-1">
                  <span className="inline-block h-2 w-2 rounded-full border border-accent bg-accent/45" />
                  <span className="inline-block h-3.5 w-3.5 rounded-full border border-accent bg-accent/45" />
                </span>
                Size = funds holding at quarter end
              </span>
            </div>
            <div className="relative">
              {source ? (
                <BubbleChart
                  rows={plotted}
                  funds={funds}
                  fundsTracked={meta.fundsTracked}
                  onPick={onPick}
                  compact={phone}
                  ariaLabel={chartLabel(rows, counts, chart, who, shownQ)}
                />
              ) : (
                <Skeleton className="h-[340px] sm:h-[440px]" />
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[12px] text-muted">
              <span className="hidden sm:inline">Hover for details · click a bubble to open the stock</span>
              <span className="sm:hidden">Tap a bubble for details, tap again to open it</span>
              {/* the x-axis title: on phones it wraps, so it goes first and right-aligned, directly under the axis */}
              <span className="order-first ml-auto sm:order-none">Funds buying →</span>
            </div>
            {total > plotted.length && (
              <p className="mt-3 border-t border-border pt-3 text-[12px] text-muted">
                <PlotNote counts={counts} chart={chart} who={who} /> The table below lists all of them.
              </p>
            )}
          </Card>
        )}
      </section>

      {/* 3. Ranked table (and the network) only when there is something to rank; the empty state above says why not */}
      {!(source && rows.length === 0) && <>
      <section id="cons-table" aria-labelledby="cons-rank" className="mb-16 scroll-mt-24">
        <SectionHeading
          id="cons-rank"
          title="Ranked by agreement"
          sub="Most funds buying first, then dollars added. Open a row to see who bought."
          right={
            <div className="flex items-center gap-4 text-[12px] text-muted" aria-hidden>
              <span className="flex items-center gap-1.5"><span className="h-[7px] w-[7px] rounded-full bg-accent" />✦ New position</span>
              <span className="flex items-center gap-1.5"><span className="h-[7px] w-[7px] rounded-full bg-buy" />▲ Added shares</span>
            </div>
          }
        />
        {!source ? (
          <Card className="divide-y divide-border">
            {Array.from({ length: 8 }, (_, i) => <div key={i} className="px-5 py-4"><Skeleton className="h-6" /></div>)}
          </Card>
        ) : (
          <ConsensusTable rows={rows} total={partial ? total : undefined} funds={funds} open={open} onToggle={toggleRow} reveal={reveal?.k ?? null} />
        )}
      </section>

      {/* 4. Optional network */}
      <section aria-labelledby="cons-net" className="mb-16">
        <SectionHeading
          id="cons-net"
          title="Who agrees with whom"
          sub={
            <>
              The {top15.length === 1 ? "broadest consensus stock" : <><span className="num">{top15.length || 15}</span> broadest consensus stocks</>} under
              the current filters and the funds that bought them.{" "}
              <span className="hidden sm:inline">Hover a node to highlight its links.</span>
            </>
          }
          right={
            <button type="button" aria-expanded={showNet} aria-controls="cons-net-panel" onClick={() => setShowNet((s) => !s)}
              className={cx("press inline-flex h-10 items-center gap-2 rounded-full border px-4 text-[13px] font-medium sm:h-9",
                showNet ? "border-border-strong bg-surface-2 text-text" : "border-border text-text hover:border-border-strong")}>
              {showNet ? "Hide network" : "Show fund ↔ stock network"}
            </button>
          }
        />
        {showNet && (
          <Card id="cons-net-panel" className="p-2 sm:p-4">
            {/* the slice carries no buyer lists, so the network waits for the full board */}
            {partial ? (
              <Skeleton className="h-[330px] sm:h-[520px]" />
            ) : top15.length > 0 ? (
              <NetworkGraph rows={top15} funds={funds} compact={phone} />
            ) : (
              <div className="px-4 py-12 text-center text-[13px] text-muted">No consensus stocks to connect under these filters.</div>
            )}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 px-3 pb-2 text-[12px] text-muted">
              <span className="flex items-start gap-1.5"><span aria-hidden className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-accent" />Stock, ranked clockwise from the top (size = funds buying)</span>
              <span className="flex items-center gap-1.5"><span aria-hidden className="h-2 w-2 rounded-full border border-muted bg-surface-3" />Fund</span>
              <span>{phone ? "Tap" : "Click"} a node to open it</span>
            </div>
          </Card>
        )}
      </section>

      </>}

      {/* 5. Provenance */}
      <footer className="space-y-2 border-t border-border pt-6">
        <DataNote
          quarter={shownQ}
          extra={info ? <><span className="num">{info.filed}</span> of <span className="num">{meta.fundsTracked}</span> funds filed · <Term term="filing deadline">deadline</Term> {date(info.deadline)}</> : undefined}
        />
        <p className="text-[12px] text-muted">
          A buy = new position or added shares vs the previous quarter (split-adjusted). <Term term="options">Options</Term> excluded.
          The board covers every stock that at least 2 tracked funds bought in the quarter
          {boardSize !== undefined && !firstQuarter ? <> (<span className="num">{int(boardSize)}</span> in {quarterLabel(shownQ)}, ETFs included, before filters)</> : null};
          style and new-position filters recount each stock&apos;s buyers from the full list of funds.
          Historical data, not investment advice.
        </p>
      </footer>
    </>
  );
}

function Lead({ rows, counts, filtered, newOnly }: { rows: Derived[]; counts: number[]; filtered: boolean; newOnly: boolean }) {
  if (!rows.length) return <>No stock cleared the filters this quarter.</>;
  const n = rows[0].buyers;
  const tied = rows.filter((r) => r.buyers === n);
  const nTied = counts[n] ?? tied.length;
  const who = filtered ? "of the selected funds" : "tracked funds";
  const verb = newOnly ? "opened new positions in" : "bought";
  const name = (r: Derived) => (r.t ? `${r.n} (${r.t})` : r.n);
  const N = <span className="num">{n}</span>;
  if (nTied === 1) {
    return <>{N} {who} {verb} <span className="text-text">{name(tied[0])}</span>, adding <span className="num">{money(tied[0].added)}</span>: the broadest agreement of the quarter.</>;
  }
  if (nTied <= 3) {
    const names = tied.map(name);
    return <>{N} {who} each {verb} <span className="text-text">{names.slice(0, -1).join(", ")} and {names[names.length - 1]}</span>: the broadest agreement of the quarter.</>;
  }
  return <><span className="num">{nTied}</span> stocks were each {newOnly ? "opened as a new position by" : "bought by"} {N} {who}, led by <span className="text-text">{name(tied[0])}</span> (<span className="num">{money(tied[0].added)}</span> added).</>;
}

/** Rows per buyer count (index = funds buying). */
function countBuyers(rows: Derived[]): number[] {
  const out: number[] = [];
  for (const r of rows) out[r.buyers] = (out[r.buyers] ?? 0) + 1;
  return Array.from(out, (n) => n ?? 0);
}

function isDefault(f: Filters): boolean {
  const d = DEFAULT_FILTERS;
  return f.styles.length === 0 && f.minFunds === d.minFunds && f.sector === d.sector && f.newOnly === d.newOnly && f.excludeEtf === d.excludeEtf;
}

/** Says exactly which stocks the chart plots when it cannot plot them all. `counts`: rows per buyer count. */
function plotText(counts: number[], { plotted, cut, from }: ChartCut, funds: string): string {
  const n = int(plotted.length), of = int(counts.reduce((a, c) => a + c, 0));
  if (cut === null) return `Plotting the ${n} stocks bought by ${from} or more ${funds}, out of ${of}, so the chart stays readable.`;
  const inCut = counts[cut] ?? 0;
  const shown = plotted.filter((r) => r.buyers === cut).length;
  const head = plotted.length - shown;
  return head > 0
    ? `Plotting ${n} of ${of} stocks so the chart stays readable: all ${int(head)} bought by ${cut + 1} or more ${funds}, and the ${int(shown)} of the ${int(inCut)} bought by ${cut} with the most $ added.`
    : `Plotting the ${n} stocks with the most $ added among the ${int(inCut)} bought by ${cut} ${funds} (${of} in all), so the chart stays readable.`;
}

/** The same sentence on screen, with its figures in the mono numeral face. */
function PlotNote({ counts, chart, who }: { counts: number[]; chart: ChartCut; who: string }) {
  return <>{plotText(counts, chart, who).split(/(\d+(?:,\d{3})*)/).map((part, i) => (i % 2 ? <span key={i} className="num text-text">{part}</span> : part))}</>;
}

function chartLabel(rows: Derived[], counts: number[], chart: ChartCut, who: string, q: string): string {
  if (!rows.length) return `Consensus bubble chart for ${quarterLabel(q)}: no stocks match.`;
  const top = rows.slice(0, 3).map((r) => `${label(r, 30)} (${r.buyers} funds, ${money(r.added)})`).join("; ");
  const total = counts.reduce((a, n) => a + n, 0);
  const what = chart.plotted.length < total ? plotText(counts, chart, who) : `Plotting all ${int(total)} stocks.`;
  return `Bubble chart of consensus stocks in ${quarterLabel(q)}, by funds buying and dollars added. ${what} Top: ${top}. The table below lists every stock.`;
}
