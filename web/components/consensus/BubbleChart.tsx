"use client";
// x = funds buying, y = dollars added, size = funds holding at quarter end. One hue only.
// Data items keep id = security key, so quarter and filter changes morph the bubbles in place.
import * as echarts from "echarts/core";
import { LabelLayout } from "echarts/features";
import { useRef } from "react";
import EChart, { axisStyle, baseOption, tipRow, tipTitle } from "../charts/EChart";
import { money } from "@/lib/format";
import type { Derived, FundInfo } from "./compute";
import { escapeHtml, jitter, label, usd } from "./compute";

// Lets the top labels avoid each other (hideOverlap). Registering on the shared core is idempotent.
echarts.use([LabelLayout]);

const LABELLED = 8;
const LABELLED_PHONE = 5;

interface Props {
  rows: Derived[];
  funds: Map<string, FundInfo>;
  fundsTracked: number;
  onPick: (r: Derived, at: { x: number; y: number } | undefined) => void;
  ariaLabel: string;
  /** phone layout: columns are ~50px apart, so bubbles shrink and fewer get a label */
  compact?: boolean;
}

export default function BubbleChart({ rows, funds, fundsTracked, onPick, ariaLabel, compact = false }: Props) {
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
  // bubble diameter range (px) and how far a bubble may drift from its whole-number column
  const [minSize, spread] = compact ? [6, 16] : [8, 24];
  const amp = compact ? 0.3 : 0.34;
  const labelled = compact ? LABELLED_PHONE : LABELLED;
  // Two labelled bubbles in the same column at a similar height would stack their labels (INTC under META, TSM on
  // NVDA). The lower-ranked of such a pair puts its label underneath instead. "Close" is in column units, so it is
  // wider on phones where a column is ~55px.
  const near = compact ? 0.75 : 0.3;
  const below = new Set<string>();
  const top = rows.filter((r) => r.rank <= labelled);
  for (const r of top) {
    const x = r.buyers + jitter(r.k, amp);
    if (top.some((o) => o.rank < r.rank && Math.abs(o.buyers + jitter(o.k, amp) - x) < near && o.added >= r.added * 0.5)) below.add(r.k);
  }
  // On touch screens the first tap shows the tooltip; a second tap on the same bubble opens it.
  const armed = useRef<string | null>(null);

  return (
    <EChart
      className="h-[340px] w-full sm:h-[440px]"
      ariaLabel={ariaLabel}
      deps={[rows, log, compact]}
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
      option={(c) => {
        const fill = alpha(c.accent, 0.45);
        return {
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
        // EChart merges the base option shallowly, so a chart's own tooltip must carry the shared tooltip style
        // itself (otherwise ECharts falls back to its white default in the dark theme)
        tooltip: {
          ...(baseOption(c, false).tooltip as object),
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
              tipRow(null, "$ added", usd(r.added)) +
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
            emphasis: { focus: "self", scale: 1.12, itemStyle: { color: c.accent } },
            blur: { itemStyle: { opacity: 0.18 } },
            // largest first so small bubbles stay clickable on top
            data: [...rows]
              .sort((a, b) => b.holders - a.holders)
              .map((r) => ({
                id: r.k,
                name: label(r),
                value: [r.buyers + jitter(r.k, amp), Math.max(r.added, floor || 1), r.holders],
                symbolSize: minSize + spread * Math.sqrt(Math.min(1, r.holders / denom)),
                // translucent fill with a solid accent edge: overlapping bubbles stay countable, and the edge keeps
                // each mark at 3:1 against the light card where a 55% fill alone would wash out
                itemStyle: { color: fill, borderColor: c.accent, borderWidth: 1 },
                label: {
                  show: r.rank <= labelled,
                  position: below.has(r.k) ? "bottom" : "top",
                  distance: 3,
                  formatter: label(r),
                  color: c.text,
                  // a halo in the card colour keeps a label legible where it crosses a neighbouring bubble
                  textBorderColor: c.surface,
                  textBorderWidth: 3,
                  fontSize: 11,
                  fontWeight: 600,
                  fontFamily: "var(--font-geist-mono), ui-monospace",
                },
              })),
          },
        ],
        };
      }}
    />
  );
}

/** "#4d8dff" + 0.45 -> "rgba(77,141,255,0.45)"; any other colour format is returned as is. */
function alpha(hex: string, a: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}
