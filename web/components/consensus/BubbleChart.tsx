"use client";
// x = funds buying, y = dollars added, size = funds holding at quarter end. One hue only.
// Data items keep id = security key, so quarter and filter changes morph the bubbles in place.
import * as echarts from "echarts/core";
import { LabelLayout } from "echarts/features";
import { useRef } from "react";
import EChart, { axisStyle, tipRow, tipTitle } from "../charts/EChart";
import { money } from "@/lib/format";
import type { Derived, FundInfo } from "./compute";
import { escapeHtml, jitter, label } from "./compute";

// Lets the top labels avoid each other (hideOverlap). Registering on the shared core is idempotent.
echarts.use([LabelLayout]);

const LABELLED = 8;

interface Props {
  rows: Derived[];
  funds: Map<string, FundInfo>;
  fundsTracked: number;
  onPick: (r: Derived, at: { x: number; y: number } | undefined) => void;
  ariaLabel: string;
}

export default function BubbleChart({ rows, funds, fundsTracked, onPick, ariaLabel }: Props) {
  const byKey = new Map(rows.map((r) => [r.k, r]));
  const positive = rows.map((r) => r.added).filter((v) => v > 0);
  const lo = positive.length ? Math.min(...positive) : 1;
  const hi = positive.length ? Math.max(...positive) : 1;
  const log = hi / lo > 50;
  // a style filter can leave a stock with a tiny or negative dollar total; pin it to the floor of the axis
  const floor = log ? lo / 1.6 : 0;
  const xs = rows.map((r) => r.buyers);
  const xMin = xs.length ? Math.min(...xs) : 2;
  const xMax = xs.length ? Math.max(...xs) : 10;
  const ticks = Array.from({ length: xMax - xMin + 1 }, (_, i) => xMin + i);
  const denom = Math.max(1, fundsTracked);
  // On touch screens the first tap shows the tooltip; a second tap on the same bubble opens it.
  const armed = useRef<string | null>(null);

  return (
    <EChart
      className="h-[340px] w-full sm:h-[440px]"
      ariaLabel={ariaLabel}
      deps={[rows, log]}
      onEvents={{
        click: (p) => {
          const x = p as { data?: { id?: string }; event?: { event?: MouseEvent } };
          const r = x.data?.id ? byKey.get(x.data.id) : undefined;
          const ev = x.event?.event;
          if (!r) return;
          const pt = ev && "pointerType" in ev ? (ev as PointerEvent).pointerType : null;
          const touch = pt ? pt !== "mouse" : window.matchMedia("(hover: none)").matches;
          if (touch && armed.current !== r.k) {
            armed.current = r.k;
            return;
          }
          armed.current = null;
          onPick(r, ev && "clientX" in ev ? { x: ev.clientX, y: ev.clientY } : undefined);
        },
      }}
      option={(c) => ({
        grid: { left: 4, right: 20, top: 24, bottom: 4, containLabel: true },
        xAxis: {
          type: "value",
          min: xMin - 0.6,
          max: xMax + 0.6,
          ...axisStyle(c),
          // the axis is padded by 0.6 either side, so ticks would fall between whole counts: pin them to integers
          axisTick: { ...axisStyle(c).axisTick, customValues: ticks },
          splitLine: { show: true, lineStyle: { color: c.border, opacity: 0.35 } },
          axisLabel: { ...axisStyle(c).axisLabel, customValues: ticks, formatter: (v: number) => String(v) },
        },
        yAxis: log
          ? { type: "log", logBase: 10, ...axisStyle(c), axisLabel: { ...axisStyle(c).axisLabel, formatter: (v: number) => money(v, 0) } }
          : { type: "value", min: 0, splitNumber: 4, ...axisStyle(c), axisLabel: { ...axisStyle(c).axisLabel, formatter: (v: number) => money(v, 0) } },
        tooltip: {
          trigger: "item",
          formatter: (p: unknown) => {
            const id = (p as { data?: { id?: string } }).data?.id;
            const r = id ? byKey.get(id) : undefined;
            if (!r) return "";
            const top = r.by.slice(0, 3).map((b) => escapeHtml(funds.get(b.f)?.name ?? b.f));
            return (
              tipTitle(`${r.t ? `${escapeHtml(r.t)} · ` : ""}${escapeHtml(r.n)}`) +
              tipRow(c.accent, "Funds buying", String(r.buyers), true) +
              tipRow(null, "New positions", String(r.newBuyers)) +
              tipRow(null, "$ added", money(r.added)) +
              tipRow(null, "Funds holding", String(r.holders)) +
              (top.length
                ? `<div style="margin-top:6px;padding-top:6px;border-top:1px solid ${c.border};color:${c.muted};max-width:240px;white-space:normal;line-height:18px">Top buyers: <span style="color:${c.text}">${top.join(", ")}</span></div>`
                : "")
            );
          },
        },
        series: [
          {
            id: "consensus",
            type: "scatter",
            cursor: "pointer",
            labelLayout: { hideOverlap: true },
            emphasis: { focus: "self", scale: 1.12, itemStyle: { opacity: 0.9 } },
            blur: { itemStyle: { opacity: 0.18 } },
            // largest first so small bubbles stay clickable on top
            data: [...rows]
              .sort((a, b) => b.holders - a.holders)
              .map((r) => ({
                id: r.k,
                name: label(r),
                value: [r.buyers + jitter(r.k), Math.max(r.added, floor || 1), r.holders],
                symbolSize: 8 + 30 * Math.sqrt(Math.min(1, r.holders / denom)),
                itemStyle: { color: c.accent, opacity: 0.55, borderColor: c.surface, borderWidth: 1.5 },
                label: {
                  show: r.rank <= LABELLED,
                  position: "top",
                  distance: 4,
                  formatter: label(r),
                  color: c.text,
                  fontSize: 11,
                  fontWeight: 600,
                  fontFamily: "var(--font-geist-mono), ui-monospace",
                },
              })),
          },
        ],
      })}
    />
  );
}
