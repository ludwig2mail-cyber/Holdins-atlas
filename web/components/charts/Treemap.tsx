"use client";
// Holdings treemap: tile area = portfolio weight, colour = this quarter's action.
// Colour is never the only signal: tiles carry ✦ / ▲ / ▼ glyphs and the legend spells them out.
import { useRouter } from "next/navigation";
import EChart, { tipRow, tipTitle, type ChartColors } from "./EChart";
import { money, pct } from "@/lib/format";
import type { ChangeType, Tile } from "@/lib/types";

const GLYPH: Partial<Record<ChangeType, string>> = { NEW: "✦ ", ADD: "▲ ", TRIM: "▼ " };

function tileColor(c: ChartColors, t: ChangeType | null) {
  if (t === "NEW") return c.accent;
  if (t === "ADD") return c.buy;
  if (t === "TRIM") return c.sell;
  return c.surface3;
}

export function TreemapLegend({ className }: { className?: string }) {
  const items: [string, string, string][] = [
    ["var(--accent)", "✦", "New"],
    ["var(--buy)", "▲", "Added"],
    ["var(--sell)", "▼", "Trimmed"],
    ["var(--surface-3)", "", "Unchanged"],
  ];
  return (
    <ul className={`flex flex-wrap gap-x-4 gap-y-2 text-[12px] text-muted ${className ?? ""}`} aria-label="Tile colours">
      {items.map(([c, g, l]) => (
        <li key={l} className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: c }} aria-hidden />
          {g && <span aria-hidden className="text-[9px]">{g}</span>}
          {l}
        </li>
      ))}
    </ul>
  );
}

export default function Treemap({ tiles, height = 380, ariaLabel, linkStocks = true, anonymous = false }: {
  tiles: Tile[] | { k?: string; t: string | null; s?: string | null; n: string; w: number; v?: number; c?: ChangeType | null }[];
  height?: number;
  ariaLabel: string;
  linkStocks?: boolean;
  /** game mode: no change colours */
  anonymous?: boolean;
}) {
  const router = useRouter();
  const key = tiles.map((t) => `${t.t ?? t.n}:${t.w}`).join("|");
  return (
    <EChart
      ariaLabel={ariaLabel}
      style={{ height }}
      className="w-full"
      deps={[key, anonymous]}
      onEvents={linkStocks ? {
        click: (p) => {
          const d = (p as { data?: { slug?: string } }).data;
          if (d?.slug) router.push(`/stock/${d.slug}/`);
        },
      } : undefined}
      option={(c) => {
        const n = tiles.length;
        return {
          tooltip: {
            formatter: (p: { data: { name: string; full: string; value: number; usd?: number; change?: ChangeType | null } }) => {
              const d = p.data;
              return tipTitle(`${d.name}${d.full && d.full !== d.name ? ` · <span style="opacity:.7;font-weight:400">${d.full}</span>` : ""}`) +
                tipRow(null, "Weight", pct(d.value)) +
                (d.usd ? tipRow(null, "Value", money(d.usd)) : "") +
                (d.change && !anonymous ? tipRow(null, "This quarter", d.change[0] + d.change.slice(1).toLowerCase()) : "");
            },
          },
          series: [{
            type: "treemap",
            roam: false,
            nodeClick: false,
            breadcrumb: { show: false },
            width: "100%",
            height: "100%",
            top: 0, left: 0, right: 0, bottom: 0,
            squareRatio: 1.2,
            animationDurationUpdate: 500,
            animationEasingUpdate: "cubicInOut",
            animationDelay: (i: number) => Math.round(260 * Math.sqrt(i / Math.max(1, n))),
            itemStyle: { borderColor: c.surface, borderWidth: 2, gapWidth: 2, borderRadius: 6 },
            label: {
              show: true,
              position: "insideTopLeft",
              padding: [8, 10],
              overflow: "truncate",
              formatter: (p: { data: { name: string; value: number; change?: ChangeType | null } }) =>
                `{t|${anonymous ? "" : GLYPH[p.data.change ?? "HOLD"] ?? ""}${p.data.name}}\n{w|${pct(p.data.value)}}`,
              rich: {
                t: { fontSize: 13, fontWeight: 600, color: c.text, fontFamily: "var(--font-geist-mono)", lineHeight: 18 },
                w: { fontSize: 11, color: c.text, opacity: 0.75, fontFamily: "var(--font-geist-mono)", lineHeight: 16 },
              },
            },
            labelLayout: (p: { rect: { width: number; height: number } }) =>
              p.rect.width < 44 || p.rect.height < 36 ? { fontSize: 0 } : {},
            upperLabel: { show: false },
            data: tiles.map((t) => {
              const ch = anonymous ? null : (t.c ?? null);
              const fill = anonymous ? c.ramp[4] : tileColor(c, ch);
              const isNeutral = !anonymous && (!ch || ch === "HOLD");
              return {
                id: t.k ?? t.t ?? t.n,
                name: t.t ?? t.n.slice(0, 18),
                full: t.n,
                value: t.w,
                usd: "v" in t ? t.v : undefined,
                change: ch,
                slug: "s" in t ? t.s : undefined,
                itemStyle: { color: fill, opacity: isNeutral ? 1 : 0.92 },
                label: isNeutral ? undefined : { rich: { t: { color: "#fff" }, w: { color: "#fff" } } },
              };
            }),
          }],
        };
      }}
    />
  );
}
