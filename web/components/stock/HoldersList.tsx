"use client";
// Who owns it: sortable table on sm+, stacked cards on phones. Exits sit at the bottom, dimmed.
import Link from "next/link";
import { useMemo, useState } from "react";
import { quarterLabel } from "@/lib/format";
import { useQuarter } from "@/lib/state";
import type { StockFile } from "@/lib/types";
import { Card, ChangeChip, FundAvatar, InlineBar, Label, StyleTag, cx } from "../ui";
import { countCol, fundsN, moneyCol, weightCol } from "./format";
import type { FundRef } from "./types";

type Row = StockFile["holders"][string][number];
type Key = "name" | "v" | "sh" | "w" | "dsh";
const COLLAPSED = 10;
/** collapsing to 10 only pays off when it hides a real tail: 13 funds show as 13, not "10 + Show all 13" */
const COLLAPSE_FROM = COLLAPSED + 4;

const COLS: { key: Key; label: string; short: string; align: "left" | "right"; width?: string; cell?: string }[] = [
  { key: "name", label: "Fund", short: "Fund", align: "left" },
  { key: "v", label: "Value", short: "Value", align: "right", width: "w-[96px]" },
  { key: "sh", label: "Shares", short: "Shares", align: "right", width: "w-[92px]", cell: "hidden md:table-cell" },
  { key: "w", label: "Portfolio weight", short: "Weight", align: "right", width: "w-[140px] lg:w-[200px]" },
  { key: "dsh", label: "Change", short: "Change", align: "right", width: "w-[120px]" },
];

/**
 * The preliminary export sometimes lists one fund twice in a quarter (two share classes / CUSIPs of the same issuer).
 * Fold those into one row per fund so keys stay unique and the list matches the "funds holding" count.
 */
function mergeByFund(rows: Row[]): Row[] {
  const groups = new Map<string, Row[]>();
  for (const r of rows) groups.set(r.f, [...(groups.get(r.f) ?? []), r]);
  const out: Row[] = [];
  for (const g of groups.values()) {
    if (g.length === 1) {
      out.push(g[0]);
      continue;
    }
    const live = g.filter((r) => r.c !== "EXIT");
    if (live.length === 0) {
      out.push(g[0]);
      continue;
    }
    const base = live.reduce((a, b) => (b.v > a.v ? b : a));
    const sum = (k: "sh" | "v" | "w") => live.reduce((t, r) => t + r[k], 0);
    out.push({ ...base, sh: sum("sh"), v: sum("v"), w: sum("w") });
  }
  return out;
}

function signedShares(d: number | null): string {
  if (d == null) return "—";
  if (d === 0) return "No change";
  return `${d > 0 ? "+" : ""}${countCol(d)} sh`;
}

/** The nearest quarter with tracked holders, for when the selected quarter has none. */
export type Nearest = { q: string; holders: number; when: "before" | "after" } | null;

export default function HoldersList({ rows, funds, hasPrev, label, nearest }: {
  rows: Row[]; funds: Record<string, FundRef>; hasPrev: boolean; label: string; nearest: Nearest;
}) {
  const { quarter, setQuarter } = useQuarter();
  const [sort, setSort] = useState<{ key: Key; dir: 1 | -1 }>({ key: "v", dir: -1 });
  const [all, setAll] = useState(false);
  const name = (f: string) => funds[f]?.name ?? f;

  const { holders, exits, maxW } = useMemo(() => {
    const merged = mergeByFund(rows);
    const holders = merged.filter((r) => r.c !== "EXIT");
    const exits = merged.filter((r) => r.c === "EXIT").sort((a, b) => Math.abs(b.dsh ?? 0) - Math.abs(a.dsh ?? 0));
    const val = (r: Row): number | string => (sort.key === "name" ? name(r.f).toLowerCase() : sort.key === "dsh" ? r.dsh ?? 0 : r[sort.key]);
    holders.sort((a, b) => {
      const x = val(a), y = val(b);
      const d = typeof x === "string" ? x.localeCompare(y as string) : x - (y as number);
      return d * sort.dir || b.v - a.v;
    });
    return { holders, exits, maxW: holders.reduce((m, r) => Math.max(m, r.w), 0) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, sort, funds]);

  const setKey = (key: Key) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: key === "name" ? 1 : -1 }));
  const collapsible = holders.length >= COLLAPSE_FROM;
  const shown = all || !collapsible ? holders : holders.slice(0, COLLAPSED);
  const hidden = holders.length - shown.length;
  // weight bars are scaled to the largest holder: with a single holder that is always a full (or empty) bar, which
  // would read as "all of the portfolio", so a lone holder shows only the number
  const bars = holders.length > 1;

  return (
    <div>
      {holders.length === 0 ? (
        // left-aligned like the other in-card messages on this page (no-price card, activity card)
        <Card className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 px-5 py-8 sm:px-6">
          <div className="min-w-0">
            <p className="text-[15px] font-medium text-text">No tracked fund held {label} at the end of {quarterLabel(quarter)}</p>
            <p className="mt-2 max-w-xl text-[13px] text-muted">
              {nearest
                ? <>{nearest.when === "before" ? "The last" : "The first"} filings that show a position are from {quarterLabel(nearest.q)}, by {fundsN(nearest.holders)}.</>
                : <>None of the funds we follow has reported a position in any quarter we cover.</>}
            </p>
          </div>
          {nearest && (
            <button type="button" onClick={() => setQuarter(nearest.q)}
              className="press h-10 shrink-0 rounded-full border border-border px-4 text-[13px] font-medium text-text hover:border-border-strong">
              Go to {quarterLabel(nearest.q)}
            </button>
          )}
        </Card>
      ) : (
        <Card>
          {/* phones: sort as a chip row (not for a single holder: there is nothing to reorder) */}
          {holders.length > 1 && <div className="no-scrollbar flex items-center gap-2 overflow-x-auto border-b border-border px-4 py-3 sm:hidden" role="group" aria-label="Sort funds by">
            <span className="shrink-0 text-[12px] text-muted">Sort</span>
            {COLS.map((c) => {
              const on = sort.key === c.key;
              return (
                <button key={c.key} type="button" onClick={() => setKey(c.key)} aria-pressed={on}
                  className={cx("press h-10 shrink-0 rounded-full border px-4 text-[13px] font-medium",
                    on ? "border-accent/40 bg-accent-soft text-accent" : "border-border text-muted")}>
                  {c.short}
                  {on && <span aria-hidden className="ml-1">{sort.dir === -1 ? "↓" : "↑"}</span>}
                  {on && <span className="sr-only">{sort.dir === -1 ? ", descending" : ", ascending"}</span>}
                </button>
              );
            })}
          </div>}

          <ul className="divide-y divide-border sm:hidden">
            {shown.map((r) => (
              <li key={r.f} className="relative px-4 py-4">
                <div className="flex items-start justify-between gap-3">
                  <FundName f={r.f} fund={funds[r.f]} stretch />
                  {hasPrev && r.c ? <ChangeChip c={r.c} className="shrink-0" /> : null}
                </div>
                <dl className="mt-4 grid grid-cols-3 gap-3">
                  <MiniStat label="Value" value={moneyCol(r.v)} />
                  <MiniStat label="Shares" value={countCol(r.sh)} />
                  <MiniStat label="Weight" value={weightCol(r.w, r.v)} />
                </dl>
                {(bars || (hasPrev && r.c && r.c !== "HOLD")) && (
                  <div className={cx("flex items-center gap-3", bars ? "mt-3" : "mt-2 justify-end")}>
                    {bars && <InlineBar value={r.w} max={maxW} className="flex-1" />}
                    {/* fixed width even when empty, so every card's bar is the same length; HOLD's chip already says "no change" */}
                    {hasPrev && r.c ? <span className={cx("num w-[96px] shrink-0 text-right text-[12px]", tone(r.dsh))}>{r.c === "HOLD" ? "" : signedShares(r.dsh)}</span> : null}
                  </div>
                )}
              </li>
            ))}
          </ul>

          <table className="hidden w-full table-fixed sm:table">
            <caption className="sr-only">Tracked funds holding this stock in {quarterLabel(quarter)}, sortable</caption>
            <thead>
              <tr className="border-b border-border">
                {COLS.map((c, i) => {
                  const on = sort.key === c.key;
                  return (
                    <th key={c.key} scope="col" aria-sort={on ? (sort.dir === 1 ? "ascending" : "descending") : "none"}
                      className={cx("py-3 font-normal", c.width, c.cell, i === 0 ? "pl-5 pr-3 text-left" : "px-3 text-right", i === COLS.length - 1 && "pr-5")}>
                      {/* right-aligned headers put the arrow on the outer side so the label lines up with the numbers */}
                      <button type="button" onClick={() => setKey(c.key)}
                        className={cx("inline-flex items-center gap-1 text-[12px] font-medium uppercase tracking-[0.06em] hover:text-text", on ? "text-text" : "text-muted")}>
                        {c.align === "right" && <span aria-hidden className={cx("text-[10px]", !on && "invisible")}>{sort.dir === -1 ? "↓" : "↑"}</span>}
                        {c.label}
                        {c.align === "left" && <span aria-hidden className={cx("text-[10px]", !on && "invisible")}>{sort.dir === -1 ? "↓" : "↑"}</span>}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {shown.map((r) => (
                <tr key={r.f} className="transition-colors duration-150 hover:bg-surface-2">
                  <td className="py-3 pl-5 pr-3"><FundName f={r.f} fund={funds[r.f]} /></td>
                  <td className="num px-3 text-right text-[14px] text-text">{moneyCol(r.v)}</td>
                  <td className="num hidden px-3 text-right text-[13px] text-muted md:table-cell">{countCol(r.sh)}</td>
                  <td className="px-3">
                    <div className="flex items-center justify-end gap-3">
                      {bars && <InlineBar value={r.w} max={maxW} className="max-w-[120px] flex-1" />}
                      <span className="num w-[48px] shrink-0 text-right text-[13px] text-text">{weightCol(r.w, r.v)}</span>
                    </div>
                  </td>
                  <td className="py-3 pl-3 pr-5 text-right">
                    {hasPrev && r.c ? <ChangeChip c={r.c} /> : <span className="text-[13px] text-muted" title="No earlier filing to compare">—</span>}
                    {hasPrev && r.c && r.c !== "HOLD" && <div className={cx("num mt-1 text-[12px]", tone(r.dsh))}>{signedShares(r.dsh)}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {collapsible && (hidden > 0 || all) ? (
            <div className="border-t border-border px-4 py-3 sm:px-5">
              <button type="button" onClick={() => setAll((a) => !a)} aria-expanded={all}
                className="press h-10 rounded-full border border-border px-4 text-[13px] font-medium text-text hover:border-border-strong">
                {all ? "Show top 10" : `Show all ${holders.length} funds`}
              </button>
            </div>
          ) : null}
        </Card>
      )}

      {exits.length > 0 && (
        <div className="mt-6">
          <Label className="mb-3">Sold their whole position in {quarterLabel(quarter)}</Label>
          <Card>
            <ul className="divide-y divide-border">
              {exits.map((r) => (
                <li key={r.f} className="relative flex min-h-[52px] items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <FundName f={r.f} fund={funds[r.f]} compact dim stretch />
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="num hidden text-[12px] text-muted sm:inline">{signedShares(r.dsh)}</span>
                    <ChangeChip c="EXIT" />
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
    </div>
  );
}

function tone(d: number | null) {
  return d == null || d === 0 ? "text-muted" : d > 0 ? "text-buy" : "text-sell";
}

/** `stretch`: the link's hit area covers the whole row (the row must be `relative`), so phones get a full-width target. */
function FundName({ f, fund, compact, dim, stretch }: { f: string; fund?: FundRef; compact?: boolean; dim?: boolean; stretch?: boolean }) {
  const name = fund?.name ?? f;
  return (
    <div className="flex min-w-0 items-center gap-3">
      <FundAvatar initials={fund?.initials ?? name.slice(0, 2).toUpperCase()} size={compact ? 28 : 32} className={dim ? "opacity-60" : undefined} />
      <div className="min-w-0">
        <Link
          href={`/fund/${f}/`}
          className={cx(
            "block truncate rounded text-[14px] font-medium hover:underline hover:decoration-border-strong hover:underline-offset-4",
            dim ? "text-muted hover:text-text" : "text-text",
            stretch && "after:absolute after:inset-0 after:content-['']",
          )}
        >
          {name}
        </Link>
        {fund && !compact && <StyleTag style={fund.style} className="mt-1" />}
      </div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-[0.06em] text-muted">{label}</dt>
      <dd className="num mt-1 truncate text-[14px] text-text">{value}</dd>
    </div>
  );
}
