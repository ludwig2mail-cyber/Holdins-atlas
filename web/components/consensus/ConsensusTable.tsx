"use client";
// Ranked list of consensus stocks. Table on desktop, stacked cards on phones.
// Each row opens to show the funds that bought it (and who sold).
// A quarter can hold thousands of rows, so only the first TABLE_PAGE render; "Show more" adds a page at a time.
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChangeChip, FundAvatar, Label, Skeleton, StyleTag, TickerLink, cx } from "../ui";
import { money, signedMoney } from "@/lib/format";
import { TABLE_PAGE, TABLE_PAGE_PHONE, heldPct, int, usePhone, type Derived, type FundInfo } from "./compute";

type SortKey = "rank" | "stock" | "buyers" | "added" | "holders" | "sellers";

const COLS: { key: SortKey; label: string; align: "left" | "right"; cls?: string }[] = [
  { key: "rank", label: "#", align: "left" },
  { key: "stock", label: "Stock", align: "left" },
  { key: "buyers", label: "Funds buying", align: "left" },
  { key: "added", label: "$ added", align: "right" },
  { key: "holders", label: "Holders", align: "right" },
  { key: "sellers", label: "Sellers", align: "right", cls: "hidden md:table-cell" },
];

function sortVal(r: Derived, k: SortKey): number | string {
  switch (k) {
    case "rank": return r.rank;
    case "stock": return (r.t ?? r.n).toLowerCase();
    case "buyers": return r.buyers;
    case "added": return r.added;
    case "holders": return r.holders;
    case "sellers": return r.sellers;
  }
}

export type Origin = { x: number; y: number } | undefined;

export function ConsensusTable({ rows, total, funds, open, onToggle, reveal = null }: {
  rows: Derived[];
  /** set while `rows` are only the first of this many (the build-time slice): counts use it, and an opened row
   *  waits for the full board, since the slice carries no buyer or seller lists */
  total?: number;
  funds: Map<string, FundInfo>;
  /** keys of expanded rows; the boolean records whether the opening should animate (false for keyboard) */
  open: Map<string, boolean>;
  onToggle: (r: Derived, animate: boolean, at: Origin) => void;
  /** key of a row that must be on screen (picked from the chart), even if it sits past "show more" */
  reveal?: string | null;
}) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "rank", dir: 1 });
  // phones stack every row as a card, so they page in smaller steps
  const page = usePhone() ? TABLE_PAGE_PHONE : TABLE_PAGE;
  // pages shown so far; new rows (quarter or filter change) start again from the first page
  const [pages, setPages] = useState(1);
  const [seen, setSeen] = useState({ rows, slice: total !== undefined });
  if (seen.rows !== rows) {
    // the full board replacing the build-time slice continues the same list, so the pages shown stay
    if (!seen.slice) setPages(1);
    setSeen({ rows, slice: total !== undefined });
  }
  const limit = pages * page;
  // key of the first row added by a keyboard "Show more": focus moves there so the reader keeps their place
  const focusKey = useRef<string | null>(null);

  const sorted = useMemo(
    () => (sort.key === "rank" && sort.dir === 1
      ? rows
      : [...rows].sort((a, b) => {
          const x = sortVal(a, sort.key), y = sortVal(b, sort.key);
          return ((x < y ? -1 : x > y ? 1 : 0) * sort.dir) || a.rank - b.rank;
        })),
    [rows, sort],
  );
  const need = reveal ? sorted.findIndex((r) => r.k === reveal) + 1 : 0;
  const lim = Math.max(limit, need);
  const shown = sorted.slice(0, lim);
  const maxDots = useMemo(() => rows.reduce((m, r) => Math.max(m, r.buyers), 1), [rows]);
  const all = total ?? sorted.length;
  const left = all - shown.length;

  useEffect(() => {
    const k = focusKey.current;
    if (!k) return;
    focusKey.current = null;
    const row = [...document.querySelectorAll<HTMLElement>(`[data-cons-key="${CSS.escape(k)}"]`)].find((x) => x.offsetParent !== null);
    row?.querySelector<HTMLElement>("a[href],button")?.focus();
  }, [lim]);

  const showMore = (e: React.MouseEvent) => {
    const next = sorted[lim];
    setPages(Math.ceil(lim / page) + 1);
    if (e.detail === 0 && next) focusKey.current = next.k;
  };

  const onSort = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: key === "rank" || key === "stock" ? 1 : -1 }));

  const toggle = (r: Derived) => (e: React.MouseEvent) =>
    // detail === 0: activated from the keyboard, so it opens without motion
    onToggle(r, e.detail !== 0, e.detail !== 0 ? { x: e.clientX, y: e.clientY } : undefined);

  return (
    <div>
      {/* phones: sort as a select, rows as cards */}
      <div className="mb-3 flex items-center justify-end gap-2 sm:hidden">
        <label htmlFor="cons-sort" className="text-[12px] text-muted">Sort by</label>
        {/* same pill as the sector filter above, so the two selects on the page match */}
        <span className="relative">
          <select id="cons-sort" value={`${sort.key}:${sort.dir}`}
            onChange={(e) => {
              const [key, dir] = e.target.value.split(":");
              setSort({ key: key as SortKey, dir: Number(dir) as 1 | -1 });
            }}
            className="h-10 cursor-pointer appearance-none rounded-full border border-border bg-surface pl-3 pr-8 text-[13px] font-medium text-text hover:border-border-strong">
            <option value="rank:1">Rank</option>
            <option value="buyers:-1">Most funds buying</option>
            <option value="added:-1">Most $ added</option>
            <option value="holders:-1">Most holders</option>
            <option value="sellers:-1">Most sellers</option>
            <option value="stock:1">Name A–Z</option>
          </select>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted"><path d="m6 9 6 6 6-6" /></svg>
        </span>
      </div>

      <ul className="space-y-3 sm:hidden">
        {shown.map((r) => {
          const isOpen = open.has(r.k);
          return (
            <li key={r.k} data-cons-key={r.k} className="scroll-mt-24 rounded-[14px] border border-border bg-surface">
              <div className="py-4 pl-4 pr-2">
                <div className="flex items-start gap-3">
                  <span className="num w-6 shrink-0 pt-[11px] text-[13px] leading-none text-muted">{r.rank}</span>
                  <div className="min-w-0 flex-1 pt-2">
                    <TickerLink s={r.s} t={r.t} n={r.n} className="text-[15px]" />
                    <div className="mt-1 truncate text-[12px] text-muted">{r.sec}{r.etf ? " · ETF" : ""}</div>
                  </div>
                  <button type="button" onClick={toggle(r)} aria-expanded={isOpen} aria-controls={`cons-m-${r.k}`}
                    aria-label={`${isOpen ? "Hide" : "Show"} the ${r.buyers} funds buying ${r.t ?? r.n}`}
                    className={cx("press flex h-10 w-10 shrink-0 items-center justify-center rounded-full border text-muted hover:text-text",
                      isOpen ? "border-border-strong bg-surface-2 text-text" : "border-border")}>
                    <Chevron open={isOpen} />
                  </button>
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-3 pl-9 pr-2">
                  <div>
                    <dt><Label className="text-[11px]">Buying</Label></dt>
                    <dd className="num mt-1 text-[15px] text-text">{r.buyers}</dd>
                  </div>
                  <div>
                    <dt><Label className="text-[11px]">$ added</Label></dt>
                    <dd className="num mt-1 text-[15px] text-text">{money(r.added)}</dd>
                  </div>
                  <div>
                    <dt><Label className="text-[11px]">Holders</Label></dt>
                    <dd className="num mt-1 text-[15px] text-text">{r.holders}</dd>
                  </div>
                </dl>
                <div className="mt-3 pl-9 pr-2">
                  <Dots r={r} max={maxDots} />
                  <div className="mt-1.5 text-[12px] text-muted">
                    {r.newBuyers > 0 && <><span aria-hidden>✦ </span><span className="num">{r.newBuyers}</span> new · </>}
                    {r.buyers > r.newBuyers && <><span aria-hidden>▲ </span><span className="num">{r.buyers - r.newBuyers}</span> added · </>}<span className="num">{r.sellers}{r.sellersExact ? "" : "+"}</span> seller{r.sellers === 1 && r.sellersExact ? "" : "s"}
                  </div>
                </div>
              </div>
              {isOpen && (
                <div id={`cons-m-${r.k}`} className={cx("border-t border-border px-4 py-4", open.get(r.k) && "cons-open")}>
                  <Detail r={r} funds={funds} pending={total !== undefined} />
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {/* desktop table */}
      <div className="hidden rounded-[14px] border border-border bg-surface sm:block">
        <table className="w-full table-fixed text-[13px]">
          <caption className="sr-only">Consensus stocks ranked by the number of funds buying, then dollars added</caption>
          <colgroup>
            <col className="w-[52px]" />
            <col />
            <col className="w-[30%] lg:w-[26%]" />
            <col className="w-[13%]" />
            <col className="w-[10%]" />
            <col className="hidden w-[10%] md:table-column" />
            <col className="w-[52px]" />
          </colgroup>
          <thead>
            <tr className="border-b border-border">
              {COLS.map((c) => {
                const active = sort.key === c.key;
                const arrow = <span aria-hidden className={cx("text-[9px]", !active && "opacity-0")}>{active && sort.dir === 1 ? "▲" : "▼"}</span>;
                return (
                  <th key={c.key} scope="col" aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : "none"}
                    className={cx("px-3 py-3 font-medium first:pl-5", c.align === "right" ? "text-right" : "text-left", c.cls)}>
                    <button type="button" onClick={() => onSort(c.key)}
                      className={cx("inline-flex items-center gap-1 align-top text-[12px] uppercase tracking-[0.06em] hover:text-text", active ? "text-text" : "text-muted")}>
                      {/* the arrow sits on the inner side so right-aligned labels line up with their numbers */}
                      {c.align === "right" && arrow}
                      {c.label}
                      {c.align === "left" && arrow}
                    </button>
                  </th>
                );
              })}
              <th scope="col" className="pr-5"><span className="sr-only">Details</span></th>
            </tr>
          </thead>
          {shown.map((r) => {
            const isOpen = open.has(r.k);
            return (
              <tbody key={r.k} className="border-b border-border last:border-b-0">
                <tr data-cons-key={r.k} className={cx("cursor-pointer transition-colors duration-150 hover:bg-surface-2", isOpen && "bg-surface-2")}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest("a,button")) return;
                    toggle(r)(e);
                  }}>
                  <td className="num py-3.5 pl-5 pr-3 align-top text-muted">{r.rank}</td>
                  <td className="min-w-0 px-3 py-3.5 align-top">
                    <TickerLink s={r.s} t={r.t} n={r.n} className="max-w-full text-[14px]" />
                    <div className="mt-0.5 truncate text-[12px] text-muted">{r.sec}{r.etf ? " · ETF" : ""}</div>
                  </td>
                  <td className="px-3 py-3.5 align-top">
                    <div className="flex items-center gap-3">
                      <span className="num w-6 shrink-0 text-[14px] text-text">{r.buyers}</span>
                      <Dots r={r} max={maxDots} />
                    </div>
                    <div className="mt-0.5 pl-9 text-[12px] text-muted">
                      {r.newBuyers > 0 ? `${r.newBuyers} new position${r.newBuyers === 1 ? "" : "s"}` : "all added shares"}
                    </div>
                  </td>
                  <td className="num px-3 py-3.5 text-right align-top text-[14px] text-text">{money(r.added)}</td>
                  <td className="num px-3 py-3.5 text-right align-top text-[14px] text-text">{r.holders}</td>
                  <td className="num hidden px-3 py-3.5 text-right align-top text-[14px] md:table-cell">
                    <span className={r.sellers ? "text-text" : "text-muted"}>{r.sellers}{r.sellersExact ? "" : "+"}</span>
                  </td>
                  <td className="py-2.5 pr-5 text-right align-top">
                    <button type="button" onClick={toggle(r)} aria-expanded={isOpen} aria-controls={`cons-d-${r.k}`}
                      aria-label={`${isOpen ? "Hide" : "Show"} funds buying ${r.t ?? r.n}`}
                      className="press inline-flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-surface-3 hover:text-text">
                      <Chevron open={isOpen} />
                    </button>
                  </td>
                </tr>
                {isOpen && (
                  <tr id={`cons-d-${r.k}`} className="bg-surface-2">
                    <td colSpan={7} className="px-5 pb-5 pt-1">
                      <div className={cx("pl-[44px]", open.get(r.k) && "cons-open")}>
                        <Detail r={r} funds={funds} pending={total !== undefined} />
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            );
          })}
        </table>
      </div>

      <div className="mt-4 flex flex-col items-center gap-3">
        <p className="text-[12px] text-muted" aria-live="polite">
          Showing <span className="num text-text">{int(shown.length)}</span> of <span className="num text-text">{int(all)}</span> stock{all === 1 ? "" : "s"}
        </p>
        {left > 0 && (
          <button type="button" onClick={showMore}
            className="press h-10 rounded-full border border-border px-5 text-[13px] font-medium text-text hover:border-border-strong">
            Show <span className="num">{Math.min(page, left)}</span> more
          </button>
        )}
      </div>

      <style>{`
        .cons-open{animation:cons-open 200ms var(--ease-out) both}
        @keyframes cons-open{from{opacity:0;transform:translateY(-4px)}}
        @media (prefers-reduced-motion: reduce){.cons-open{animation:none}}
      `}</style>
    </div>
  );
}

/** One dot per buying fund: accent = new position, green = added shares. Decorative; the count is in text. */
function Dots({ r, max }: { r: Derived; max: number }) {
  const cap = Math.min(max, 16);
  return (
    <span aria-hidden className="flex min-w-0 flex-wrap items-center gap-[3px]">
      {Array.from({ length: Math.min(r.buyers, cap) }, (_, j) => (
        <span key={j} className={cx("h-[7px] w-[7px] rounded-full", j < r.newBuyers ? "bg-accent" : "bg-buy")} />
      ))}
      {r.buyers > cap && <span className="num ml-1 text-[11px] text-muted">+{r.buyers - cap}</span>}
    </span>
  );
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden
      className={cx("transition-transform duration-200 ease-[var(--ease-out)]", open && "rotate-180")}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function Detail({ r, funds, pending }: { r: Derived; funds: Map<string, FundInfo>; pending: boolean }) {
  if (pending) {
    return <div className="space-y-3 py-2">{Array.from({ length: Math.min(r.buyers, 6) }, (_, i) => <Skeleton key={i} className="h-6" />)}</div>;
  }
  return (
    <div>
      <div className="hidden grid-cols-[minmax(0,1fr)_88px_96px_80px] gap-3 pb-2 sm:grid">
        <Label className="text-[11px]">Fund</Label>
        <Label className="text-[11px]">Move</Label>
        <Label className="text-right text-[11px]">$ added</Label>
        <Label className="text-right text-[11px]">Weight</Label>
      </div>
      <ul className="divide-y divide-border">
        {r.by.map((b) => {
          const f = funds.get(b.f);
          return (
            <li key={b.f} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-2.5 sm:grid-cols-[minmax(0,1fr)_88px_96px_80px]">
              <Link href={`/fund/${b.f}/`} className="flex min-w-0 items-center gap-3 rounded hover:underline hover:decoration-border-strong hover:underline-offset-4">
                <FundAvatar initials={f?.initials ?? b.f.slice(0, 2).toUpperCase()} size={26} />
                <span className="truncate text-[13px] font-medium text-text">{f?.name ?? b.f}</span>
                {f && <span className="hidden shrink-0 lg:inline-flex"><StyleTag style={f.style} /></span>}
              </Link>
              <span className="justify-self-end sm:justify-self-start"><ChangeChip c={b.c} /></span>
              <span className="col-span-2 pl-[38px] text-[12px] text-muted sm:col-span-1 sm:pl-0 sm:text-right sm:text-[13px] sm:text-text">
                <span className="num">{signedMoney(b.vd)}</span><span className="sm:hidden"> · <span className="num">{heldPct(b.wa)}</span> of portfolio</span>
              </span>
              <span className="num hidden text-right text-[13px] text-muted sm:block">{heldPct(b.wa)}</span>
            </li>
          );
        })}
      </ul>
      {r.sb.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border pt-3 text-[12px] text-muted">
          <span>Sold by</span>
          {r.sb.map((s) => (
            <Link key={s.f} href={`/fund/${s.f}/`} className="inline-flex items-center gap-1.5 rounded hover:text-text">
              <ChangeChip c={s.c} />
              <span className="text-text">{funds.get(s.f)?.name ?? s.f}</span>
              <span className="num">{money(s.vd)}</span>
            </Link>
          ))}
          {r.sellersExact
            ? r.sellers > r.sb.length && <span>and <span className="num">{r.sellers - r.sb.length}</span> more</span>
            : <span>The export lists only the largest sellers for this stock; there may be more.</span>}
        </div>
      )}
    </div>
  );
}
