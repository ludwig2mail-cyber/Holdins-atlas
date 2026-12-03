"use client";
// Fund <-> stock network for the broadest consensus stocks. Funds are neutral, stocks are the accent;
// hovering a node dims everything that is not directly connected to it.
import { useRouter } from "next/navigation";
import EChart, { tipRow, tipTitle } from "../charts/EChart";
import { money, pct } from "@/lib/format";
import { useReducedMotion } from "@/lib/state";
import type { Derived, FundInfo } from "./compute";
import { escapeHtml, label } from "./compute";

interface Node { id: string; kind: "stock" | "fund"; name: string; ref: string | null; degree: number; row?: Derived }

export default function NetworkGraph({ rows, funds }: { rows: Derived[]; funds: Map<string, FundInfo> }) {
  const router = useRouter();
  const reduced = useReducedMotion();

  const nodes = new Map<string, Node>();
  const links: { source: string; target: string; c: "NEW" | "ADD"; vd: number; wa: number }[] = [];
  for (const r of rows) {
    nodes.set(`s:${r.k}`, { id: `s:${r.k}`, kind: "stock", name: label(r), ref: r.s, degree: r.buyers, row: r });
    for (const b of r.by) {
      const id = `f:${b.f}`;
      const n = nodes.get(id);
      if (n) n.degree += 1;
      else nodes.set(id, { id, kind: "fund", name: funds.get(b.f)?.name ?? b.f, ref: b.f, degree: 1 });
      links.push({ source: id, target: `s:${r.k}`, c: b.c, vd: b.vd, wa: b.wa });
    }
  }
  const list = [...nodes.values()];
  const maxBuyers = Math.max(1, ...rows.map((r) => r.buyers));
  const fundCount = list.filter((n) => n.kind === "fund").length;

  return (
    <EChart
      className="h-[440px] w-full sm:h-[520px]"
      ariaLabel={`Network of the ${rows.length} broadest consensus stocks and the ${fundCount} funds that bought them.`}
      deps={[rows, reduced]}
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
        tooltip: {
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
                tipRow(l.c === "NEW" ? c.accent : c.buy, l.c === "NEW" ? "✦ New position" : "▲ Added shares", money(l.vd)) +
                tipRow(null, "Weight after", pct(l.wa))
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
            layout: "force",
            roam: false,
            draggable: true,
            cursor: "pointer",
            force: { repulsion: 150, gravity: 0.09, edgeLength: [50, 120], friction: 0.25, layoutAnimation: !reduced },
            emphasis: { focus: "adjacency", label: { show: true }, lineStyle: { color: c.accent, opacity: 0.9, width: 1.5 } },
            blur: { itemStyle: { opacity: 0.15 }, lineStyle: { opacity: 0.05 }, label: { opacity: 0.2 } },
            lineStyle: { color: c.border, opacity: 0.8, width: 1, curveness: 0 },
            data: list.map((n) =>
              n.kind === "stock"
                ? {
                    id: n.id,
                    name: n.name,
                    symbolSize: 12 + 22 * (n.degree / maxBuyers),
                    itemStyle: { color: c.accent, borderColor: c.surface, borderWidth: 1.5 },
                    label: { show: true, color: c.text, fontSize: 11, fontWeight: 600, fontFamily: "var(--font-geist-mono), ui-monospace" },
                  }
                : {
                    id: n.id,
                    name: n.name,
                    symbolSize: 6 + Math.min(10, n.degree * 1.2),
                    itemStyle: { color: c.surface3, borderColor: c.muted, borderWidth: 1 },
                    label: { show: false, color: c.muted, fontSize: 11, position: "right" },
                  },
            ),
            links: links.map((l) => ({ source: l.source, target: l.target })),
          },
        ],
      })}
    />
  );
}
