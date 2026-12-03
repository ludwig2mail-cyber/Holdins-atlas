"use client";
// Shared controls for the Scorecard and Battles: method toggle (persisted), fund picker, honesty note.
import { useSyncExternalStore } from "react";
import { readLS, writeLS } from "@/lib/state";
import type { ScoreRow } from "@/lib/types";
import { Term, cx } from "../ui";
import { METHOD_LABEL, isScored, type Method } from "./util";

// ---- copy method, remembered across pages ----
const listeners = new Set<() => void>();
let current: Method | null = null;
function getMethod(): Method {
  if (!current) current = readLS<Method>("atlas.copyMethod", "equal") === "value" ? "value" : "equal";
  return current;
}
export function setMethod(m: Method) {
  current = m;
  writeLS("atlas.copyMethod", m);
  listeners.forEach((l) => l());
}
export function useMethod(): Method {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    getMethod,
    () => "equal",
  );
}

const NARROW = "(max-width: 639px)";
/** Phones: charts trade direct name labels for a key, so the plot keeps its width at 375px. */
export function useNarrow(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(NARROW);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(NARROW).matches,
    () => false,
  );
}

export function MethodToggle({ value, onChange, className }: { value: Method; onChange: (m: Method) => void; className?: string }) {
  const opts: Method[] = ["equal", "value"];
  return (
    <div role="group" aria-label="Weighting method" className={cx("relative grid h-10 grid-cols-2 rounded-full border border-border bg-surface-2 p-[3px] text-[13px] font-medium", className)}>
      <span
        aria-hidden
        className="absolute inset-y-[3px] left-[3px] w-[calc(50%-3px)] rounded-full border border-border-strong bg-surface-3 transition-transform duration-200 ease-[var(--ease-out)] motion-reduce:transition-none"
        style={{ transform: value === "value" ? "translateX(100%)" : "none" }}
      />
      {opts.map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={value === m}
          onClick={() => onChange(m)}
          className={cx("press relative z-10 rounded-full px-3 transition-colors", value === m ? "text-text" : "text-muted hover:text-text")}
        >
          <span className="sm:hidden">{m === "equal" ? "Equal" : "Value"}</span>
          <span className="hidden sm:inline">{METHOD_LABEL[m]}</span>
        </button>
      ))}
    </div>
  );
}

export function FundSelect({ id, label, rows, value, onChange, disabled, swatch, className }: {
  id: string; label: string; rows: ScoreRow[]; value: string; onChange: (slug: string) => void; disabled?: string; swatch?: string; className?: string;
}) {
  const sorted = [...rows].sort((a, b) => a.name.localeCompare(b.name));
  const scored = sorted.filter(isScored);
  const unscored = sorted.filter((r) => !isScored(r));
  const opt = (r: ScoreRow) => (
    <option key={r.slug} value={r.slug} disabled={r.slug === disabled}>
      {r.name}
    </option>
  );
  return (
    <div className={cx("min-w-0", className)}>
      <label htmlFor={id} className="mb-1.5 flex items-center gap-2 text-[12px] font-medium uppercase tracking-[0.06em] text-muted">
        {swatch && <span aria-hidden className="h-[3px] w-3.5 rounded-full" style={{ background: swatch }} />}
        {label}
      </label>
      <div className="relative">
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-10 w-full min-w-0 cursor-pointer appearance-none truncate rounded-[10px] border border-border bg-surface-2 pl-3 pr-9 text-[14px] font-medium text-text transition-colors hover:border-border-strong"
        >
          {unscored.length ? (
            <>
              <optgroup label="Scored">{scored.map(opt)}</optgroup>
              <optgroup label="Not scored (too little price history)">{unscored.map(opt)}</optgroup>
            </>
          ) : (
            sorted.map(opt)
          )}
        </select>
        <svg aria-hidden width="12" height="12" viewBox="0 0 12 12" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted">
          <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    </div>
  );
}

export function HonestyNote({ className }: { className?: string }) {
  return (
    <p className={cx("max-w-3xl text-[12px] leading-relaxed text-muted", className)}>
      <span className="font-medium text-text">Past results. Hypothetical:</span> ignores trading costs, taxes and timing within the day.{" "}
      <Term term="13F">13F</Term> shows long positions only (no shorts, cash or bonds). Stocks that were later delisted often have no
      price here, so a copy skips filings it cannot price (holding cash instead) and funds with too few priced filings are not scored.
      Not investment advice.
    </p>
  );
}
