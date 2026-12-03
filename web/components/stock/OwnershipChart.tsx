"use client";
// Funds holding per quarter. One axis only; shares and value live in the tooltip.
import { useEffect, useRef } from "react";
import type { EChartsType } from "echarts/core";
import EChart, { axisStyle, tipRow, tipTitle } from "../charts/EChart";
import { quarterLabel } from "@/lib/format";
import { countCol, moneyCol } from "./format";
import { useQuarter } from "@/lib/state";
import type { StockFile } from "@/lib/types";

export default function OwnershipChart({ ownership, quarter, label }: { ownership: StockFile["ownership"]; quarter: string; label: string }) {
  const { setQuarter } = useQuarter();
  const sel = ownership.find((o) => o.q === quarter);
  const peak = ownership.reduce((m, o) => Math.max(m, o.holders), 0);
  // A tap anywhere in a quarter's column selects it: on phones a bar is ~6px wide and a zero quarter has no bar at all.
  const live = useRef({ ownership, setQuarter });
  useEffect(() => {
    live.current = { ownership, setQuarter };
  });
  const onReady = (inst: EChartsType) => {
    inst.getZr().on("click", (e) => {
      const px: [number, number] = [e.offsetX, e.offsetY];
      if (!inst.containPixel("grid", px)) return;
      const i = Math.round((inst.convertFromPixel("grid", px) as number[])[0]);
      const o = live.current.ownership[i];
      if (o) live.current.setQuarter(o.q);
    });
  };
  return (
    <EChart
      className="absolute inset-0"
      ariaLabel={`Number of tracked funds holding ${label} each quarter, peaking at ${peak}${sel ? `; ${sel.holders} in ${quarterLabel(sel.q)}` : ""}.`}
      deps={[ownership, quarter]}
      onReady={onReady}
      option={(c) => ({
        grid: { left: 4, right: 4, top: 12, bottom: 4, containLabel: true },
        xAxis: {
          type: "category",
          data: ownership.map((o) => o.q),
          ...axisStyle(c),
          axisLabel: {
            ...axisStyle(c).axisLabel,
            interval: 0,
            hideOverlap: true,
            formatter: (q: string) => (q.endsWith("Q1") ? q.slice(0, 4) : ""),
          },
        },
        yAxis: {
          type: "value",
          minInterval: 1,
          splitNumber: 3,
          ...axisStyle(c),
        },
        tooltip: {
          trigger: "axis",
          axisPointer: { type: "shadow", shadowStyle: { color: c.surface3, opacity: 0.5 } },
          formatter: (ps: unknown) => {
            const i = (ps as { dataIndex: number }[])[0]?.dataIndex;
            const o = ownership[i];
            if (!o) return "";
            return (
              tipTitle(quarterLabel(o.q)) +
              tipRow(c.accent, "Funds holding", String(o.holders), true) +
              tipRow(null, "Shares held", o.holders ? countCol(o.shares, true) : "—") +
              tipRow(null, "Value", o.holders ? moneyCol(o.value, true) : "—")
            );
          },
        },
        series: [
          {
            id: "holders",
            type: "bar",
            barMaxWidth: 18,
            barCategoryGap: "28%",
            cursor: "pointer",
            data: ownership.map((o) => ({
              id: o.q,
              value: o.holders,
              itemStyle: { color: c.accent, opacity: o.q === quarter ? 1 : 0.32, borderRadius: [3, 3, 0, 0] },
            })),
            emphasis: { itemStyle: { opacity: 1 } },
            // a selected quarter with no holders has no bar to light up: mark its slot on the baseline instead
            markPoint: {
              silent: true,
              animation: false,
              symbol: "rect",
              symbolSize: [10, 3],
              itemStyle: { color: c.accent },
              label: { show: false },
              data: sel && sel.holders === 0 ? [{ coord: [sel.q, 0], symbolOffset: [0, -1.5] }] : [],
            },
          },
        ],
      })}
    />
  );
}
