"use client";
// Section 4: what changed since the previous filing. Tabs by move type, sortable columns,
// table on desktop and stacked cards on phones, the ten largest first with "show all".
import { useState } from "react";
import { count, quarterLabel, signedPct } from "@/lib/format";
import type { FundQuarterDetail, Move } from "@/lib/types";
import { ChangeChip, EmptyState, InlineBar, SectionHeading, Skeleton, TickerLink, cx } from "../ui";
import { moneyFixed, pctFixed, splitText } from "./util";

const signedMoney = (v: number) => (v > 0 ? `+${moneyFixed(v)}` : moneyFixed(v));

type Tab = "NEW" | "ADD" | "TRIM" | "EXIT";
type SortKey = "stock" | "dsh" | "pct" | "vd" | "wa";
const TABS: Tab[] = ["NEW", "ADD", "TRIM", "EXIT"];
const EMPTY_LABEL: Record<Tab, string> = {
  NEW: "No new positions this quarter",
  ADD: "Nothing added to this quarter",
  TRIM: "Nothing trimmed this quarter",
  EXIT: "No positions sold out this quarter",
};
const PREVIEW = 10;

const COLS: { key: SortKey; label: string; align: "left" | "right" }[] = [
  { key: "stock", label: "Stock", align: "left" },
  { key: "dsh", label: "Shares change", align: "right" },
  { key: "pct", label: "% change", align: "right" },
  { key: "vd", label: "$ change", align: "right" },
  { key: "wa", label: "New weight", align: "right" },
];

function sortVal(m: Move, k: SortKey): number | string {
  switch (k) {
    case "stock": return (m.t ?? m.n).toLowerCase();
    case "dsh": return m.dsh;
    case "pct": return m.pct ?? (m.sb === 0 ? Infinity : -Infinity);
    case "vd": return m.vd;
    case "wa": return m.wa;
  }
}

function pctText(m: Move, tab: Tab): string {
  if (tab === "NEW" || m.pct == null) return "new";
  if (tab === "EXIT") return "−100%";
  return signedPct(m.pct);
}

export function MovesTable({ detail, q, prevQ, stale = false }: { detail: FundQuarterDetail | undefined; q: string; prevQ: string | null; stale?: boolean }) {
  const [picked, setPicked] = useState<Tab | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 } | null>(null);
  const [expanded, setExpanded] = useState(false);

  const counts = detail?.moveCounts;
  const firstNonEmpty = counts ? TABS.find((t) => counts[t] > 0) ?? "NEW" : "NEW";
  const tab = picked ?? firstNonEmpty;

  const sub = prevQ ? <>Changes since the previous filing ({quarterLabel(prevQ)} → {quarterLabel(q)}), largest dollar moves first.</> : <>Changes since the previous filing.</>;

  let body: React.ReactNode;
  if (!detail) {
    body = (
      <div className="space-y-3">
        <Skeleton className="h-10 w-full max-w-[420px]" />
        <Skeleton className="h-[280px]" />
      </div>
    );
  } else if (!counts) {
    body = (
      <EmptyState title="First quarter on record — nothing to compare yet">
        Moves appear from the fund&apos;s second filing onward. Every position here counts as its starting point.
      </EmptyState>
    );
  } else {
    const list = detail.moves[tab];
    const rows = sort
      ? [...list].sort((a, b) => {
          const x = sortVal(a, sort.key), y = sortVal(b, sort.key);
          return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
        })
      : list;
    const shown = expanded ? rows : rows.slice(0, PREVIEW);
    const maxVd = Math.max(1, ...list.map((m) => Math.abs(m.vd)));
    const tone = tab === "NEW" ? "accent" : tab === "ADD" ? "buy" : "sell";
    const total = counts[tab];

    const onSort = (key: SortKey) =>
      setSort((s) => (s?.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: key === "stock" ? 1 : -1 }));

    body = (
      <>
        <div role="tablist" aria-label="Type of move" className="mb-4 grid grid-cols-4 gap-1 sm:flex"
          onKeyDown={(e) => {
            if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
            const i = TABS.indexOf(tab) + (e.key === "ArrowRight" ? 1 : -1);
            const next = TABS[(i + TABS.length) % TABS.length];
            setPicked(next);
            setExpanded(false);
            document.getElementById(`move-tab-${next}`)?.focus();
          }}
        >
          {TABS.map((t) => (
            <button
              key={t}
              id={`move-tab-${t}`}
              type="button"
              role="tab"
              aria-selected={t === tab}
              aria-controls="move-panel"
              tabIndex={t === tab ? 0 : -1}
              onClick={() => {
                setPicked(t);
                setExpanded(false);
              }}
              className={cx(
                "press flex min-w-0 flex-col items-center justify-center gap-1 rounded-[12px] border px-1 py-2 text-[13px] font-medium sm:h-9 sm:shrink-0 sm:flex-row sm:gap-2 sm:rounded-full sm:px-3 sm:py-0",
                t === tab ? "border-border-strong bg-surface-2 text-text" : "border-transparent text-muted hover:text-text",
              )}
            >
              <ChangeChip c={t} className="pointer-events-none" />
              <span className="num">{counts[t].toLocaleString("en-US")}</span>
            </button>
          ))}
        </div>

        <div id="move-panel" role="tabpanel" aria-labelledby={`move-tab-${tab}`}>
          {!list.length ? (
            <EmptyState title={EMPTY_LABEL[tab]} />
          ) : (
            <div className="rounded-[14px] border border-border bg-surface">
              {/* desktop table */}
              <table className="hidden w-full table-fixed text-[13px] sm:table">
                <colgroup>
                  <col />
                  <col className="w-[16%]" />
                  <col className="w-[11%]" />
                  <col className="w-[20%]" />
                  <col className="w-[14%]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-border">
                    {COLS.map((c) => {
                      const active = sort?.key === c.key;
                      return (
                        <th key={c.key} scope="col" aria-sort={active ? (sort!.dir === 1 ? "ascending" : "descending") : "none"}
                          className={cx("px-4 py-3 font-medium first:pl-5 last:pr-5", c.align === "right" ? "text-right" : "text-left")}>
                          {/* the sort arrow sits on the outer side of the label, so right-aligned headers line up with their numbers */}
                          <button type="button" onClick={() => onSort(c.key)}
                            className={cx("inline-flex items-center gap-1 text-[12px] uppercase tracking-[0.06em] hover:text-text", c.align === "right" && "flex-row-reverse", active ? "text-text" : "text-muted")}>
                            {c.label}
                            <span aria-hidden className={cx("text-[9px]", !active && "opacity-0")}>{active && sort!.dir === 1 ? "▲" : "▼"}</span>
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {shown.map((m) => (
                    <tr key={m.k} className="transition-colors duration-150 hover:bg-surface-2">
                      <td className="min-w-0 px-4 py-3 pl-5">
                        <TickerLink s={m.s} t={m.t} n={m.n} className="max-w-full" />
                        {m.split && <div className="mt-0.5 text-[11px] text-muted">Split-adjusted: {splitText(m.split)}</div>}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="num text-text">{m.dsh > 0 ? "+" : ""}{count(m.dsh)}</div>
                        <div className="num text-[11px] text-muted">{count(m.sb)} → {count(m.sa)}</div>
                      </td>
                      <td className="num px-4 py-3 text-right text-text">{pctText(m, tab)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-3">
                          <InlineBar value={m.vd} max={maxVd} tone={tone} className="max-w-[72px]" />
                          <span className="num w-[72px] shrink-0 text-right text-text">{signedMoney(m.vd)}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 pr-5 text-right">
                        <div className="num text-text">{m.wa > 0 ? pctFixed(m.wa, 2) : "—"}</div>
                        <div className="text-[11px] text-muted">{m.wb > 0 ? <>{m.wa > 0 ? "was" : "sold, was"} <span className="num">{pctFixed(m.wb, 2)}</span></> : "new position"}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* phone cards */}
              <ul className="divide-y divide-border sm:hidden">
                {shown.map((m) => (
                  <li key={m.k} className="px-4 py-4">
                    <div className="flex items-baseline justify-between gap-3">
                      <TickerLink s={m.s} t={m.t} n={m.n} className="text-[14px]" />
                      <span className="num shrink-0 text-[14px] text-text">{signedMoney(m.vd)}</span>
                    </div>
                    <InlineBar value={m.vd} max={maxVd} tone={tone} className="mt-2" />
                    <dl className="mt-3 grid grid-cols-3 gap-2 text-[12px]">
                      <div><dt className="text-muted">Shares</dt><dd className="num text-text">{m.dsh > 0 ? "+" : ""}{count(m.dsh)}</dd></div>
                      <div><dt className="text-muted">Change</dt><dd className="num text-text">{pctText(m, tab)}</dd></div>
                      <div className="text-right"><dt className="text-muted">Weight</dt><dd className="num text-text">{m.wb > 0 && <>{pctFixed(m.wb, 2)} → </>}{m.wa > 0 ? pctFixed(m.wa, 2) : "sold"}</dd></div>
                    </dl>
                    {m.split && <div className="mt-2 text-[11px] text-muted">Split-adjusted: {splitText(m.split)}</div>}
                  </li>
                ))}
              </ul>

              {(rows.length > PREVIEW || total > list.length) && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 text-[12px] text-muted">
                  <span>
                    {total > list.length
                      ? <>The <span className="num">{list.length}</span> largest by dollar change, of <span className="num">{total.toLocaleString("en-US")}</span> in total.</>
                      : <>Showing <span className="num">{shown.length}</span> of <span className="num">{list.length}</span>.</>}
                  </span>
                  {rows.length > PREVIEW && (
                    <button type="button" aria-expanded={expanded} onClick={() => setExpanded((x) => !x)}
                      className="press inline-flex h-10 items-center rounded-full border border-border px-4 font-medium text-text hover:border-border-strong sm:h-8 sm:px-3">
                      {expanded ? "Show fewer" : `Show all ${list.length}`}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </>
    );
  }

  return (
    <section aria-labelledby="moves" className="mb-20">
      <SectionHeading id="moves" title={`Moves in ${quarterLabel(q)}`} sub={sub} />
      <div aria-busy={stale || undefined} className={cx("transition-opacity duration-200 ease-[var(--ease-out)]", stale && "opacity-50")}>
        {body}
      </div>
    </section>
  );
}
