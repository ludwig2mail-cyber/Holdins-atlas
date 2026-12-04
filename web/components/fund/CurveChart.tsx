"use client";
// Growth of $1: copycat portfolio (accent) vs SPY (muted). Both series start at 1.
import { date } from "@/lib/format";
import EChart, { axisStyle, tipRow, tipTitle } from "../charts/EChart";

export default function CurveChart({ curve, name, className = "h-[220px] w-full" }: { curve: [string, number, number][]; name: string; className?: string }) {
  const last = curve[curve.length - 1];
  // Whole dollars on the axis ("$1", "$2"), unless the curves stay inside a narrow band and the ticks fall between
  // dollars; then cents, as in the figures beside the chart ("$1.20").
  const vals = curve.flatMap((r) => [r[1], r[2]]);
  const wide = Math.max(...vals) - Math.min(...vals) >= 1.5;
  return (
    <EChart
      ariaLabel={`Growth of $1 copying ${name} versus SPY, from ${date(curve[0][0])} to ${date(last[0])}: $${last[1].toFixed(2)} versus $${last[2].toFixed(2)}`}
      className={className}
      deps={[curve.length, last[0], last[1]]}
      option={(c) => ({
        grid: { left: 40, right: 8, top: 8, bottom: 24 },
        tooltip: {
          trigger: "axis",
          axisPointer: { type: "line", lineStyle: { color: c.text, opacity: 0.35, width: 1 } },
          formatter: (ps: { seriesName: string; value: [string, number]; color: string }[]) =>
            ps.length
              ? tipTitle(date(ps[0].value[0])) + ps.map((p) => tipRow(p.color, p.seriesName, `$${p.value[1].toFixed(2)}`)).join("")
              : "",
        },
        xAxis: {
          type: "time",
          ...axisStyle(c),
          splitLine: { show: false },
          axisLabel: { ...axisStyle(c).axisLabel, formatter: "{yyyy}", hideOverlap: true },
        },
        yAxis: {
          type: "value",
          scale: true,
          splitNumber: 3,
          minInterval: wide ? 1 : undefined,
          ...axisStyle(c),
          axisLabel: { ...axisStyle(c).axisLabel, formatter: (v: number) => `$${v.toFixed(wide ? 0 : 2)}` },
        },
        series: [
          {
            id: "spy",
            name: "SPY",
            type: "line",
            symbol: "none",
            color: c.muted,
            lineStyle: { width: 1.5, color: c.muted },
            data: curve.map((r) => [r[0], r[2]]),
          },
          {
            id: "fund",
            name: "Copycat",
            type: "line",
            symbol: "none",
            color: c.accent,
            lineStyle: { width: 2, color: c.accent },
            data: curve.map((r) => [r[0], r[1]]),
            markLine: {
              silent: true,
              symbol: "none",
              animation: false,
              label: { show: false },
              lineStyle: { color: c.border, type: "dashed", width: 1 },
              data: [{ yAxis: 1 }],
            },
          },
        ],
      })}
    />
  );
}
