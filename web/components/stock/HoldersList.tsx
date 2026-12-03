"use client";
// Who owns it: sortable table on sm+, stacked cards on phones. Exits sit at the bottom, dimmed.
import Link from "next/link";
import { useMemo, useState } from "react";
import { count, money, pct, quarterLabel } from "@/lib/format";
import { useQuarter } from "@/lib/state";
import type { StockFile } from "@/lib/types";
import { Card, ChangeChip, EmptyState, FundAvatar, InlineBar, Label, StyleTag, cx } from "../ui";
import type { FundRef } from "./types";

type Row = StockFile["holders"][string][number];
type Key = "name" | "v" | "sh" | "w" | "dsh";
const COLLAPSED = 10;

const COLS: { key: Key; label: string; short: string; align: "left" | "right"; width?: string }[] = [
  { key: "name", label: "Fund", short: "Fund", align: "left" },
  { key: "v", label: "Value", short: "Value", align: "right", width: "w-[96px]" },
  { key: "sh", label: "Shares", short: "Shares", align: "right", width: "w-[92px]" },
  { key: "w", label: "Portfolio weight", short: "Weight", align: "right", width: "w-[140px] lg:w-[200px]" },
  { key: "dsh", label: "Change", short: "Change", align: "right", width: "w-[120px]" },
];

function signedShares(d: number | null): string {
  if (d == null) return "—";
  if (d === 0) return "No change";
  return `${d > 0 ? "+" : ""}${count(d)} sh`;
}

export default function HoldersList({ rows, funds, hasPrev }: { rows: Row[]; funds: Record<string, FundRef>; hasPrev: boolean }) {
  const { quarter } = useQuarter();
  const [sort, setSort] = useState<{ key: Key; dir: 1 | -1 }>({ key: "v", dir: -1 });
  const [all, setAll] = useState(false);
  const name = (f: string) => funds[f]?.name ?? f;

  const { holders, exits, maxW } = useMemo(() => {
    const holders = rows.filter((r) => r.c !== "EXIT");
    const exits = rows.filter((r) => r.c === "EXIT").sort((a, b) => Math.abs(b.dsh ?? 0) - Math.abs(a.dsh ?? 0));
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
  const shown = all ? holders : holders.slice(0, COLLAPSED);
  const hidden = holders.length - shown.length;

  return (
    <div>
      {holders.length === 0 ? (
        <EmptyState title="No tracked funds own this yet — you might be early.">
          None of the funds we follow reported a position at the end of {quarterLabel(quarter)}.
        </EmptyState>
      ) : (
        <Card>
          {/* phones: sort as a chip row */}
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto border-b border-border px-4 py-3 sm:hidden" role="group" aria-label="Sort funds by">
            <span className="shrink-0 text-[12px] text-muted">Sort</span>
            {COLS.map((c) => {
              const on = sort.key === c.key;
              return (
                <button key={c.key} type="button" onClick={() => setKey(c.key)} aria-pressed={on}
                  className={cx("press h-8 shrink-0 rounded-full border px-3 text-[12px] font-medium",
                    on ? "border-accent/40 bg-accent-soft text-accent" : "border-border text-muted")}>
                  {c.short}
                  {on && <span aria-hidden className="ml-1">{sort.dir === -1 ? "↓" : "↑"}</span>}
                  {on && <span className="sr-only">{sort.dir === -1 ? ", descending" : ", ascending"}</span>}
                </button>
              );
            })}
          </div>

          <ul className="divide-y divide-border sm:hidden">
            {shown.map((r) => (
              <li key={r.f} className="px-4 py-4">
                <div className="flex items-start justify-between gap-3">
                  <FundName f={r.f} fund={funds[r.f]} />
                  {hasPrev ? <ChangeChip c={r.c} className="shrink-0" /> : null}
                </div>
                <dl className="mt-4 grid grid-cols-3 gap-3">
                  <MiniStat label="Value" value={money(r.v)} />
                  <MiniStat label="Shares" value={count(r.sh)} />
                  <MiniStat label="Weight" value={pct(r.w)} />
                </dl>
                <div className="mt-3 flex items-center gap-3">
                  <InlineBar value={r.w} max={maxW} className="flex-1" />
                  <span className={cx("num shrink-0 text-[12px]", tone(r.dsh))}>{signedShares(r.dsh)}</span>
                </div>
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
                      className={cx("py-3 font-normal", c.width, i === 0 ? "pl-5 pr-3 text-left" : "px-3 text-right", i === COLS.length - 1 && "pr-5")}>
                      <button type="button" onClick={() => setKey(c.key)}
                        className={cx("inline-flex items-center gap-1 text-[12px] font-medium uppercase tracking-[0.06em] hover:text-text", on ? "text-text" : "text-muted")}>
                        {c.label}
                        <span aria-hidden className={cx("text-[10px]", !on && "invisible")}>{sort.dir === -1 ? "↓" : "↑"}</span>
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
                  <td className="num px-3 text-right text-[14px] text-text">{money(r.v)}</td>
                  <td className="num px-3 text-right text-[13px] text-muted">{count(r.sh)}</td>
                  <td className="px-3">
                    <div className="flex items-center justify-end gap-3">
                      <InlineBar value={r.w} max={maxW} className="max-w-[120px] flex-1" />
                      <span className="num w-[44px] shrink-0 text-right text-[13px] text-text">{pct(r.w)}</span>
                    </div>
                  </td>
                  <td className="py-3 pl-3 pr-5 text-right">
                    {hasPrev ? <ChangeChip c={r.c} /> : <span className="text-[13px] text-muted">—</span>}
                    {hasPrev && r.c !== "HOLD" && <div className={cx("num mt-1 text-[12px]", tone(r.dsh))}>{signedShares(r.dsh)}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {hidden > 0 || (all && holders.length > COLLAPSED) ? (
            <div className="border-t border-border px-4 py-3 sm:px-5">
              <button type="button" onClick={() => setAll((a) => !a)} aria-expanded={all}
                className="press rounded-full border border-border px-4 py-2 text-[13px] font-medium text-text hover:border-border-strong">
                {all ? "Show top 10" : `Show all ${holders.length} funds`}
              </button>
            </div>
          ) : null}
        </Card>
      )}

      {exits.length > 0 && (
        <div className="mt-6">
          <Label className="mb-3">Sold their whole position in {quarterLabel(quarter)}</Label>
          <Card className="opacity-70">
            <ul className="divide-y divide-border">
              {exits.map((r) => (
                <li key={r.f} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <FundName f={r.f} fund={funds[r.f]} compact />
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

function FundName({ f, fund, compact }: { f: string; fund?: FundRef; compact?: boolean }) {
  const name = fund?.name ?? f;
  return (
    <div className="flex min-w-0 items-center gap-3">
      <FundAvatar initials={fund?.initials ?? name.slice(0, 2).toUpperCase()} size={compact ? 28 : 32} />
      <div className="min-w-0">
        <Link href={`/fund/${f}/`} className="block truncate rounded text-[14px] font-medium text-text hover:underline hover:decoration-border-strong hover:underline-offset-4">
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
