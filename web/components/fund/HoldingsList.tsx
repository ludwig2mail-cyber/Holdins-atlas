"use client";
// Section 8: every stock position (collapsed by default unless the list is short) and, separately, listed options
// (the largest few, with "show all").
// Options are labelled Put/Call and never counted in stock weights.
import { useState } from "react";
import { count, quarterLabel } from "@/lib/format";
import type { FundQuarterDetail } from "@/lib/types";
import { ChangeChip, InlineBar, SectionHeading, Skeleton, Term, TickerLink, cx } from "../ui";
import { moneyFixed, pctFixed, plural } from "./util";

const OPEN_UP_TO = 20;
const OPTIONS_PREVIEW = 8;

export function HoldingsList({ detail, q, stale = false }: { detail: FundQuarterDetail | undefined; q: string; stale?: boolean }) {
  // null = not toggled yet: short lists start open (a 4-stock fund behind a disclosure is just an extra click)
  const [toggled, setOpen] = useState<boolean | null>(null);
  const [allOptions, setAllOptions] = useState(false);
  if (!detail) {
    return (
      <section aria-label="All holdings">
        <Skeleton className="mb-4 h-6 w-48" />
        <Skeleton className="h-[64px]" />
      </section>
    );
  }
  const { holdings, holdingsTotal, options, optionsTotal } = detail;
  const maxW = holdings[0]?.w ?? 1;
  const open = toggled ?? holdings.length <= OPEN_UP_TO;
  const shownOptions = allOptions ? options : options.slice(0, OPTIONS_PREVIEW);

  return (
    <section aria-labelledby="all-holdings" aria-busy={stale || undefined} className={cx("transition-opacity duration-200 ease-[var(--ease-out)]", stale && "opacity-50")}>
      <SectionHeading
        id="all-holdings"
        title="All holdings"
        sub={<>Every stock position in the {quarterLabel(detail.q)} filing, largest first{options.length ? <>, then <Term term="options">options</Term> on their own</> : null}.</>}
      />

      <div className="rounded-[14px] border border-border bg-surface">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="holdings-panel"
          onClick={() => setOpen(!open)}
          className="flex w-full items-center justify-between gap-4 rounded-[14px] px-5 py-4 text-left transition-colors duration-150 hover:bg-surface-2"
        >
          <span className="text-[14px] font-medium text-text">
            {open ? "Hide holdings" : <>Show all <span className="num">{holdings.length.toLocaleString("en-US")}</span> holdings</>}
            {holdingsTotal > holdings.length && (
              <span className="ml-2 text-[12px] font-normal text-muted">largest <span className="num">{holdings.length}</span> of <span className="num">{holdingsTotal.toLocaleString("en-US")}</span></span>
            )}
          </span>
          <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
            className={cx("shrink-0 text-muted transition-transform duration-200 ease-[var(--ease-out)]", open && "rotate-180")}>
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>

        {open && (
          <div id="holdings-panel" className="border-t border-border">
            <table className="hidden w-full table-fixed text-[13px] sm:table">
              <caption className="sr-only">Stock holdings in {quarterLabel(q)}</caption>
              <colgroup>
                <col className="w-[48px]" />
                <col />
                <col className="hidden w-[18%] md:table-column" />
                <col className="w-[13%]" />
                <col className="w-[12%]" />
                <col className="w-[18%]" />
                <col className="w-[96px]" />
              </colgroup>
              <thead>
                <tr className="border-b border-border text-[12px] uppercase tracking-[0.06em] text-muted">
                  <th scope="col" className="py-3 pl-5 text-left font-medium">#</th>
                  <th scope="col" className="px-4 py-3 text-left font-medium">Stock</th>
                  <th scope="col" className="hidden px-4 py-3 text-left font-medium md:table-cell">Sector</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Shares</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Value</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Weight</th>
                  <th scope="col" className="py-3 pr-5 text-right font-medium">Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {holdings.map((h, i) => (
                  <tr key={h.k} className="transition-colors duration-150 hover:bg-surface-2">
                    <td className="num py-2.5 pl-5 text-faint">{i + 1}</td>
                    <td className="min-w-0 px-4 py-2.5"><TickerLink s={h.s} t={h.t} n={h.n} className="max-w-full" /></td>
                    <td className="hidden truncate px-4 py-2.5 text-muted md:table-cell">{h.sec ?? "—"}</td>
                    <td className="num px-4 py-2.5 text-right text-muted">{count(h.sh)}{h.st === "PRN" ? " prn" : ""}</td>
                    <td className="num px-4 py-2.5 text-right text-text">{moneyFixed(h.v)}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end gap-3">
                        <InlineBar value={h.w} max={maxW} className="max-w-[56px]" />
                        <span className="num w-[52px] text-right text-text">{pctFixed(h.w, 2)}</span>
                      </div>
                    </td>
                    <td className="py-2.5 pr-5 text-right"><ChangeChip c={h.c} /></td>
                  </tr>
                ))}
              </tbody>
            </table>

            <ol className="divide-y divide-border sm:hidden">
              {holdings.map((h) => (
                <li key={h.k} className="px-4 py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <TickerLink s={h.s} t={h.t} n={h.n} className="text-[14px]" />
                    <span className="num shrink-0 text-[14px] text-text">{pctFixed(h.w, 2)}</span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-3 text-[12px] text-muted">
                    <span className="num">{moneyFixed(h.v)} · {count(h.sh)} {h.st === "PRN" ? "prn" : "sh"}</span>
                    <ChangeChip c={h.c} />
                  </div>
                </li>
              ))}
            </ol>
            {holdingsTotal > holdings.length && (
              <p className="border-t border-border px-5 py-3 text-[12px] text-muted">
                The remaining <span className="num">{(holdingsTotal - holdings.length).toLocaleString("en-US")}</span> smaller positions are in the full filing on SEC EDGAR.
              </p>
            )}
          </div>
        )}
      </div>

      {options.length > 0 && (
        <div className="mt-8">
          <h3 className="text-[15px] font-semibold text-text">Options</h3>
          <p className="mb-3 mt-1 text-[13px] text-muted">
            {plural(optionsTotal, "listed option position")}. Excluded from every weight on this page. 13F reports the value of the
            underlying shares, not what the options cost.
          </p>
          <div className="rounded-[14px] border border-border bg-surface">
            <ul className="divide-y divide-border">
              {shownOptions.map((o) => (
                <li key={`${o.k}-${o.pc}`} className="grid grid-cols-[56px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 sm:grid-cols-[64px_minmax(0,1fr)_auto_96px] sm:gap-6 sm:px-5">
                  <span className="inline-flex h-[22px] w-[44px] items-center justify-center rounded-full border border-border-strong text-[11px] font-semibold uppercase tracking-[0.04em] text-text">
                    {o.pc}
                  </span>
                  <TickerLink s={o.s} t={o.t} n={o.n} className="text-[13px]" />
                  <span className="hidden whitespace-nowrap text-right text-[12px] text-muted sm:block"><span className="num">{count(o.sh)}</span> shares underlying</span>
                  <span className="num text-right text-[13px] text-text">{moneyFixed(o.v)}</span>
                </li>
              ))}
            </ul>
            {(options.length > OPTIONS_PREVIEW || optionsTotal > options.length) && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-[12px] text-muted sm:px-5">
                <span>
                  Showing <span className="num">{shownOptions.length}</span> of <span className="num">{optionsTotal.toLocaleString("en-US")}</span>, largest underlying value first
                  {optionsTotal > options.length && allOptions ? <> (the rest are in the full filing)</> : null}.
                </span>
                {options.length > OPTIONS_PREVIEW && (
                  <button type="button" aria-expanded={allOptions} onClick={() => setAllOptions((x) => !x)}
                    className="press inline-flex h-10 items-center rounded-full border border-border px-4 font-medium text-text hover:border-border-strong sm:h-8 sm:px-3">
                    {allOptions ? "Show fewer" : `Show all ${options.length}`}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
