"use client";
// Section 1: how much the picked funds overlap. Two funds: an area-true Venn diagram.
// Three funds: a pairwise overlap matrix.
import { motion } from "motion/react";
import { count, money } from "@/lib/format";
import { useReducedMotion } from "@/lib/state";
import { shortName } from "../scorecard/util";
import { Card, Label, cx } from "../ui";
import { type Comparison, vennLayout } from "./compute";
import { SERIES_VARS, Swatch } from "./palette";

export interface Side {
  slug: string;
  name: string;
  initials: string;
  /** total stock positions reported */
  n: number;
  /** stock positions included in the export (largest first) */
  listed: number;
}

export function OverlapSummary({ sides, cmp }: { sides: Side[]; cmp: Comparison }) {
  return sides.length === 2 ? <TwoFunds sides={sides} cmp={cmp} /> : <ThreeFunds sides={sides} cmp={cmp} />;
}

function TwoFunds({ sides, cmp }: { sides: Side[]; cmp: Comparison }) {
  const reduced = useReducedMotion();
  const p = cmp.pairs[0];
  const [a, b] = sides;
  const L = vennLayout(a.n, b.n, p.shared);
  const tr = { duration: reduced ? 0 : 0.5, ease: [0.23, 1, 0.32, 1] as const };
  // position counts cover every reported position, even for funds whose export lists only the largest
  const onlyA = Math.max(0, a.n - p.shared), onlyB = Math.max(0, b.n - p.shared);
  // the lens spans from the rightmost left edge to the leftmost right edge
  const lensL = Math.max(L.cx[0] - L.r[0], L.cx[1] - L.r[1]);
  const lensR = Math.min(L.cx[0] + L.r[0], L.cx[1] + L.r[1]);
  const lensFits = p.shared > 0 && lensR - lensL > 36 && Math.min(...L.r) > 18;
  const lensX = (lensL + lensR) / 2;

  return (
    <Card className="grid gap-8 p-5 sm:p-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-12">
      <figure className="min-w-0">
        <svg
          viewBox={`0 0 ${L.w} ${L.h}`}
          className="block h-auto w-full"
          role="img"
          aria-label={`${a.name}: ${a.n} stock positions. ${b.name}: ${b.n} stock positions. ${p.shared} held by both.`}
        >
          {[0, 1].map((i) => (
            <motion.circle
              key={i}
              initial={false}
              animate={{ cx: L.cx[i], cy: L.cy, r: Math.max(3, L.r[i]) }}
              transition={tr}
              fill={SERIES_VARS[i]}
              fillOpacity={0.16}
              stroke={SERIES_VARS[i]}
              strokeWidth={1.5}
            />
          ))}
          {lensFits && (
            <motion.text
              initial={false}
              animate={{ x: lensX, y: L.cy }}
              transition={tr}
              textAnchor="middle"
              dominantBaseline="central"
              className="num fill-text text-[22px] font-medium"
            >
              {p.shared}
            </motion.text>
          )}
        </svg>
        <figcaption className="mt-6 grid grid-cols-3 gap-3 text-center">
          {/* "Only Tiger Global", not "Only Tiger Global Management". A third of a phone screen may need three lines
              ("Only / Pershing / Square"): never clip the name the key is for. */}
          <VennKey label={<>Only <span className="sr-only">in </span>{shortName(a.name, 40)}</>} title={a.name} value={onlyA} i={0} />
          <VennKey label="Held by both" value={p.shared} shared />
          <VennKey label={<>Only <span className="sr-only">in </span>{shortName(b.name, 40)}</>} title={b.name} value={onlyB} i={1} />
        </figcaption>
      </figure>

      <div className="flex min-w-0 flex-col justify-center gap-8 lg:border-l lg:border-border lg:pl-12">
        <div>
          <Label>Portfolio overlap</Label>
          <div className="fig mt-2 text-[44px] font-medium leading-none tracking-[-0.03em] text-text">{overlapPct(p.overlap, p.shared)}</div>
          <p className="mt-3 text-[13px] leading-relaxed text-muted">
            The part of the two portfolios that is identical: for each shared stock, the smaller of the two weights, added up.
          </p>
        </div>
        {p.shared === 0 ? (
          /* nothing shared: one sentence, not two "0%" figures each saying "no stock in common" */
          <p className="text-[13px] leading-relaxed text-muted">
            Neither fund holds any stock the other holds this quarter, so no part of either portfolio is in shared stocks.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-6">
            {[0, 1].map((i) => (
              <div key={i} className="min-w-0">
                <div className="flex items-center gap-2">
                  <Swatch i={i} />
                  <Label className="truncate">{sides[i].initials}</Label>
                </div>
                <div className="fig mt-2 text-[24px] font-medium leading-none text-text">{overlapPct(i === 0 ? p.wa : p.wb, p.shared)}</div>
                <div className="mt-2 text-[12px] text-muted">
                  <span className="num text-text">{money(i === 0 ? p.va : p.vb)}</span> of {sides[i].name}&apos;s portfolio is in the shared stocks
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}

function VennKey({ label, title, value, i, shared }: { label: React.ReactNode; title?: string; value: number; i?: number; shared?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="fig text-[24px] font-medium leading-none text-text">{count(value)}</div>
      <div className="mt-2 flex items-start justify-center gap-1.5 text-[12px] leading-snug text-muted">
        {i != null ? <Swatch i={i} className="mt-[3px]" /> : shared ? <SharedGlyph /> : null}
        <span className="line-clamp-3 min-w-0 sm:line-clamp-2" title={title}>{label}</span>
      </div>
    </div>
  );
}

/**
 * One fixed decimal; a real but tiny overlap reads "<0.1%", never "0%" next to "1 shared". With nothing shared the
 * overlap is exactly zero, so it reads "0%", not a rounded-looking "0.0%".
 */
function overlapPct(v: number, shared: number): string {
  if (shared === 0) return "0%";
  if (v < 0.0005) return "<0.1%";
  return `${(v * 100).toFixed(1)}%`;
}

function SharedGlyph() {
  return (
    <svg aria-hidden width="14" height="10" viewBox="0 0 14 10" className="mt-[3px] shrink-0">
      <circle cx="5" cy="5" r="4" fill="none" stroke={SERIES_VARS[0]} strokeWidth="1.3" />
      <circle cx="9" cy="5" r="4" fill="none" stroke={SERIES_VARS[1]} strokeWidth="1.3" />
    </svg>
  );
}

function ThreeFunds({ sides, cmp }: { sides: Side[]; cmp: Comparison }) {
  const pairOf = (a: number, b: number) => cmp.pairs.find((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a))!;
  const maxOverlap = Math.max(0.0001, ...cmp.pairs.map((p) => p.overlap));
  const best = [...cmp.pairs].sort((x, y) => y.overlap - x.overlap)[0];

  return (
    <Card className="grid gap-8 p-5 sm:p-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-12">
      <div className="min-w-0">
        <table className="w-full table-fixed border-separate border-spacing-1.5 text-center">
          <caption className="sr-only">Pairwise overlap between the three funds: positions held by both and portfolio overlap</caption>
          <thead>
            <tr>
              <td className="w-[56px]" />
              {sides.map((s, i) => (
                <th key={s.slug} scope="col" className="pb-1 text-[12px] font-medium text-muted">
                  <span className="inline-flex items-center gap-1.5"><Swatch i={i} /><span className="num">{s.initials}</span></span>
                  <span className="sr-only">{s.name}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sides.map((row, r) => (
              <tr key={row.slug}>
                <th scope="row" className="pr-1 text-left text-[12px] font-medium text-muted">
                  <span className="inline-flex items-center gap-1.5"><Swatch i={r} /><span className="num">{row.initials}</span></span>
                  <span className="sr-only">{row.name}</span>
                </th>
                {sides.map((col, c) => {
                  if (r === c) {
                    return (
                      <td key={col.slug} className="rounded-[10px] border border-dashed border-border px-1 py-3">
                        <div className="num text-[15px] text-text">{count(row.n)}</div>
                        <div className="text-[11px] text-muted">positions</div>
                      </td>
                    );
                  }
                  const p = pairOf(r, c);
                  const t = p.overlap / maxOverlap;
                  // no shared stock: an empty cell says so, instead of a "0%" that reads like a rounded figure
                  if (p.shared === 0) {
                    return (
                      <td key={col.slug} className="rounded-[10px] border border-border bg-surface px-1 py-3">
                        <div aria-hidden className="text-[17px] font-medium text-muted">—</div>
                        <div className="text-[11px] text-muted"><span className="num">0</span> shared</div>
                      </td>
                    );
                  }
                  return (
                    <td
                      key={col.slug}
                      className="rounded-[10px] border border-border px-1 py-3"
                      style={{ background: `color-mix(in srgb, var(--accent) ${Math.round(4 + t * 22)}%, var(--surface))` }}
                    >
                      <div className="num text-[17px] font-medium text-text">{overlapPct(p.overlap, p.shared)}</div>
                      <div className="text-[11px] text-muted"><span className="num">{p.shared}</span> shared</div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-4 text-[12px] leading-relaxed text-muted">
          Each cell: portfolio overlap (for each shared stock, the smaller of the two weights, added up) and the number of
          positions both funds hold. A stronger tint means more overlap.
        </p>
      </div>

      <div className="flex min-w-0 flex-col justify-center gap-8 lg:border-l lg:border-border lg:pl-12">
        <div>
          <Label>Held by all three</Label>
          {/* a count, so the sans figures: Geist Mono's slashed zero reads as "Ø" at this size */}
          <div className="mt-2 text-[44px] font-medium leading-none tracking-[-0.03em] text-text tabular-nums">{count(cmp.all)}</div>
          <p className="mt-3 text-[13px] leading-relaxed text-muted">
            {cmp.all === 0 ? "No single stock is in all three portfolios." : `Stock${cmp.all === 1 ? "" : "s"} in every one of the three portfolios.`}
          </p>
        </div>
        {best && best.shared === 0 && (
          <p className="text-[13px] leading-relaxed text-muted">No two of these funds share a single listed stock this quarter.</p>
        )}
        {best && best.shared > 0 && (
          <div>
            <Label>Closest pair</Label>
            <div className={cx("mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] font-medium text-text")}>
              {/* each swatch stays with its name when the pair wraps */}
              <span className="inline-flex items-center gap-2"><Swatch i={best.a} />{sides[best.a].name}</span>
              <span className="text-muted">&amp;</span>
              <span className="inline-flex items-center gap-2"><Swatch i={best.b} />{sides[best.b].name}</span>
            </div>
            <div className="mt-2 text-[13px] text-muted">
              <span className="num text-text">{overlapPct(best.overlap, best.shared)}</span> overlap · <span className="num text-text">{best.shared}</span> shared positions
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
