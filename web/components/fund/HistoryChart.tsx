"use client";
// Stacked area of the latest top-10 weights across every quarter on record, one blue ramp
// (largest = darkest), thin surface-coloured seams between bands, crosshair tooltip.
import type { EChartsType } from "echarts/core";
import { useMemo, useRef } from "react";
import { pct, quarterLabel } from "@/lib/format";
import { useTheme } from "@/lib/state";
import type { Fund } from "@/lib/types";
import EChart, { axisStyle, readColors, tipRow, tipTitle, type ChartColors } from "../charts/EChart";

type History = Fund["history"];
const OTHER = "Everything else";

function bandColors(c: ChartColors, n: number): string[] {
  // Spread n bands over the ramp so a 4-stock fund still gets clearly distinct steps.
  const last = c.ramp.length - 1;
  return Array.from({ length: n }, (_, i) => c.ramp[n <= 1 ? 0 : Math.round((i * last) / (n - 1))]);
}

export default function HistoryChart({ history, markQ, name }: { history: History; markQ: string; name: string }) {
  const theme = useTheme();
  const colors = useMemo(() => readColors(theme), [theme]);
  const chart = useRef<EChartsType | null>(null);
  const { keys, labels, rows } = history;
  const qs = rows.map((r) => r.q);
  const markRow = rows.find((r) => r.q === markQ) ?? rows[rows.length - 1];
  const legendColors = bandColors(colors, keys.length);
  const dataKey = `${keys.join()}|${qs.length}`;

  const hl = (type: "highlight" | "downplay", id: string) => chart.current?.dispatchAction({ type, seriesId: id });

  return (
    <div>
      <EChart
        ariaLabel={`Stacked area chart of ${name}'s ten largest positions as a share of the portfolio, ${quarterLabel(qs[0])} to ${quarterLabel(qs[qs.length - 1])}`}
        className="h-[300px] w-full sm:h-[340px]"
        deps={[dataKey, markQ]}
        onReady={(c) => (chart.current = c)}
        option={(c) => {
          const bc = bandColors(c, keys.length);
          const band = (id: string, label: string, color: string, data: number[], extra: object = {}) => ({
            id,
            name: label,
            type: "line",
            stack: "w",
            symbol: "none",
            smooth: false,
            data,
            color,
            lineStyle: { width: 1.5, color: c.surface },
            itemStyle: { color, borderColor: c.surface },
            areaStyle: { color, opacity: 1 },
            emphasis: { focus: "series", lineStyle: { width: 1.5, color: c.surface } },
            blur: { areaStyle: { opacity: 0.35 } },
            ...extra,
          });
          return {
            grid: { left: 44, right: 8, top: 12, bottom: 28 },
            tooltip: {
              trigger: "axis",
              axisPointer: { type: "line", lineStyle: { color: c.text, opacity: 0.35, width: 1 } },
              formatter: (ps: { seriesName: string; value: number; color: string; axisValue: string }[]) => {
                if (!ps.length) return "";
                const items = ps.filter((p) => p.value > 0 && p.seriesName !== OTHER).sort((a, b) => b.value - a.value);
                const other = ps.find((p) => p.seriesName === OTHER);
                return (
                  tipTitle(quarterLabel(ps[0].axisValue)) +
                  items.map((p) => tipRow(p.color, p.seriesName, pct(p.value))).join("") +
                  (other ? tipRow(c.surface3, OTHER, pct(other.value)) : "")
                );
              },
            },
            xAxis: {
              type: "category",
              boundaryGap: false,
              data: qs,
              ...axisStyle(c),
              axisLabel: {
                ...axisStyle(c).axisLabel,
                interval: 0,
                formatter: (v: string) => (v.endsWith("Q1") && (+v.slice(0, 4) % (qs.length > 20 ? 2 : 1) === 0) ? v.slice(0, 4) : ""),
              },
              splitLine: { show: false },
            },
            yAxis: {
              type: "value",
              min: 0,
              max: 1,
              interval: 0.25,
              ...axisStyle(c),
              axisLabel: { ...axisStyle(c).axisLabel, formatter: (v: number) => pct(v, 0) },
            },
            series: [
              ...keys.map((k, i) => band(k, labels[i], bc[i], rows.map((r) => r.w[i]))),
              band("__other", OTHER, c.surface3, rows.map((r) => r.other), {
                markLine: {
                  silent: true,
                  symbol: "none",
                  animation: false,
                  label: { show: false },
                  lineStyle: { color: c.text, type: "dashed", width: 1, opacity: 0.6 },
                  data: [{ xAxis: markQ }],
                },
              }),
            ],
          };
        }}
      />
      <ul className="mt-5 grid grid-cols-2 gap-x-6 gap-y-2 text-[12px] sm:grid-cols-3 lg:grid-cols-6" aria-label={`Weights in ${quarterLabel(markRow.q)}`}>
        {keys.map((k, i) => (
          <li key={k} className="flex min-w-0 items-center gap-2" onMouseEnter={() => hl("highlight", k)} onMouseLeave={() => hl("downplay", k)}>
            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: legendColors[i] }} />
            <span className="num truncate text-text" title={labels[i]}>{labels[i]}</span>
            <span className="num ml-auto text-muted">{pct(markRow.w[i])}</span>
          </li>
        ))}
        <li className="flex min-w-0 items-center gap-2" onMouseEnter={() => hl("highlight", "__other")} onMouseLeave={() => hl("downplay", "__other")}>
          <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-[3px] border border-border-strong bg-surface-3" />
          <span className="truncate text-muted">{OTHER}</span>
          <span className="num ml-auto text-muted">{pct(markRow.other)}</span>
        </li>
      </ul>
    </div>
  );
}
