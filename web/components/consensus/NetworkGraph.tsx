"use client";
// Fund <-> stock network for the broadest consensus stocks, drawn as a radial bipartite graph:
// stocks sit on the outer ring in rank order (broadest at 12 o'clock, clockwise) with their tickers outside the ring,
// funds sit on an inner ring next to the stocks they bought. The layout is computed, not simulated, so nothing drifts
// off the card, labels never land on each other, and the picture is the same every time.
// Hovering a node dims everything that is not directly connected to it.
import { useRouter } from "next/navigation";
import EChart, { baseOption, tipRow, tipTitle } from "../charts/EChart";
import { useReducedMotion } from "@/lib/state";
import type { Derived, FundInfo } from "./compute";
import { escapeHtml, heldPct, label } from "./compute";
import { money, signedMoney } from "@/lib/format";

interface Node { id: string; kind: "stock" | "fund"; name: string; ref: string | null; degree: number; row?: Derived; x: number; y: number; angle: number }

// Ring geometry in layout units (ECharts fits the bounding box into the card, keeping its aspect ratio).
// Desktop is an ellipse so the graph uses the wide card; phones are a circle.
const SHAPE = {
  wide: { rx: 1.75, ry: 1, inner: 0.5, pad: { left: 72, right: 72, top: 36, bottom: 36 } },
  phone: { rx: 1, ry: 1, inner: 0.58, pad: { left: 44, right: 44, top: 28, bottom: 28 } },
};

const TAU = Math.PI * 2;

export default function NetworkGraph({ rows, funds, compact = false }: { rows: Derived[]; funds: Map<string, FundInfo>; compact?: boolean }) {
  const router = useRouter();
  const reduced = useReducedMotion();
  const shape = compact ? SHAPE.phone : SHAPE.wide;

  const nodes = new Map<string, Node>();
  const links: { source: string; target: string; c: "NEW" | "ADD"; vd: number; wa: number }[] = [];
  // stocks: evenly spaced on the outer ring, rank order clockwise from the top
  rows.forEach((r, i) => {
    const angle = (TAU * i) / rows.length;
    nodes.set(`s:${r.k}`, {
      id: `s:${r.k}`, kind: "stock", name: label(r), ref: r.s, degree: r.buyers, row: r,
      angle, x: shape.rx * Math.sin(angle), y: -shape.ry * Math.cos(angle),
    });
  });
  // funds: each starts at the circular mean of the stocks it bought, then the ring is spaced evenly in that order
  const pull = new Map<string, { sx: number; sy: number }>();
  for (const r of rows) {
    const a = nodes.get(`s:${r.k}`)!.angle;
    for (const b of r.by) {
      const id = `f:${b.f}`;
      const n = nodes.get(id);
      if (n) n.degree += 1;
      else nodes.set(id, { id, kind: "fund", name: funds.get(b.f)?.name ?? b.f, ref: b.f, degree: 1, x: 0, y: 0, angle: 0 });
      const p = pull.get(id) ?? { sx: 0, sy: 0 };
      p.sx += Math.sin(a);
      p.sy += Math.cos(a);
      pull.set(id, p);
      links.push({ source: id, target: `s:${r.k}`, c: b.c, vd: b.vd, wa: b.wa });
    }
  }
  const fundNodes = [...nodes.values()].filter((n) => n.kind === "fund");
  for (const n of fundNodes) {
    const p = pull.get(n.id)!;
    n.angle = (Math.atan2(p.sx, p.sy) + TAU) % TAU;
  }
  fundNodes.sort((a, b) => a.angle - b.angle || a.name.localeCompare(b.name));
  // rotate the evenly spaced ring so each fund lands as close as possible to its natural angle
  const step = TAU / Math.max(1, fundNodes.length);
  let px = 0, py = 0;
  fundNodes.forEach((n, i) => {
    px += Math.sin(n.angle - i * step);
    py += Math.cos(n.angle - i * step);
  });
  const phase = Math.atan2(px, py);
  fundNodes.forEach((n, i) => {
    const a = phase + i * step;
    n.x = shape.rx * shape.inner * Math.sin(a);
    n.y = -shape.ry * shape.inner * Math.cos(a);
  });

  const list = [...nodes.values()];
  const maxBuyers = Math.max(1, ...rows.map((r) => r.buyers));
  const fundCount = fundNodes.length;

  /** Ticker outside the ring: beside the node on the sides, above / below it near the top and bottom. */
  const labelPos = (a: number) => {
    const s = Math.sin(a);
    if (Math.abs(s) > 0.3) return s > 0 ? "right" : "left";
    return Math.cos(a) > 0 ? "top" : "bottom";
  };

  return (
    <EChart
      className="h-[330px] w-full sm:h-[520px]"
      ariaLabel={`Network of the ${rows.length} broadest consensus stocks and the ${fundCount} funds that bought them.`}
      deps={[rows, reduced, compact]}
      notMerge
      onEvents={{
        click: (p) => {
          const x = p as { dataType?: string; data?: { id?: string } };
          if (x.dataType !== "node" || !x.data?.id) return;
          const n = nodes.get(x.data.id);
          if (!n?.ref) return;
          router.push(n.kind === "stock" ? `/stock/${n.ref}/` : `/fund/${n.ref}/`);
        },
      }}
      option={(c) => ({
        // EChart merges the base option shallowly, so a chart's own tooltip must carry the shared tooltip style
        // itself (otherwise ECharts falls back to its white default in the dark theme)
        tooltip: {
          ...(baseOption(c, false).tooltip as object),
          trigger: "item",
          formatter: (p: unknown) => {
            const x = p as { dataType?: string; data?: { id?: string; source?: string; target?: string } };
            if (x.dataType === "edge") {
              const l = links.find((e) => e.source === x.data?.source && e.target === x.data?.target);
              const f = nodes.get(x.data?.source ?? "");
              const s = nodes.get(x.data?.target ?? "");
              if (!l || !f || !s) return "";
              return (
                tipTitle(`${escapeHtml(f.name)} → ${escapeHtml(s.name)}`) +
                tipRow(l.c === "NEW" ? c.accent : c.buy, l.c === "NEW" ? "✦ New position" : "▲ Added shares", signedMoney(l.vd)) +
                tipRow(null, "Weight after", heldPct(l.wa))
              );
            }
            const n = nodes.get(x.data?.id ?? "");
            if (!n) return "";
            if (n.kind === "stock" && n.row) {
              return tipTitle(escapeHtml(n.row.t ? `${n.row.t} · ${n.row.n}` : n.row.n)) +
                tipRow(c.accent, "Funds buying", String(n.row.buyers), true) + tipRow(null, "$ added", money(n.row.added));
            }
            return tipTitle(escapeHtml(n.name)) + tipRow(c.muted, "Of these stocks, bought", String(n.degree));
          },
        },
        series: [
          {
            id: "network",
            type: "graph",
            layout: "none",
            ...shape.pad,
            // fit the rings uniformly: a stretched view would squash the round nodes into ovals
            preserveAspect: true,
            roam: false,
            draggable: false,
            cursor: "pointer",
            emphasis: { focus: "adjacency", label: { show: true }, lineStyle: { color: c.accent, opacity: 0.9, width: 1.5 } },
            blur: { itemStyle: { opacity: 0.15 }, lineStyle: { opacity: 0.04 }, label: { opacity: 0.2 } },
            // a slight curve: perfectly straight canvas lines that are almost axis-aligned rendered as long stray
            // strokes past their nodes; the curve also reads as a chord diagram rather than a tangle
            lineStyle: { color: c.border, opacity: compact ? 0.55 : 0.7, width: 1, curveness: 0.12 },
            data: list.map((n) =>
              n.kind === "stock"
                ? {
                    id: n.id,
                    name: n.name,
                    x: n.x,
                    y: n.y,
                    symbolSize: (compact ? 8 : 12) + (compact ? 10 : 16) * (n.degree / maxBuyers),
                    itemStyle: { color: c.accent, borderColor: c.surface, borderWidth: 1.5 },
                    label: {
                      show: true, position: labelPos(n.angle), distance: 5, color: c.text, fontSize: 11, fontWeight: 600,
                      fontFamily: "var(--font-geist-mono), ui-monospace", textBorderColor: c.surface, textBorderWidth: 3,
                    },
                  }
                : {
                    id: n.id,
                    name: n.name,
                    x: n.x,
                    y: n.y,
                    symbolSize: (compact ? 4 : 6) + Math.min(compact ? 4 : 8, n.degree * (compact ? 0.6 : 1)),
                    itemStyle: { color: c.surface3, borderColor: c.muted, borderWidth: 1 },
                    // adjacency focus puts every linked node in its emphasis state; fund names stay in the tooltip
                    // so hovering a stock does not stack a dozen names on top of each other
                    label: { show: false },
                    emphasis: { label: { show: false } },
                  },
            ),
            links: links.map((l) => ({ source: l.source, target: l.target })),
          },
        ],
      })}
    />
  );
}
