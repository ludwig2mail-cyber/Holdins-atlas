"use client";
// Every fund's copycat, ranked. Sortable by any metric; a row click puts that fund in the featured chart.
import Link from "next/link";
import { useMemo, useState } from "react";
import { pct, signedPct } from "@/lib/format";
import type { ScoreRow } from "@/lib/types";
import { Card, EmptyState, FundAvatar, Term, cx } from "../ui";
import { MethodToggle } from "./controls";
import { ScoreTerm } from "./ScoreTerm";
import { BEST_DESC, COVERAGE_MIN, SCORABLE_MIN, SORT_LABEL, cashPeriods, excessOf, reasonText, shortOfPrices, sortRows, splitScored, totalPct, type Method, type SortKey } from "./util";

function Coverage({ r, className }: { r: ScoreRow; className?: string }) {
  const c = r.coverage ?? r.equal?.coverage ?? r.value?.coverage;
  if (c == null) return null;
  const cash = cashPeriods(r);
  return (
    <span className={cx("block text-[12px] text-muted", className)}>
      Price coverage <span className="num">{pct(c, 0)}</span>
      {cash > 0 && (
        <>
          {" "}
          <span className="whitespace-nowrap">
            · <span className="num">{cash}</span> of <span className="num">{r.periods}</span> in cash
          </span>
        </>
      )}
    </span>
  );
}

/** Funds the copycat cannot score: listed quietly, alphabetically, never ranked and never with a return figure. */
function NotScored({ rows }: { rows: ScoreRow[] }) {
  if (!rows.length) return null;
  return (
    <section aria-labelledby="unscored" className="mt-16 border-t border-border pt-8">
      <h3 id="unscored" className="text-[15px] font-medium text-text">
        Not scored: not enough price history for their largest holdings
      </h3>
      <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-muted">
        <span className="num">{rows.length}</span> {rows.length === 1 ? "fund is" : "funds are"} left out of the ranking. A fund is
        ranked only if at least <span className="num">{pct(SCORABLE_MIN, 0)}</span> of its filings had{" "}
        <span className="num">{pct(COVERAGE_MIN, 0)}</span> or more of their top-10 value priced on the copy date; otherwise a result
        would mostly measure missing prices. &ldquo;Copyable&rdquo; means at least <span className="num">{pct(COVERAGE_MIN, 0)}</span> of
        that filing&apos;s top-10 value was priced. Listed alphabetically, not by performance.
      </p>
      <ul className="mt-6 grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((r) => (
          <li key={r.slug} className="flex min-w-0 items-start gap-3 border-t border-border py-3">
            <FundAvatar initials={r.initials} size={28} className="mt-0.5 shrink-0 opacity-80" />
            <div className="min-w-0 flex-1">
              <Link href={`/fund/${r.slug}/`} className="block truncate text-[14px] font-medium text-text hover:underline hover:underline-offset-4">
                {r.name}
              </Link>
              <p className="mt-0.5 text-[12px] leading-relaxed text-muted">
                {shortOfPrices(r) ? (
                  <>
                    <span className="num">{r.scorablePeriods ?? 0}</span> of <span className="num">{r.periods}</span> filings copyable
                    {r.coverage != null && (
                      <>
                        {" "}· price coverage <span className="num">{pct(r.coverage, 0)}</span>
                      </>
                    )}
                  </>
                ) : (
                  reasonText(r.reason)
                )}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Excess({ v, max, className }: { v: number | null; max: number; className?: string }) {
  if (v == null) return <span className="text-muted">—</span>;
  const w = max > 0 ? Math.max(3, Math.min(50, (Math.abs(v) / max) * 50)) : 0;
  const up = v >= 0;
  return (
    <span className={cx("flex items-center gap-3", className)}>
      <span aria-hidden className="relative block h-[6px] min-w-0 flex-1 rounded-full bg-surface-3">
        <span className="absolute inset-y-[-3px] left-1/2 w-px bg-border-strong" />
        <span
          className={cx("absolute inset-y-0 rounded-full", up ? "left-1/2 bg-buy" : "right-1/2 bg-sell")}
          style={{ width: `${w}%` }}
        />
      </span>
      <span className={cx("num w-[64px] shrink-0 text-right text-[13px]", up ? "text-buy" : "text-sell")}>
        <span aria-hidden className="mr-1 text-[9px]">{up ? "▲" : "▼"}</span>
        {signedPct(v)}
      </span>
    </span>
  );
}

export default function Leaderboard({ rows, method, onMethod, selected, onSelect }: {
  rows: ScoreRow[]; method: Method; onMethod: (m: Method) => void; selected: string; onSelect: (slug: string) => void;
}) {
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "cagr", desc: true });
  const { scored, unscored } = useMemo(() => splitScored(rows), [rows]);
  const sorted = useMemo(() => sortRows(scored, method, sort.key, sort.desc), [scored, method, sort]);
  const maxEx = useMemo(() => Math.max(0, ...scored.map((r) => Math.abs(excessOf(r[method]) ?? 0))), [scored, method]);
  const beat = scored.filter((r) => (excessOf(r[method]) ?? -1) > 0).length;

  const clickSort = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: BEST_DESC[key] }));

  const th = (k: SortKey, className?: string) => {
    const active = sort.key === k;
    return (
      <th scope="col" aria-sort={active ? (sort.desc ? "descending" : "ascending") : "none"} className={cx("px-3 py-3 text-right font-medium", className)}>
        <button
          type="button"
          onClick={() => clickSort(k)}
          className={cx("press inline-flex items-center gap-1 whitespace-nowrap rounded-md text-[12px] uppercase tracking-[0.06em] transition-colors", active ? "text-text" : "text-muted hover:text-text")}
        >
          {SORT_LABEL[k]}
          <span aria-hidden className={cx("w-2 text-[9px]", !active && "opacity-0")}>{sort.desc ? "▼" : "▲"}</span>
        </button>
      </th>
    );
  };

  return (
    <section aria-labelledby="board" className="mb-20">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h2 id="board" className="text-[17px] font-semibold tracking-[-0.01em] text-text">Leaderboard</h2>
          <p className="mt-1 text-[13px] text-muted">
            {scored.length ? (
              <>
                <span className="num text-text">{beat}</span> of <span className="num">{scored.length}</span> scored copycats grew faster
                than <Term term="SPY">SPY</Term> over their full history. Select a fund to chart it.
              </>
            ) : (
              "No fund has enough price history to be ranked yet."
            )}
          </p>
        </div>
        <MethodToggle value={method} onChange={onMethod} />
      </div>

      {!scored.length ? (
        <EmptyState title="No ranked copycats yet">
          None of the tracked funds had enough of their largest holdings priced on the copy dates. They are listed below with the reason.
        </EmptyState>
      ) : (
      <>
      {/* below lg: sort picker + stacked cards (every metric stays sortable on phones and tablets) */}
      <div className="lg:hidden">
        <label htmlFor="sort-m" className="sr-only">Sort by</label>
        <div className="relative mb-3">
          <select
            id="sort-m"
            value={sort.key}
            onChange={(e) => {
              const k = e.target.value as SortKey;
              setSort({ key: k, desc: BEST_DESC[k] });
            }}
            className="h-10 w-full appearance-none rounded-[10px] border border-border bg-surface-2 pl-3 pr-9 text-[14px] text-text"
          >
            {(Object.keys(SORT_LABEL) as SortKey[]).map((k) => (
              <option key={k} value={k}>Sort: {SORT_LABEL[k]}{k === "vol" ? " (lowest first)" : ""}</option>
            ))}
          </select>
          <svg aria-hidden width="12" height="12" viewBox="0 0 12 12" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted">
            <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {sorted.map((r, i) => {
            const m = r[method];
            const on = r.slug === selected;
            return (
              <li key={r.slug}>
                <button
                  type="button"
                  onClick={() => onSelect(r.slug)}
                  aria-pressed={on}
                  className={cx("press block w-full rounded-[14px] border bg-surface p-4 text-left", on ? "border-accent/50" : "border-border")}
                >
                  <div className="flex items-center gap-3">
                    <span className="num w-5 shrink-0 text-[12px] text-muted"><span className="sr-only">Rank </span>{i + 1}</span>
                    <FundAvatar initials={r.initials} size={32} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium text-text">{r.name}</span>
                      <Coverage r={r} className="mt-0.5" />
                    </span>
                    <span className="text-right">
                      <span className="num block text-[17px] font-medium text-text">{pct(m?.cagr)}</span>
                      <span className="block text-[11px] text-muted">CAGR</span>
                    </span>
                  </div>
                  <div className="mt-3 flex items-center gap-3">
                    <span className="shrink-0 text-[11px] text-muted">vs SPY</span>
                    <Excess v={excessOf(m)} max={maxEx} className="min-w-0 flex-1" />
                  </div>
                  <dl className="mt-3 grid grid-cols-4 gap-2 text-[11px] text-muted">
                    <div><dt>Total</dt><dd className="num mt-0.5 text-[13px] text-text">{totalPct(m?.total_return)}</dd></div>
                    <div><dt>Drawdown</dt><dd className="num mt-0.5 text-[13px] text-text">{pct(m?.max_drawdown)}</dd></div>
                    <div><dt>Volatility</dt><dd className="num mt-0.5 text-[13px] text-text">{pct(m?.volatility)}</dd></div>
                    <div><dt>Hit rate</dt><dd className="num mt-0.5 text-[13px] text-text">{pct(m?.hit_rate, 0)}</dd></div>
                  </dl>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {/* lg+: sortable table */}
      <Card className="hidden overflow-hidden lg:block">
        <table className="w-full table-fixed border-collapse text-[14px]">
          <caption className="sr-only">Copycat results by fund, {method === "equal" ? "equal-weighted" : "value-weighted"}. Sorted by {SORT_LABEL[sort.key]}.</caption>
          <thead className="border-b border-border">
            <tr>
              <th scope="col" className="w-[44px] px-3 py-3 text-left text-[12px] font-medium text-muted"><span className="sr-only">Rank</span><span aria-hidden>#</span></th>
              <th scope="col" className="px-3 py-3 text-left text-[12px] font-medium uppercase tracking-[0.06em] text-muted">Fund</th>
              {th("cagr", "w-[88px]")}
              {th("excess", "w-[176px] xl:w-[236px]")}
              {th("total", "w-[128px]")}
              {th("mdd", "w-[136px]")}
              {th("vol", "w-[112px]")}
              {th("hit", "w-[96px]")}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {sorted.map((r, i) => {
              const m = r[method];
              const on = r.slug === selected;
              return (
                <tr
                  key={r.slug}
                  onClick={() => onSelect(r.slug)}
                  className={cx("cursor-pointer transition-colors duration-150", on ? "bg-accent-soft" : "hover:bg-surface-2")}
                >
                  <td className="num px-3 py-3 text-[12px] text-muted">{i + 1}</td>
                  <td className="px-3 py-3">
                    <button type="button" aria-pressed={on} onClick={(e) => { e.stopPropagation(); onSelect(r.slug); }}
                      className="flex w-full min-w-0 items-center gap-3 rounded-md text-left">
                      <FundAvatar initials={r.initials} size={28} />
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-text">{r.name}</span>
                        <Coverage r={r} />
                      </span>
                    </button>
                  </td>
                  <td className="num px-3 py-3 text-right text-text">{pct(m?.cagr)}</td>
                  <td className="px-3 py-3"><Excess v={excessOf(m)} max={maxEx} /></td>
                  <td className="num px-3 py-3 text-right text-text">{totalPct(m?.total_return)}</td>
                  <td className="num px-3 py-3 text-right text-text">{pct(m?.max_drawdown)}</td>
                  <td className="num px-3 py-3 text-right text-text">{pct(m?.volatility)}</td>
                  <td className="num px-3 py-3 text-right text-text">{pct(m?.hit_rate, 0)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      <p className="mt-3 text-[12px] leading-relaxed text-muted">
        Excess = copycat <Term term="CAGR">CAGR</Term> minus SPY&apos;s over the same dates. Max <Term term="drawdown">drawdown</Term> and{" "}
        <Term term="volatility">volatility</Term> are measured on weekly values; <Term term="hit rate">hit rate</Term> counts the
        filing-to-filing periods the copy could follow. <ScoreTerm term="price coverage">Price coverage</ScoreTerm> is the average
        share of each filing&apos;s top-10 value that had a price on the copy date; after a filing below{" "}
        <span className="num">{pct(COVERAGE_MIN, 0)}</span> the copy sits <ScoreTerm term="in cash">in cash</ScoreTerm> (no return)
        until the next one, which can flatten its line and its CAGR.
      </p>
      </>
      )}

      <NotScored rows={unscored} />
    </section>
  );
}
