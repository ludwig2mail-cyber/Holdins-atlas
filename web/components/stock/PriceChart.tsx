"use client";
// Weekly adjusted close with one dot per quarter end. Dot size = funds holding; the selected quarter is filled
// and labelled. The line is static across quarter changes, only the dots morph.
import { useMemo } from "react";
import EChart, { axisStyle, tipRow, tipTitle } from "../charts/EChart";
import { date, quarterLabel } from "@/lib/format";
import { useQuarter } from "@/lib/state";
import type { StockFile } from "@/lib/types";
import { periodEndOf } from "../ui";

type Point = { q: string; d: string; p: number; h: number };

/** Last weekly close on or before each quarter end (prices are ascending). */
function quarterPoints(prices: StockFile["prices"], ownership: StockFile["ownership"]): Point[] {
  const out: Point[] = [];
  let j = 0;
  for (const o of ownership) {
    const end = periodEndOf(o.q);
    while (j + 1 < prices.length && prices[j + 1][0] <= end) j++;
    if (!prices.length || prices[j][0] > end) continue;
    // a quarter end far past the last price (stale series) would sit on an old price: skip it
    const gapDays = (Date.parse(end) - Date.parse(prices[j][0])) / 86_400_000;
    if (gapDays > 14) continue;
    out.push({ q: o.q, d: prices[j][0], p: prices[j][1], h: o.holders });
  }
  return out;
}

const usd = (v: number) => `$${v >= 1000 ? Math.round(v).toLocaleString("en-US") : v.toFixed(2)}`;

export default function PriceChart({ prices, ownership, quarter, label }: {
  prices: StockFile["prices"]; ownership: StockFile["ownership"]; quarter: string; label: string;
}) {
  const { setQuarter } = useQuarter();
  const points = useMemo(() => quarterPoints(prices, ownership), [prices, ownership]);
  const maxH = Math.max(1, ...points.map((p) => p.h));
  const size = (h: number) => (h === 0 ? 5 : 6 + 10 * Math.sqrt(h / maxH));
  const sel = points.find((p) => p.q === quarter);

  return (
    <EChart
      className="h-[240px] w-full sm:h-[300px]"
      ariaLabel={`Weekly price of ${label} from ${date(prices[0][0])} to ${date(prices[prices.length - 1][0])}, with the number of tracked funds holding it at each quarter end${sel ? `. ${quarterLabel(sel.q)}: ${sel.h} funds at ${usd(sel.p)}` : ""}.`}
      deps={[prices, points, quarter]}
      onEvents={{
        click: (p) => {
          const x = p as { seriesId?: string; dataIndex: number };
          if (x.seriesId === "owners") setQuarter(points[x.dataIndex].q);
        },
      }}
      option={(c) => ({
        grid: { left: 4, right: 12, top: 28, bottom: 4, containLabel: true },
        xAxis: {
          type: "time",
          ...axisStyle(c),
          splitLine: { show: false },
          axisLabel: { ...axisStyle(c).axisLabel, hideOverlap: true, formatter: { year: "{yyyy}", month: "{MMM}", day: "{MMM} {d}" } },
        },
        yAxis: {
          type: "value",
          scale: true,
          splitNumber: 4,
          ...axisStyle(c),
          axisLabel: { ...axisStyle(c).axisLabel, formatter: (v: number) => `$${v >= 1000 ? `${Math.round(v / 100) / 10}K` : v}` },
        },
        tooltip: {
          trigger: "axis",
          axisPointer: { type: "line", lineStyle: { color: c.border, width: 1 } },
          formatter: (ps: unknown) => {
            const arr = ps as { seriesId: string; dataIndex: number }[];
            const line = arr.find((x) => x.seriesId === "price");
            const dot = arr.find((x) => x.seriesId === "owners");
            const row = line ? prices[line.dataIndex] : null;
            // axis tooltips pick the nearest dot however far away it is: only name the quarter on its own week
            const near = dot ? points[dot.dataIndex] : null;
            const pt = near && (!row || near.d === row[0]) ? near : null;
            let html = row ? tipTitle(date(row[0])) + tipRow(c.accent, "Adjusted close", usd(row[1]), true) : "";
            if (pt) html += tipRow(null, `${quarterLabel(pt.q)} · ${pt.h} fund${pt.h === 1 ? "" : "s"}`, "");
            return html;
          },
        },
        series: [
          {
            id: "price",
            type: "line",
            data: prices,
            showSymbol: false,
            symbol: "none",
            lineStyle: { color: c.accent, width: 1.5 },
            emphasis: { disabled: true },
            z: 2,
          },
          {
            id: "owners",
            type: "scatter",
            data: points.map((p) => {
              const on = p.q === quarter;
              return {
                id: p.q,
                value: [p.d, p.p],
                symbolSize: on ? size(p.h) + 4 : size(p.h),
                itemStyle: on
                  ? { color: c.accent, borderColor: c.surface, borderWidth: 2, opacity: 1 }
                  : { color: c.surface, borderColor: c.accent, borderWidth: 1.25, opacity: 0.9 },
                label: on
                  ? {
                    show: true,
                    position: "top",
                    distance: 6,
                    formatter: `${p.h} fund${p.h === 1 ? "" : "s"}`,
                    color: c.text,
                    fontSize: 11,
                    fontWeight: 600,
                    fontFamily: "var(--font-geist-mono), ui-monospace",
                  }
                  : { show: false },
              };
            }),
            cursor: "pointer",
            emphasis: { scale: 1.2 },
            z: 3,
          },
        ],
      })}
    />
  );
}
