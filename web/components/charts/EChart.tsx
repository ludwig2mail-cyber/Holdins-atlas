"use client";
// The one chart primitive. Every chart on the site goes through here so they share
// one font, one tooltip style, one colour language and one animation timing.
import * as echarts from "echarts/core";
import { BarChart, GraphChart, LineChart, ScatterChart, TreemapChart } from "echarts/charts";
import { GridComponent, MarkLineComponent, MarkPointComponent, TooltipComponent } from "echarts/components";
import { LabelLayout, LegacyGridContainLabel } from "echarts/features";
import { CanvasRenderer } from "echarts/renderers";
import type { EChartsCoreOption, EChartsType } from "echarts/core";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useReducedMotion, useTheme } from "@/lib/state";

// LabelLayout powers `labelLayout` (treemap label fitting, bubble-label hideOverlap); without it ECharts 6 ignores the
// option silently. LegacyGridContainLabel keeps `grid.containLabel` working as the charts expect.
echarts.use([BarChart, GraphChart, LineChart, ScatterChart, TreemapChart, GridComponent, TooltipComponent,
  MarkLineComponent, MarkPointComponent, LabelLayout, LegacyGridContainLabel, CanvasRenderer]);

export interface ChartColors {
  text: string; muted: string; faint: string; border: string; surface: string; surface2: string; surface3: string;
  bg: string; accent: string; buy: string; sell: string; hold: string;
  /** text on an accent/buy/sell fill: near-black in dark (white fails AA on the bright fills), white in light */
  onAccent: string;
  /** validated categorical slots for 2–3 entity comparisons (accent, orange, aqua) */
  series: string[];
  /** single-hue sequential ramp (accent family), darkest = largest */
  ramp: string[];
}

export function readColors(theme: string): ChartColors {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  const dark = theme !== "light";
  return {
    text: v("--text"), muted: v("--muted"), faint: v("--faint"), border: v("--border-strong"), bg: v("--bg"),
    surface: v("--surface"), surface2: v("--surface-2"), surface3: v("--surface-3"),
    accent: v("--accent"), buy: v("--buy"), sell: v("--sell"), hold: v("--hold"), onAccent: v("--on-accent") || (dark ? "#0b0d10" : "#ffffff"),
    series: dark ? ["#4d8dff", "#e76624", "#00a888"] : ["#2563eb", "#e2621b", "#00957a"],
    ramp: dark
      ? ["#0f4a96", "#1757ac", "#1b64be", "#2370cd", "#257de0", "#338ced", "#519ced", "#6aabf1", "#84b9f3", "#9dc8f7"]
      : ["#0e3d7e", "#0f4a96", "#1757ac", "#1b64be", "#2370cd", "#257de0", "#338ced", "#519ced", "#6aabf1", "#84b9f3"],
  };
}

export const MOTION = {
  enter: 700, // charts draw in once
  update: 500, // quarter changes morph
  easing: "cubicOut" as const,
  updateEasing: "cubicInOut" as const,
};

/** Base option shared by all charts; per-chart options are merged on top. */
export function baseOption(c: ChartColors, reduced: boolean): EChartsCoreOption {
  return {
    animation: !reduced,
    animationDuration: MOTION.enter,
    animationEasing: MOTION.easing,
    animationDurationUpdate: reduced ? 0 : MOTION.update,
    animationEasingUpdate: MOTION.updateEasing,
    textStyle: { fontFamily: "var(--font-geist-sans), ui-sans-serif, system-ui", color: c.muted, fontSize: 12 },
    tooltip: {
      confine: true,
      transitionDuration: 0, // follows the cursor exactly
      backgroundColor: c.surface2,
      borderColor: c.border,
      borderWidth: 1,
      padding: [8, 10],
      textStyle: { color: c.text, fontSize: 12 },
      extraCssText: "border-radius:10px;box-shadow:0 8px 24px -12px rgba(0,0,0,.5);",
    },
  };
}

export const axisStyle = (c: ChartColors) => ({
  axisLine: { show: false },
  axisTick: { show: false },
  axisLabel: { color: c.muted, fontSize: 11, fontFamily: "var(--font-geist-mono), ui-monospace" },
  splitLine: { lineStyle: { color: c.border, opacity: 0.5 } },
});

export function tipRow(color: string | null, label: string, value: string, bold = false): string {
  const dot = color ? `<span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${color};margin-right:6px"></span>` : "";
  return `<div style="display:flex;justify-content:space-between;gap:16px;align-items:center;line-height:20px"><span>${dot}${label}</span><span style="font-family:var(--font-geist-mono);font-variant-numeric:tabular-nums;${bold ? "font-weight:600" : ""}">${value}</span></div>`;
}

export function tipTitle(s: string): string {
  return `<div style="font-weight:600;margin-bottom:4px">${s}</div>`;
}

/**
 * Canvas text cannot read CSS custom properties: a font like "600 13px var(--font-geist-mono)" is rejected and the
 * canvas silently keeps its default font and size. Swap every `var(--x)` inside a fontFamily for its computed value.
 */
function resolveFonts<T>(node: T, vars: Map<string, string>): T {
  if (Array.isArray(node)) {
    if (typeof node[0] === "number") return node; // numeric data
    return node.map((x) => resolveFonts(x, vars)) as T;
  }
  if (!node || typeof node !== "object" || Object.getPrototypeOf(node) !== Object.prototype) return node;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node)) {
    if (k === "fontFamily" && typeof v === "string" && v.includes("var(")) {
      out[k] = v.replace(/var\((--[\w-]+)\)/g, (m, name: string) => {
        if (!vars.has(name)) vars.set(name, getComputedStyle(document.documentElement).getPropertyValue(name).trim());
        return vars.get(name) || "";
      }).replace(/^[\s,]+/, "");
    } else {
      out[k] = resolveFonts(v, vars);
    }
  }
  return out as T;
}

interface Props {
  option: (c: ChartColors) => EChartsCoreOption;
  /** re-run option() when these change; the chart morphs instead of re-mounting */
  deps: unknown[];
  className?: string;
  style?: React.CSSProperties;
  ariaLabel: string;
  onEvents?: Record<string, (p: unknown) => void>;
  onReady?: (chart: EChartsType) => void;
  notMerge?: boolean;
}

export default function EChart({ option, deps, className, style, ariaLabel, onEvents, onReady, notMerge }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<EChartsType | null>(null);
  const theme = useTheme();
  const reduced = useReducedMotion();
  const optRef = useRef(option);
  const evRef = useRef(onEvents);
  useLayoutEffect(() => {
    optRef.current = option;
    evRef.current = onEvents;
  });

  // A chart starts (init + first draw, the costly part) only once it nears the viewport, so a page with many charts
  // doesn't render them all in one long task after its data arrives.
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!el.current || near) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setNear(true), { rootMargin: "400px 0px" });
    io.observe(el.current);
    return () => io.disconnect();
  }, [near]);

  useEffect(() => {
    if (!el.current || !near) return;
    const node = el.current;
    const inst = echarts.init(node, undefined, { renderer: "canvas" });
    chart.current = inst;
    // A ResizeObserver reports once as soon as it observes; resize() re-renders with no animation, which would cut
    // the draw-in short. So resize only when the size really changed.
    let size = `${node.clientWidth}x${node.clientHeight}`;
    const ro = new ResizeObserver(() => {
      const next = `${node.clientWidth}x${node.clientHeight}`;
      if (next === size) return;
      size = next;
      inst.resize();
    });
    ro.observe(node);
    onReady?.(inst);
    return () => {
      ro.disconnect();
      inst.dispose();
      chart.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [near]);

  useEffect(() => {
    const inst = chart.current;
    if (!inst) return;
    const c = readColors(theme);
    const base = baseOption(c, reduced), own = optRef.current(c);
    // one level deeper for the tooltip, so a chart that sets its own formatter keeps the shared look
    const tooltip = own.tooltip && !Array.isArray(own.tooltip) ? { ...(base.tooltip as object), ...(own.tooltip as object) } : base.tooltip;
    inst.setOption(resolveFonts({ ...base, ...own, tooltip }, new Map()), { notMerge: !!notMerge, lazyUpdate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [near, theme, reduced, notMerge, ...deps]);

  useEffect(() => {
    const inst = chart.current;
    if (!inst || !onEvents) return;
    const names = Object.keys(onEvents);
    names.forEach((n) => inst.on(n, (p: unknown) => evRef.current?.[n]?.(p)));
    // the init effect's cleanup may already have disposed the instance (it runs first)
    return () => {
      if (!inst.isDisposed()) names.forEach((n) => inst.off(n));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [near, onEvents ? Object.keys(onEvents).join() : ""]);

  return <div ref={el} role="img" aria-label={ariaLabel} className={className} style={style} />;
}
