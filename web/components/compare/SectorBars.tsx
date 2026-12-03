"use client";
// Grouped horizontal bars: one bar per picked fund in each sector, with a thin S&P 500 tick.
// Series ids are the slot numbers, so changing the quarter or a fund morphs the bars.
// The parent remounts this chart when the number of funds changes (merge mode keeps old series).
import { pct } from "@/lib/format";
import EChart, { axisStyle, tipRow, tipTitle } from "../charts/EChart";

export default function SectorBars({ names, funds, labels, spx, height }: {
  names: string[];
  funds: Record<string, number>[];
  labels: string[];
  spx: Record<string, number> | null;
  height: number;
}) {
  const key = names.join("|") + "#" + funds.map((f) => names.map((n) => f[n] ?? 0).join(",")).join(";") + "#" + labels.join(",");
  const few = funds.length <= 2;
  const barW = few ? 9 : 7;
  return (
    <EChart
      ariaLabel={`Sector weights compared: ${names
        .map((n) => `${n}: ${funds.map((f, i) => `${labels[i]} ${pct(f[n] ?? 0)}`).join(", ")}${spx && spx[n] != null ? `, S&P 500 ${pct(spx[n])}` : ""}`)
        .join("; ")}`}
      style={{ height }}
      className="w-full"
      deps={[key, !!spx]}
      notMerge={false}
      option={(c) => {
        const series: Record<string, unknown>[] = funds.map((f, i) => ({
          id: `f${i}`,
          name: labels[i],
          type: "bar",
          barWidth: barW,
          barGap: "30%",
          itemStyle: { color: c.series[i], borderRadius: [0, 3, 3, 0] },
          label: few
            ? {
                show: true,
                position: "right",
                distance: 6,
                color: c.muted,
                fontSize: 11,
                fontFamily: "var(--font-geist-mono), ui-monospace",
                formatter: (p: { value: number }) => (p.value > 0 ? pct(p.value) : ""),
              }
            : { show: false },
          data: names.map((n) => f[n] ?? 0),
        }));
        series.push(
          spx
            ? {
                id: "spx",
                name: "S&P 500",
                type: "scatter",
                symbol: "rect",
                symbolSize: [2, funds.length * (barW + 3) + 6],
                itemStyle: { color: c.text, opacity: 0.75 },
                z: 5,
                // no tick where the index has no weight on record (e.g. "Unclassified")
                data: names.filter((n) => spx[n] != null).map((n) => [spx[n], n]),
              }
            : { id: "spx", type: "scatter", data: [] },
        );
        return {
          grid: { left: 4, right: few ? 52 : 16, top: 4, bottom: 4, containLabel: true },
          tooltip: {
            trigger: "axis",
            axisPointer: { type: "shadow", shadowStyle: { color: c.surface2, opacity: 0.6 } },
            formatter: (ps: { seriesName: string; value: number | [number, string]; color: string; axisValue: string; seriesId: string }[]) =>
              tipTitle(ps[0]?.axisValue ?? "") +
              ps
                .map((p) => {
                  const v = Array.isArray(p.value) ? p.value[0] : p.value;
                  return p.seriesId === "spx" ? tipRow(null, "│ S&P 500", pct(v)) : tipRow(p.color, p.seriesName, pct(v));
                })
                .join(""),
          },
          xAxis: { type: "value", min: 0, max: (v: { max: number }) => Math.min(1, v.max * 1.1), show: false },
          yAxis: {
            type: "category",
            inverse: true,
            data: names,
            ...axisStyle(c),
            axisLabel: { color: c.text, fontSize: 12, margin: 12, width: 140, overflow: "truncate" },
          },
          series,
        };
      }}
    />
  );
}
