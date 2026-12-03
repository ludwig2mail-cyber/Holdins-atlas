"use client";
// Weekly adjusted close with one dot per quarter end. Dot size = funds holding; the selected quarter is filled and
// marked by a thin vertical guide labelled above the plot, so the label never sits on the price line.
// The line is static across quarter changes, only the dots and the guide move.
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { EChartsType } from "echarts/core";
import EChart, { axisStyle, tipRow, tipTitle } from "../charts/EChart";
import { date, quarterLabel } from "@/lib/format";
import { useQuarter } from "@/lib/state";
import type { StockFile } from "@/lib/types";
import { periodEndOf } from "../ui";
import { fundsN } from "./format";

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

const NARROW = "(max-width: 639px)";

/** Phones get smaller dots: at 375px, 35 full-size quarter dots bury the price line. */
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

const usd = (v: number) => `$${v >= 1000 ? Math.round(v).toLocaleString("en-US") : v.toFixed(2)}`;

export default function PriceChart({ prices, ownership, quarter, label }: {
  prices: StockFile["prices"]; ownership: StockFile["ownership"]; quarter: string; label: string;
}) {
  const { setQuarter } = useQuarter();
  const points = useMemo(() => quarterPoints(prices, ownership), [prices, ownership]);
  const narrow = useNarrow();
  const maxH = Math.max(1, ...points.map((p) => p.h));
  const size = (h: number) => (narrow ? (h === 0 ? 3 : 3 + 4 * Math.sqrt(h / maxH)) : h === 0 ? 4 : 5 + 9 * Math.sqrt(h / maxH));
  const sel = points.find((p) => p.q === quarter);
  // keep the guide's label inside the chart near either edge
  const t0 = Date.parse(prices[0][0]);
  const span = Math.max(1, Date.parse(prices[prices.length - 1][0]) - t0);
  const edge = (d: string) => {
    const f = (Date.parse(d) - t0) / span;
    return f > 0.85 ? "right" : f < 0.12 ? "left" : "center";
  };

  // A tap anywhere in a dot's column selects that quarter: the dots are 3-7px on phones, far below a usable target.
  const live = useRef({ points, setQuarter });
  useEffect(() => {
    live.current = { points, setQuarter };
  });
  const onReady = (inst: EChartsType) => {
    inst.getZr().on("click", (e) => {
      const px: [number, number] = [e.offsetX, e.offsetY];
      if (!inst.containPixel("grid", px)) return;
      let best: Point | null = null;
      let bestDx = 14;
      for (const p of live.current.points) {
        const x = (inst.convertToPixel("grid", [p.d, p.p]) as number[])[0];
        const dx = Math.abs(x - px[0]);
        if (dx < bestDx) [best, bestDx] = [p, dx];
      }
      if (best) live.current.setQuarter(best.q);
    });
  };

  return (
    <EChart
      className="h-[240px] w-full sm:h-[300px]"
      ariaLabel={`Weekly price of ${label} from ${date(prices[0][0])} to ${date(prices[prices.length - 1][0])}, with the number of tracked funds holding it at each quarter end${sel ? `. ${quarterLabel(sel.q)}: ${sel.h} funds at ${usd(sel.p)}` : ""}.`}
      deps={[prices, points, quarter, narrow]}
      onReady={onReady}
      option={(c) => ({
        grid: { left: 4, right: 12, top: 32, bottom: 4, containLabel: true },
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
            // the selected quarter: a quiet full-height guide, labelled in the top margin above the plot
            markLine: {
              silent: true,
              symbol: "none",
              animation: false,
              lineStyle: { color: c.muted, type: [3, 3], width: 1, opacity: 0.6 },
              label: {
                show: true,
                position: "end",
                distance: 6,
                align: sel ? edge(sel.d) : "center",
                color: c.text,
                fontSize: 11,
                fontWeight: 600,
                fontFamily: "var(--font-geist-mono), ui-monospace",
                formatter: sel ? `${quarterLabel(sel.q)} · ${fundsN(sel.h)}` : "",
              },
              data: sel ? [{ xAxis: sel.d }] : [],
            },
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
                  : { color: c.surface, borderColor: c.accent, borderWidth: 1, opacity: 0.85 },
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
