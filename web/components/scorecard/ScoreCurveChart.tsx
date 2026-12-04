"use client";
// Growth of $10,000: copycat (accent, solid) vs SPY (muted, dashed), both labelled where the lines end.
import { useEffect, useRef, useState } from "react";
import { date } from "@/lib/format";
import EChart, { axisStyle, tipRow, tipTitle } from "../charts/EChart";
import { START_CASH, dollars, endDollars, kDollars, niceRange, spreadLabels, yearTick, type Curve } from "./util";

const GRID = { left: 52, right: 76, top: 16, bottom: 28 };

export default function ScoreCurveChart({ curve, name, methodKey }: { curve: Curve; name: string; methodKey: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [h, setH] = useState(320);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setH(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const copy = curve.map((r) => [r[0], r[1] * START_CASH] as [string, number]);
  const spy = curve.map((r) => [r[0], r[2] * START_CASH] as [string, number]);
  const last = curve[curve.length - 1];
  const all = [...copy, ...spy].map((p) => p[1]);
  const { min, max, step } = niceRange(Math.min(...all), Math.max(...all));
  const [offCopy, offSpy] = spreadLabels([last[1] * START_CASH, last[2] * START_CASH], min, max, h - GRID.top - GRID.bottom, 32);

  return (
    <div ref={wrap} className="h-[280px] w-full sm:h-[340px]">
      <EChart
        ariaLabel={`Growth of $10,000 copying ${name} versus SPY, ${date(curve[0][0])} to ${date(last[0])}: ${dollars(last[1] * START_CASH)} versus ${dollars(last[2] * START_CASH)}.`}
        className="h-full w-full"
        deps={[name, methodKey, curve.length, last[1], h]}
        option={(c) => {
          const label = (title: string, color: string, off: number) => ({
            show: true,
            distance: 8,
            offset: [0, off],
            formatter: (p: { value: [string, number] }) => `{n|${title}}\n{v|${endDollars(p.value[1])}}`,
            rich: {
              n: { color: c.muted, fontSize: 11, lineHeight: 14 },
              v: { color, fontSize: 12, lineHeight: 15, fontWeight: 600, fontFamily: "var(--font-geist-mono), ui-monospace" },
            },
          });
          return {
            grid: GRID,
            tooltip: {
              trigger: "axis",
              axisPointer: {
                type: "cross",
                lineStyle: { color: c.text, opacity: 0.3, width: 1 },
                crossStyle: { color: c.text, opacity: 0.3, width: 1 },
                label: { backgroundColor: c.surface3, color: c.text, fontSize: 11, fontFamily: "var(--font-geist-mono), ui-monospace",
                  formatter: (p: { axisDimension: string; value: number }) => (p.axisDimension === "x" ? date(new Date(p.value).toISOString()) : endDollars(p.value)) },
              },
              formatter: (ps: { seriesId: string; value: [string, number]; color: string }[]) => {
                if (!ps.length) return "";
                const get = (id: string) => ps.find((p) => p.seriesId === id);
                const a = get("copy"), s = get("spy");
                return (
                  tipTitle(date(ps[0].value[0])) +
                  (a ? tipRow(c.accent, "Copycat", dollars(a.value[1]), true) : "") +
                  (s ? tipRow(c.muted, "SPY", dollars(s.value[1])) : "")
                );
              },
            },
            xAxis: {
              type: "time",
              ...axisStyle(c),
              splitLine: { show: false },
              axisLabel: { ...axisStyle(c).axisLabel, formatter: yearTick, hideOverlap: true },
            },
            yAxis: {
              type: "value",
              min,
              max,
              interval: step,
              ...axisStyle(c),
              axisLabel: { ...axisStyle(c).axisLabel, formatter: (v: number) => kDollars(v) },
            },
            series: [
              {
                id: "spy",
                name: "SPY",
                type: "line",
                symbol: "none",
                color: c.muted,
                lineStyle: { width: 1.5, type: "dashed", color: c.muted },
                endLabel: label("SPY", c.text, offSpy),
                data: spy,
                markLine: {
                  silent: true,
                  symbol: "none",
                  animation: false,
                  label: { show: false },
                  lineStyle: { color: c.border, type: "solid", width: 1 },
                  data: [{ yAxis: START_CASH }],
                },
              },
              {
                id: "copy",
                name: "Copycat",
                type: "line",
                symbol: "none",
                color: c.accent,
                lineStyle: { width: 2, color: c.accent },
                emphasis: { disabled: true },
                endLabel: label("Copycat", c.accent, offCopy),
                data: copy,
              },
            ],
          };
        }}
      />
    </div>
  );
}
