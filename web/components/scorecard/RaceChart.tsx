"use client";
// The race: three lines (fund A, fund B, SPY) grow together, driven by requestAnimationFrame straight into
// ECharts (no React re-render per frame). Reduced motion jumps to the finish.
import { useEffect, useRef } from "react";
import type { EChartsType } from "echarts/core";
import { date } from "@/lib/format";
import { useReducedMotion } from "@/lib/state";
import EChart, { axisStyle, tipRow, tipTitle } from "../charts/EChart";
import { Label } from "../ui";
import { START_CASH, dollars, kDollars, niceRange, revealUntil, spreadLabels, yearTick, type Matchup } from "./util";

const GRID = { left: 52, right: 92, top: 16, bottom: 28 };
const DURATION = 6000;
const GAP = 32;
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const clip = (s: string) => (s.length > 13 ? s.slice(0, 12).trimEnd() + "…" : s);

export default function RaceChart({ mu, names, run, onDone }: { mu: Matchup; names: [string, string]; run: number; onDone: () => void }) {
  const reduced = useReducedMotion();
  const inst = useRef<EChartsType | null>(null);
  const dateEl = useRef<HTMLDivElement>(null);
  const cursor = useRef<number>(Date.parse(mu.start));
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  });

  const t0 = Date.parse(mu.start + "T00:00:00Z");
  const t1 = Date.parse(mu.end + "T00:00:00Z");
  const all = [...mu.a, ...mu.b, ...mu.spy].map((p) => p[1] * START_CASH);
  const { min, max, step } = niceRange(Math.min(...all), Math.max(...all));
  const scale = (rows: [number, number][]) => rows.map((p) => [p[0], p[1] * START_CASH] as [number, number]);

  /** series data + label offsets at the current cursor */
  const frame = () => {
    // On the starting line (or right after the matchup changed, before the effect below resets the cursor) show the start only.
    const t = run === 0 ? t0 : Math.min(Math.max(cursor.current, t0), t1);
    const a = scale(revealUntil(mu.a, t));
    const b = scale(revealUntil(mu.b, t));
    const s = scale(revealUntil(mu.spy, t));
    const h = (inst.current?.getHeight() ?? 320) - GRID.top - GRID.bottom;
    const [oa, ob, os] = spreadLabels([a[a.length - 1][1], b[b.length - 1][1], s[s.length - 1][1]], min, max, h, GAP);
    return [
      { id: "spy", data: s, endLabel: { offset: [0, os] } },
      { id: "b", data: b, endLabel: { offset: [0, ob] } },
      { id: "a", data: a, endLabel: { offset: [0, oa] } },
    ];
  };

  useEffect(() => {
    const paint = () => {
      inst.current?.setOption({ series: frame() }, { lazyUpdate: true });
      if (dateEl.current) dateEl.current.textContent = date(new Date(cursor.current).toISOString());
    };
    if (run === 0) {
      cursor.current = t0;
      paint();
      return;
    }
    if (reduced) {
      cursor.current = t1;
      paint();
      doneRef.current();
      return;
    }
    let raf = 0;
    const began = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - began) / DURATION);
      cursor.current = t0 + ease(p) * (t1 - t0);
      paint();
      if (p < 1) raf = requestAnimationFrame(tick);
      else doneRef.current();
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, mu, reduced]);

  const key = `${mu.start}:${mu.end}:${mu.final.a}:${mu.final.b}`;

  return (
    <div>
      <div className="mb-3 flex items-end justify-between gap-4">
        <div>
          <Label>Race date</Label>
          <div ref={dateEl} aria-hidden className="num mt-1.5 h-[20px] text-[20px] font-medium leading-none tracking-[-0.02em] text-text sm:h-[24px] sm:text-[24px]" />
        </div>
        <div className="text-right text-[12px] text-muted">
          Finish line <span className="num text-text">{date(mu.end)}</span>
        </div>
      </div>
      <div className="relative">
        <EChart
          ariaLabel={`Race of $10,000 copying ${names[0]} and ${names[1]} versus SPY, ${date(mu.start)} to ${date(mu.end)}. Final: ${dollars(mu.final.a * START_CASH)}, ${dollars(mu.final.b * START_CASH)} and ${dollars(mu.final.spy * START_CASH)} for SPY.`}
          className="h-[300px] w-full sm:h-[380px]"
          deps={[key, names[0], names[1]]}
          onReady={(c) => (inst.current = c)}
          option={(c) => {
            const lbl = (title: string, color: string) => ({
              show: true,
              distance: 8,
              formatter: (p: { value: [number, number] }) => `{n|${clip(title)}}\n{v|${kDollars(p.value[1])}}`,
              rich: {
                n: { color: c.muted, fontSize: 11, lineHeight: 14 },
                v: { color, fontSize: 12, lineHeight: 15, fontWeight: 600, fontFamily: "var(--font-geist-mono), ui-monospace" },
              },
            });
            const [s, b, a] = frame();
            return {
              animation: false, // the race itself is the motion
              grid: GRID,
              tooltip: {
                trigger: "axis",
                axisPointer: { type: "line", lineStyle: { color: c.text, opacity: 0.3, width: 1 } },
                formatter: (ps: { seriesId: string; value: [number, number] }[]) => {
                  if (!ps.length) return "";
                  const v = (id: string) => ps.find((p) => p.seriesId === id)?.value[1];
                  const rows: [string, string, number | undefined][] = [
                    [c.series[0], names[0], v("a")],
                    [c.series[1], names[1], v("b")],
                    [c.muted, "SPY", v("spy")],
                  ];
                  return tipTitle(date(new Date(ps[0].value[0]).toISOString())) +
                    rows.filter((r) => r[2] != null).map((r) => tipRow(r[0], r[1], dollars(r[2]!))).join("");
                },
              },
              xAxis: {
                type: "time",
                min: t0,
                max: t1,
                ...axisStyle(c),
                splitLine: { show: false },
                axisLabel: { ...axisStyle(c).axisLabel, formatter: yearTick, hideOverlap: true },
              },
              yAxis: { type: "value", min, max, interval: step, ...axisStyle(c), axisLabel: { ...axisStyle(c).axisLabel, formatter: (x: number) => kDollars(x) } },
              series: [
                {
                  ...s, name: "SPY", type: "line", symbol: "none", color: c.muted,
                  lineStyle: { width: 1.5, type: "dashed", color: c.muted },
                  endLabel: { ...lbl("SPY", c.text), ...s.endLabel },
                  markLine: { silent: true, symbol: "none", label: { show: false }, lineStyle: { color: c.border, type: "solid", width: 1 }, data: [{ yAxis: START_CASH }] },
                },
                {
                  ...b, name: names[1], type: "line", symbol: "none", color: c.series[1], emphasis: { disabled: true },
                  lineStyle: { width: 2, color: c.series[1] }, endLabel: { ...lbl(names[1], c.series[1]), ...b.endLabel },
                },
                {
                  ...a, name: names[0], type: "line", symbol: "none", color: c.series[0], emphasis: { disabled: true },
                  lineStyle: { width: 2, color: c.series[0] }, endLabel: { ...lbl(names[0], c.series[0]), ...a.endLabel },
                },
              ],
            };
          }}
        />
        {run === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-6 text-center">
            <p className="max-w-[300px] rounded-[10px] bg-surface/90 px-4 py-3 text-[13px] leading-relaxed text-muted">
              Both copies start with <span className="num text-text">$10,000</span> on {date(mu.start)}. Press Start race.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
