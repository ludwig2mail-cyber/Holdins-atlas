"use client";
// Section 2: the stocks the picked funds have in common, weights side by side.
// Positions only one fund holds stay folded away below.
import { useState } from "react";
import { count } from "@/lib/format";
import { Card, EmptyState, TickerLink, cx } from "../ui";
import type { Comparison, Row } from "./compute";
import type { Side } from "./OverlapSummary";
import { SeriesBar, Swatch } from "./palette";

const FIRST = 12;

/** Portfolio weight with one fixed decimal so a column lines up ("6.0%", not "6%"); a held sliver reads "<0.1%", never "0%". */
function wPct(w: number): string {
  return w < 0.0005 ? "<0.1%" : `${(w * 100).toFixed(1)}%`;
}
/** The "Only in …" summary: a whole portfolio reads "100%", not "100.0%" (nothing shared, so it is exact). */
function sharePct(w: number, sharedWeight: number): string {
  return sharedWeight === 0 && w >= 0.9995 ? "100%" : wPct(w);
}

export function SharedHoldings({ sides, cmp }: { sides: Side[]; cmp: Comparison }) {
  const [all, setAll] = useState(false);
  const rows = all ? cmp.shared : cmp.shared.slice(0, FIRST);
  const max = Math.max(0.0001, ...cmp.shared.flatMap((r) => r.w));
  const three = sides.length === 3;
  const cols = three
    ? "sm:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))_56px]"
    : "sm:grid-cols-[minmax(0,1.4fr)_repeat(2,minmax(0,1fr))]";

  return (
    <div className="space-y-4">
      {cmp.shared.length === 0 ? (
        <EmptyState title="Nothing in common">
          These portfolios do not share a single listed stock this quarter. Their sector weights below can still lean the same way.
        </EmptyState>
      ) : (
        <Card>
          <div role="table" aria-label="Shared holdings with each fund's portfolio weight" className="text-[14px]">
            <div role="rowgroup" className="hidden border-b border-border sm:block">
              <div role="row" className={cx("grid items-end gap-6 px-6 py-3", cols)}>
                <span role="columnheader" className="text-[12px] font-medium uppercase tracking-[0.06em] text-muted">Stock</span>
                {sides.map((s, i) => (
                  <span key={s.slug} role="columnheader" className="flex min-w-0 items-center gap-2 text-[12px] font-medium text-muted">
                    <Swatch i={i} />
                    <span className="truncate">{s.name}</span>
                  </span>
                ))}
                {three && <span role="columnheader" className="text-right text-[12px] font-medium text-muted">Held by</span>}
              </div>
            </div>
            <div role="rowgroup" className="divide-y divide-border">
              {rows.map((r) => (
                <SharedRow key={r.k} r={r} sides={sides} max={max} cols={cols} three={three} />
              ))}
            </div>
          </div>
          {cmp.shared.length > FIRST && (
            <div className="border-t border-border px-5 py-1 sm:px-6">
              <button
                type="button"
                onClick={() => setAll((v) => !v)}
                aria-expanded={all}
                className="press -ml-3 inline-flex h-10 items-center rounded-full px-3 text-[13px] font-medium text-accent hover:bg-accent-soft"
              >
                {all ? "Show fewer" : `Show all ${cmp.shared.length} shared stocks`}
              </button>
            </div>
          )}
        </Card>
      )}

      <div className="space-y-2">
        {sides.map((s, i) => (
          <OnlyIn key={s.slug} side={s} i={i} rows={cmp.only[i]} total={Math.max(0, s.n - cmp.shared.filter((r) => r.has[i]).length)}
            sharedWeight={cmp.shared.reduce((t, r) => t + r.w[i], 0)}
          />
        ))}
      </div>
    </div>
  );
}

function SharedRow({ r, sides, max, cols, three }: { r: Row; sides: Side[]; max: number; cols: string; three: boolean }) {
  return (
    <div role="row" className={cx("grid grid-cols-1 gap-3 px-5 py-4 sm:items-center sm:gap-6 sm:px-6", cols)}>
      <div role="cell" className="flex min-w-0 items-center justify-between gap-3">
        <TickerLink s={r.s} t={r.t} n={r.n} className="text-[14px]" />
        {three && <span className="num shrink-0 text-[12px] text-muted sm:hidden">{r.held} of 3</span>}
      </div>
      {sides.map((s, i) => (
        <div role="cell" key={s.slug} className="grid min-w-0 grid-cols-[44px_minmax(0,1fr)_56px] items-center gap-3 sm:grid-cols-[minmax(0,1fr)_52px]">
          <span className="flex items-center gap-1.5 text-[12px] text-muted sm:hidden">
            <Swatch i={i} />
            <span className="num">{s.initials}</span>
          </span>
          <SeriesBar i={i} value={r.w[i]} max={max} />
          <span className={cx("num text-right text-[13px]", r.has[i] ? "text-text" : "text-muted")}>
            {r.has[i] ? wPct(r.w[i]) : <><span aria-hidden>—</span><span className="sr-only">not held</span></>}
          </span>
        </div>
      ))}
      {three && <span role="cell" className="num hidden text-right text-[13px] text-muted sm:block">{r.held} of 3</span>}
    </div>
  );
}

const ONLY_FIRST = 15;

function OnlyIn({ side, i, rows, total, sharedWeight }: { side: Side; i: number; rows: Row[]; total: number; sharedWeight: number }) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  // weights are shares of the whole stock portfolio, so "only here" = everything not shared (covers unlisted small positions too)
  const listedOnly = rows.reduce((t, r) => t + r.w[i], 0);
  const weight = side.n > side.listed ? Math.max(listedOnly, 1 - sharedWeight) : listedOnly;
  const shown = all ? rows : rows.slice(0, ONLY_FIRST);
  const max = Math.max(0.0001, ...rows.map((r) => r.w[i]));
  const id = `only-${side.slug}`;
  const stats = (
    <>
      <span className="num">{count(total)}</span> position{total === 1 ? "" : "s"} · <span className="num">{sharePct(weight, sharedWeight)}</span> of portfolio
    </>
  );
  return (
    <Card>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={id}
        disabled={rows.length === 0}
        className="flex w-full items-center gap-3 rounded-[14px] px-5 py-4 text-left transition-colors duration-150 hover:bg-surface-2 disabled:cursor-default disabled:hover:bg-transparent sm:px-6"
      >
        <Swatch i={i} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-medium text-text">Only in {side.name}</span>
          {/* phones: the figures move under the name, with their units, instead of squeezing it */}
          <span className="mt-0.5 block text-[12px] text-muted sm:hidden">{stats}</span>
        </span>
        <span className="hidden shrink-0 text-[13px] text-muted sm:inline">{stats}</span>
        {rows.length > 0 && (
          <svg aria-hidden width="12" height="12" viewBox="0 0 12 12" className={cx("shrink-0 text-muted transition-transform duration-200 ease-[var(--ease-out)]", open && "rotate-180")}>
            <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </button>
      {open && (
        <div id={id} className="border-t border-border">
          <ul className="divide-y divide-border">
            {shown.map((r) => (
              <li key={r.k} className="grid grid-cols-[minmax(0,1fr)_minmax(60px,140px)_52px] items-center gap-4 px-5 py-3 sm:px-6">
                <TickerLink s={r.s} t={r.t} n={r.n} className="text-[13px]" />
                <SeriesBar i={i} value={r.w[i]} max={max} />
                <span className="num text-right text-[13px] text-text">{wPct(r.w[i])}</span>
              </li>
            ))}
          </ul>
          {side.n > side.listed && (all || rows.length <= ONLY_FIRST) && (
            <p className="border-t border-border px-5 py-3 text-[12px] text-muted sm:px-6">
              The rest of its <span className="num">{count(side.n)}</span> positions are smaller than these; only its{" "}
              <span className="num">{side.listed}</span> largest are listed.
            </p>
          )}
          {rows.length > ONLY_FIRST && (
            <div className="border-t border-border px-5 py-1 sm:px-6">
              <button
                type="button"
                onClick={() => setAll((v) => !v)}
                aria-expanded={all}
                className="press -ml-3 inline-flex h-10 items-center rounded-full px-3 text-[13px] font-medium text-accent hover:bg-accent-soft"
              >
                {all ? "Show fewer" : `Show all ${count(rows.length)}`}
              </button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
