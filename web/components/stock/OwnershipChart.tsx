"use client";
// Funds holding per quarter. One axis only; shares and value live in the tooltip.
import EChart, { axisStyle, tipRow, tipTitle } from "../charts/EChart";
import { count, money, quarterLabel } from "@/lib/format";
import { useQuarter } from "@/lib/state";
import type { StockFile } from "@/lib/types";

export default function OwnershipChart({ ownership, quarter, label }: { ownership: StockFile["ownership"]; quarter: string; label: string }) {
  const { setQuarter } = useQuarter();
  const sel = ownership.find((o) => o.q === quarter);
  const peak = ownership.reduce((m, o) => Math.max(m, o.holders), 0);
  return (
    <EChart
      className="h-[220px] w-full"
      ariaLabel={`Number of tracked funds holding ${label} each quarter, peaking at ${peak}${sel ? `; ${sel.holders} in ${quarterLabel(sel.q)}` : ""}.`}
      deps={[ownership, quarter]}
      onEvents={{
        click: (p) => {
          const x = p as { seriesId?: string; dataIndex: number };
          if (x.seriesId === "holders" && ownership[x.dataIndex]) setQuarter(ownership[x.dataIndex].q);
        },
      }}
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
              tipRow(null, "Shares held", count(o.shares)) +
              tipRow(null, "Value", money(o.value))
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
          },
        ],
      })}
    />
  );
}
