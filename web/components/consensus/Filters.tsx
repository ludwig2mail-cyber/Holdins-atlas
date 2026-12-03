"use client";
// One row of filters (wraps on phones). Everything recomputes client-side from the quarter's rows.
import { STYLE_LABEL } from "@/lib/format";
import type { Style } from "@/lib/types";
import { cx } from "../ui";
import { DEFAULT_FILTERS, MAX_FUNDS, MIN_FUNDS, type Filters } from "./compute";

const STYLES: Style[] = ["value", "growth", "activist", "macro", "quant", "multi-strategy"];

const pill = "press inline-flex h-9 shrink-0 items-center rounded-full border px-3 text-[13px] font-medium";
const off = "border-border text-muted hover:border-border-strong hover:text-text";
const on = "border-accent/40 bg-accent-soft text-accent";

export function FilterBar({ value, onChange, sectors }: { value: Filters; onChange: (f: Filters) => void; sectors: string[] }) {
  const set = (patch: Partial<Filters>) => onChange({ ...value, ...patch });
  const toggleStyle = (s: Style) =>
    set({ styles: value.styles.includes(s) ? value.styles.filter((x) => x !== s) : [...value.styles, s] });
  const dirty =
    value.styles.length > 0 || value.minFunds !== DEFAULT_FILTERS.minFunds || value.sector !== DEFAULT_FILTERS.sector ||
    value.newOnly !== DEFAULT_FILTERS.newOnly || value.excludeEtf !== DEFAULT_FILTERS.excludeEtf;

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <div role="group" aria-label="Fund style" className="no-scrollbar -mx-4 flex max-w-[calc(100%+2rem)] gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:max-w-full sm:flex-wrap sm:px-0">
        <button type="button" aria-pressed={value.styles.length === 0} onClick={() => set({ styles: [] })}
          className={cx(pill, value.styles.length === 0 ? on : off)}>
          All styles
        </button>
        {STYLES.map((s) => (
          <button key={s} type="button" aria-pressed={value.styles.includes(s)} onClick={() => toggleStyle(s)}
            className={cx(pill, value.styles.includes(s) ? on : off)}>
            {STYLE_LABEL[s]}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Minimum number of funds buying" className="flex h-9 items-center rounded-full border border-border">
          <button type="button" aria-label="Fewer funds" disabled={value.minFunds <= MIN_FUNDS}
            onClick={() => set({ minFunds: Math.max(MIN_FUNDS, value.minFunds - 1) })}
            className="press flex h-9 w-9 items-center justify-center rounded-full text-muted hover:text-text disabled:opacity-30">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden><path d="M5 12h14" /></svg>
          </button>
          <span className="px-1 text-[13px] text-muted" aria-live="polite">
            <span className="num font-medium text-text">{value.minFunds}+</span> funds
          </span>
          <button type="button" aria-label="More funds" disabled={value.minFunds >= MAX_FUNDS}
            onClick={() => set({ minFunds: Math.min(MAX_FUNDS, value.minFunds + 1) })}
            className="press flex h-9 w-9 items-center justify-center rounded-full text-muted hover:text-text disabled:opacity-30">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
          </button>
        </div>

        <label className="relative">
          <span className="sr-only">Sector</span>
          <select value={value.sector} onChange={(e) => set({ sector: e.target.value })}
            className={cx("h-9 max-w-[220px] cursor-pointer appearance-none rounded-full border bg-surface pl-3 pr-8 text-[13px] font-medium",
              value.sector ? "border-accent/40 text-accent" : "border-border text-muted hover:border-border-strong hover:text-text")}>
            <option value="">All sectors</option>
            {sectors.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted"><path d="m6 9 6 6 6-6" /></svg>
        </label>

        <Toggle label="New positions only" checked={value.newOnly} onChange={(v) => set({ newOnly: v })} />
        <Toggle label="Exclude ETFs" checked={value.excludeEtf} onChange={(v) => set({ excludeEtf: v })} />

        {dirty && (
          <button type="button" onClick={() => onChange(DEFAULT_FILTERS)}
            className="press h-9 rounded-full px-3 text-[13px] font-medium text-muted hover:text-text">
            Reset
          </button>
        )}
      </div>
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
      className={cx(pill, "gap-2", checked ? "border-border-strong text-text" : off)}>
      <span aria-hidden className={cx("relative h-4 w-7 rounded-full transition-colors duration-150", checked ? "bg-accent" : "bg-surface-3")}>
        <span className={cx("absolute left-0.5 top-0.5 h-3 w-3 rounded-full bg-white transition-transform duration-150 ease-[var(--ease-out)]", checked && "translate-x-3")} />
      </span>
      {label}
    </button>
  );
}
