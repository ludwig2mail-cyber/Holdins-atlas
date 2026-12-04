"use client";
// Holdings treemap: tile area = portfolio weight, colour = this quarter's action.
// Colour is never the only signal: tiles carry ✦ / ▲ / ▼ glyphs and the legend spells them out.
import { useRouter } from "next/navigation";
import EChart, { tipRow, tipTitle, type ChartColors } from "./EChart";
import { money, pct } from "@/lib/format";
import { useReducedMotion } from "@/lib/state";
import type { ChangeType, Tile } from "@/lib/types";
import { shortName } from "../fund/util";

const GLYPH: Partial<Record<ChangeType, string>> = { NEW: "✦ ", ADD: "▲ ", TRIM: "▼ " };

// Label sizes by share of the map: the biggest tiles get a bigger ticker so the map reads at a glance.
// [rich style suffix, ticker px, ticker line height, weight px, weight line height]
const SIZES = [["l", 18, 24, 13, 18], ["m", 15, 20, 12, 16], ["s", 13, 18, 11, 16]] as const;
const MONO_EM = 0.6; // Geist Mono advance width
const PAD_X = 10, PAD_Y = 8;

function sizeFor(share: number) {
  return share >= 0.12 ? SIZES[0] : share >= 0.05 ? SIZES[1] : SIZES[2];
}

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
          {/* the unchanged fill is a surface tone, so its swatch gets a hairline or it vanishes on the page */}
          <span className={`inline-block h-2.5 w-2.5 rounded-[3px] ${g ? "" : "ring-1 ring-inset ring-border-strong"}`} style={{ background: c }} aria-hidden />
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
  const reduced = useReducedMotion();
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
        const total = tiles.reduce((a, t) => a + t.w, 0) || 1;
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
            // the series setting outranks the base option's, so reduced motion has to be honoured here too
            animationDurationUpdate: reduced ? 0 : 500,
            animationEasingUpdate: "cubicInOut",
            animationDelay: (i: number) => Math.round(260 * Math.sqrt(i / Math.max(1, n))),
            itemStyle: { borderColor: c.surface, borderWidth: 2, gapWidth: 2, borderRadius: 6 },
            label: {
              show: true,
              position: "insideTopLeft",
              padding: [PAD_Y, PAD_X],
              overflow: "truncate",
              ellipsis: "…",
              formatter: (p: { data: { name: string; value: number; change?: ChangeType | null; size: string } }) =>
                `{t${p.data.size}|${anonymous ? "" : GLYPH[p.data.change ?? "HOLD"] ?? ""}${p.data.name}}\n{w${p.data.size}|${pct(p.data.value)}}`,
              rich: Object.fromEntries(SIZES.flatMap(([k, tf, tl, wf, wl]) => [
                [`t${k}`, { fontSize: tf, fontWeight: 600, color: c.text, fontFamily: "var(--font-geist-mono)", lineHeight: tl }],
                [`w${k}`, { fontSize: wf, color: c.text, opacity: 0.75, fontFamily: "var(--font-geist-mono)", lineHeight: wl }],
              ])),
            },
            // Hide a label rather than show a stub ("▲ U", "0."): a ticker must fit whole, a long issuer name needs its
            // first few characters, and the weight must fit too. (Rich text ignores fontSize, so a hidden label is
            // parked off-canvas.)
            labelLayout: (p: { rect: { width: number; height: number }; text: string }) => {
              const m = /^\{t(\w)\|([\s\S]*)\}\n\{w\w\|([\s\S]*)\}$/.exec(p.text ?? "");
              if (!m) return {};
              const [, tf, tl, wf, wl] = SIZES.find((x) => x[0] === m[1]) ?? SIZES[2];
              const title = m[2], weight = m[3];
              const room = p.rect.width - 2 * PAD_X;
              // change glyphs (✦ ▲ ▼) come from a fallback font and run wider than a mono cell, hence the extra 0.6 cell
              const glyph = /^[✦▲▼]/.test(title) ? 0.6 : 0;
              const need = Math.max((Math.min(title.length, title.length <= 9 ? 9 : 7) + glyph) * tf * MONO_EM, weight.length * wf * MONO_EM) + 4;
              return room < need || p.rect.height < tl + wl + 2 * PAD_Y ? { x: -9999, y: -9999 } : {};
            },
            upperLabel: { show: false },
            data: tiles.map((t, i) => {
              const ch = anonymous ? null : (t.c ?? null);
              // the game hides changes, so shade by rank instead (one hue; steps keep on-accent text legible)
              const fill = anonymous ? c.ramp[(c.onAccent === "#ffffff" ? 2 : 4) + Math.min(3, Math.floor((i * 4) / tiles.length))] : tileColor(c, ch);
              const isNeutral = !anonymous && (!ch || ch === "HOLD");
              return {
                id: t.k ?? t.t ?? t.n,
                name: t.t ?? shortName(t.n),
                full: t.n,
                value: t.w,
                usd: "v" in t ? t.v : undefined,
                change: ch,
                size: sizeFor(t.w / total)[0],
                slug: "s" in t ? t.s : undefined,
                itemStyle: { color: fill },
                label: isNeutral ? undefined : { rich: Object.fromEntries(SIZES.flatMap(([k]) => [[`t${k}`, { color: c.onAccent }], [`w${k}`, { color: c.onAccent, opacity: 0.8 }]])) },
              };
            }),
          }],
        };
      }}
    />
  );
}
