"use client";
// Horizontal bar pairs: fund (accent) vs S&P 500 (muted). Sorted by the fund's weight.
import { useSyncExternalStore } from "react";
import { pct } from "@/lib/format";
import EChart, { axisStyle, tipRow, tipTitle } from "../charts/EChart";

const LAST = new Set(["Unclassified", "Other"]);
const NARROW = "(max-width: 639px)";

/** Phones get narrower category labels so the bars keep usable room at 375px. */
function useNarrow(): boolean {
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

export default function SectorChart({ fund, spx, height }: { fund: Record<string, number>; spx: Record<string, number> | null; height: number }) {
  const names = Array.from(new Set([...Object.keys(fund), ...Object.keys(spx ?? {})])).sort((a, b) => {
    if (LAST.has(a) !== LAST.has(b)) return LAST.has(a) ? 1 : -1;
    return (fund[b] ?? 0) - (fund[a] ?? 0) || (spx?.[b] ?? 0) - (spx?.[a] ?? 0);
  });
  const key = names.map((n) => `${n}:${fund[n] ?? 0}`).join("|");
  const narrow = useNarrow();
  return (
    <EChart
      ariaLabel={`Sector weights of this fund${spx ? " compared with the S&P 500" : ""}: ${names.filter((n) => fund[n]).map((n) => `${n} ${pct(fund[n])}`).join(", ")}`}
      style={{ height }}
      className="w-full"
      deps={[key, !!spx, narrow]}
      option={(c) => {
        const label = (color: string) => ({
          show: true,
          position: "right" as const,
          distance: 6,
          color,
          fontSize: 11,
          fontFamily: "var(--font-geist-mono), ui-monospace",
          formatter: (p: { value: number }) => (p.value > 0 ? pct(p.value) : ""),
        });
        return {
          grid: { left: 4, right: narrow ? 44 : 56, top: 4, bottom: 4, containLabel: true },
          tooltip: {
            trigger: "axis",
            axisPointer: { type: "shadow", shadowStyle: { color: c.surface2, opacity: 0.6 } },
            formatter: (ps: { seriesName: string; value: number; color: string; axisValue: string }[]) =>
              tipTitle(ps[0]?.axisValue ?? "") + ps.map((p) => tipRow(p.color, p.seriesName, pct(p.value))).join(""),
          },
          xAxis: { type: "value", max: (v: { max: number }) => Math.min(1, v.max * 1.12), show: false },
          yAxis: {
            type: "category",
            inverse: true,
            data: names,
            ...axisStyle(c),
            axisLabel: { color: c.text, fontSize: narrow ? 11 : 12, margin: narrow ? 8 : 12, width: narrow ? 100 : 150, overflow: "truncate" },
          },
          series: [
            {
              id: "fund",
              name: "This fund",
              type: "bar",
              barWidth: 9,
              barGap: "35%",
              itemStyle: { color: c.accent, borderRadius: [0, 4, 4, 0] },
              label: label(c.text),
              data: names.map((n) => fund[n] ?? 0),
            },
            ...(spx
              ? [{
                  id: "spx",
                  name: "S&P 500",
                  type: "bar",
                  barWidth: 9,
                  itemStyle: { color: c.muted, borderRadius: [0, 4, 4, 0] },
                  label: label(c.muted),
                  data: names.map((n) => spx[n] ?? 0),
                }]
              : []),
          ],
        };
      }}
    />
  );
}
