"use client";
// /funds/: every tracked fund as a card, filtered by style and sorted by size, name or concentration.
import Link from "next/link";
import { useMemo, useState } from "react";
import { STYLE_LABEL, date, money, quarterLabel } from "@/lib/format";
import { useQuarter } from "@/lib/state";
import type { Style } from "@/lib/types";
import { DataNote, FundAvatar, Label, PageHeader, StyleTag, Term, cx } from "../ui";
import { pctTidy, resolveQuarter } from "./util";

export interface FundCard {
  slug: string;
  name: string;
  manager: string;
  style: Style;
  initials: string;
  /** per filed quarter: [stock value, first filed date, top-10 weight, # stock positions, top 3 [label, is ticker]] */
  q: Record<string, [number, string, number, number, [string, boolean][]]>;
}

type SortKey = "value" | "name" | "t10";
const SORTS: { key: SortKey; label: React.ReactNode }[] = [
  { key: "value", label: "Value" },
  { key: "name", label: "Name" },
  { key: "t10", label: "Top-10 weight" },
];

export default function FundsIndex({ cards }: { cards: FundCard[] }) {
  const { quarter } = useQuarter();
  const [style, setStyle] = useState<Style | "all">("all");
  const [sort, setSort] = useState<SortKey>("value");

  const styles = useMemo(() => {
    const n = new Map<Style, number>();
    cards.forEach((c) => n.set(c.style, (n.get(c.style) ?? 0) + 1));
    return [...n.entries()].sort((a, b) => b[1] - a[1]);
  }, [cards]);

  const rows = useMemo(() => {
    return cards
      .filter((c) => style === "all" || c.style === style)
      .map((c) => {
        const r = resolveQuarter(Object.keys(c.q).sort(), quarter, c.name);
        const [v, filed, t10, n, top] = c.q[r.q] ?? [0, "", 0, 0, []];
        return { ...c, shownQ: r.q, exact: r.exact, v, filed, t10, n, top };
      })
      .sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name) : sort === "t10" ? b.t10 - a.t10 : b.v - a.v));
  }, [cards, style, sort, quarter]);

  const filedCount = cards.filter((c) => c.q[quarter]).length;

  return (
    <div className="page-enter">
      <PageHeader
        title="Funds"
        sub={<>{cards.length} of the best-known hedge funds and investors, as reported in their quarterly <Term term="13F">13F</Term> filings. Pick one to see what it owns and what it changed.</>}
      />

      <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div role="group" aria-label="Filter by investing style" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
          <FilterChip on={style === "all"} onClick={() => setStyle("all")} label="All" n={cards.length} />
          {styles.map(([s, n]) => (
            <FilterChip key={s} on={style === s} onClick={() => setStyle(s)} label={STYLE_LABEL[s]} n={n} />
          ))}
        </div>
        <div className="flex items-center gap-3">
          <Label className="shrink-0">Sort</Label>
          <div role="group" aria-label="Sort funds" className="flex rounded-full border border-border bg-surface p-0.5">
            {SORTS.map((s) => (
              <button
                key={s.key}
                type="button"
                aria-pressed={sort === s.key}
                onClick={() => setSort(s.key)}
                className={cx(
                  "press h-10 rounded-full px-3.5 text-[13px] font-medium sm:h-8 sm:px-3 sm:text-[12px]",
                  sort === s.key ? "bg-surface-3 text-text" : "text-muted hover:text-text",
                )}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((f) => (
          // Subgrid rows: a fund name that wraps to two lines pushes the figures of every card in its row down
          // together, so the money, chips and footers stay level across the row.
          <li key={f.slug} className="row-span-4 grid grid-cols-1 grid-rows-subgrid gap-0">
            <Link href={`/fund/${f.slug}/`} className="row-span-4 grid grid-cols-1 grid-rows-subgrid gap-0 rounded-[14px]">
              <article className="lift row-span-4 grid grid-cols-1 grid-rows-subgrid gap-0 rounded-[14px] border border-border bg-surface p-5">
                <div className="flex items-start gap-3">
                  <FundAvatar initials={f.initials} size={40} />
                  <div className="min-w-0 flex-1">
                    <h2 className="text-[15px] font-semibold leading-snug tracking-[-0.01em] text-text [overflow-wrap:anywhere]">{f.name}</h2>
                    <div className="truncate text-[13px] text-muted">{f.manager}</div>
                  </div>
                  <StyleTag style={f.style} className="shrink-0" />
                </div>

                <div className="mt-6 flex items-end justify-between gap-4">
                  <div>
                    <div className="fig text-[26px] font-medium leading-none tracking-[-0.02em] text-text">{money(f.v)}</div>
                    <div className={cx("mt-1.5 text-[12px]", f.exact ? "text-muted" : "text-text")}>
                      {f.exact ? "Stock portfolio" : <>{f.shownQ < quarter ? "Last filing" : "First filing"}: {quarterLabel(f.shownQ)}</>}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="num text-[14px] text-text">{pctTidy(f.t10)}</div>
                    <div className="mt-1.5 text-[12px] text-muted">in top 10</div>
                  </div>
                </div>

                <div className="mt-5 flex min-w-0 flex-wrap gap-1.5" aria-label="Largest holdings">
                  {f.top.map(([label, ticker], i) => (
                    <span key={i} className={cx("inline-flex h-6 max-w-full items-center truncate rounded-md bg-surface-2 px-2 text-[12px] text-text", ticker && "num font-medium")}>
                      {label}
                    </span>
                  ))}
                </div>

                <div className="flex items-center justify-between self-end pt-5 text-[12px] text-muted">
                  <span><span className="num">{f.n.toLocaleString("en-US")}</span> positions</span>
                  <span className="tabular-nums">Filed {date(f.filed)}</span>
                </div>
              </article>
            </Link>
          </li>
        ))}
      </ul>

      <div className="mt-10">
        <DataNote quarter={quarter} extra={`${filedCount} of ${cards.length} funds filed`} />
        <p className="mt-1 text-[12px] text-muted">Funds that did not file for {quarterLabel(quarter)} show their nearest earlier filing, marked &ldquo;Last filing&rdquo; (or their first filing, if our records start later).</p>
      </div>
    </div>
  );
}

function FilterChip({ on, onClick, label, n }: { on: boolean; onClick: () => void; label: string; n: number }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        "press inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium sm:h-8 sm:px-3 sm:text-[12px]",
        on ? "border-accent/40 bg-accent-soft text-accent" : "border-border text-muted hover:border-border-strong hover:text-text",
      )}
    >
      {label}
      <span className={cx("num", on ? "text-accent" : "text-muted")}>{n}</span>
    </button>
  );
}
