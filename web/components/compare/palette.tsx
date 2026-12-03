// The comparison palette as CSS variables, so swatches, bars and the Venn match in both themes without a
// hydration flash. Dark mirrors ChartColors.series in components/charts/EChart.tsx; the light orange and aqua are
// one step darker than EChart's (#f47230 / #00b894 are 2.9:1 and 2.5:1 on white) so every mark clears 3:1.
export const SERIES_VARS = ["var(--cmp-0)", "var(--cmp-1)", "var(--cmp-2)"];
/** The same slots as hex, for canvas charts that cannot read CSS variables (Head-to-head race). */
export const SERIES_HEX = { dark: ["#4d8dff", "#e76624", "#00a888"], light: ["#2563eb", "#e2621b", "#00957a"] } as const;

export function SeriesStyle() {
  return (
    <style>{`
      :root{--cmp-0:#4d8dff;--cmp-1:#e76624;--cmp-2:#00a888}
      [data-theme="light"]{--cmp-0:#2563eb;--cmp-1:#e2621b;--cmp-2:#00957a}
    `}</style>
  );
}

/** Colour swatch + text label: the fund's colour is never the only way to tell funds apart. */
export function Swatch({ i, className = "" }: { i: number; className?: string }) {
  return <span aria-hidden className={`inline-block h-2.5 w-2.5 shrink-0 rounded-[3px] ${className}`} style={{ background: SERIES_VARS[i] }} />;
}

/** A thin horizontal bar in a fund's series colour. */
export function SeriesBar({ i, value, max }: { i: number; value: number; max: number }) {
  const w = max > 0 && value > 0 ? Math.max(2, Math.min(100, (value / max) * 100)) : 0;
  return (
    <span aria-hidden className="block h-[6px] w-full overflow-hidden rounded-full bg-surface-3">
      <span className="block h-full rounded-full" style={{ width: `${w}%`, background: SERIES_VARS[i] }} />
    </span>
  );
}
