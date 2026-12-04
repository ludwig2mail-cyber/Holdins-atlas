// Pure helpers for the Compare page (no React). Every number is derived from the exported 13F JSON.
import { quarterLabel } from "@/lib/format";
import type { Holding } from "@/lib/types";

// Two growth funds with real overlap, so the first view shows what Compare does.
export const DEFAULT_PICK = ["tiger-global", "coatue"];
export const MAX_FUNDS = 3;
/** The export lists at most this many stock positions per fund and quarter. */
export const LISTED_CAP = 250;

export interface PickerFund {
  slug: string;
  name: string;
  manager: string;
  initials: string;
  /** quarters this fund filed for, ascending */
  filed: string[];
}

/** The holding fields the comparison reads. */
export type CompareHolding = Pick<Holding, "k" | "t" | "s" | "n" | "w" | "v">;

/**
 * One fund's quarter as the comparison reads it: every listed holding (slim) from fund/<slug>/<q>.json plus that
 * quarter's sectors and filing date from fund/<slug>.json. The page builds these for the default pair at build time.
 */
export interface FundSlice {
  slug: string;
  q: string;
  holdings: CompareHolding[];
  holdingsTotal: number;
  optionsTotal: number;
  sectors: Record<string, number>;
  filedAt: string | null;
}

/** Parse `?f=a,b,c` into 2–3 known, distinct slugs (falls back to the defaults). */
export function parsePick(raw: string | null, known: Set<string>): string[] {
  const out: string[] = [];
  for (const s of (raw ?? "").split(",").map((x) => x.trim().toLowerCase())) {
    if (s && known.has(s) && !out.includes(s) && out.length < MAX_FUNDS) out.push(s);
  }
  for (const d of DEFAULT_PICK) if (out.length < 2 && !out.includes(d) && known.has(d)) out.push(d);
  return out;
}

export interface Resolved {
  q: string;
  exact: boolean;
  note: string | null;
}

/** The fund's filing for `want`, or its nearest earlier one (or its first, if `want` predates its records). */
export function resolveQuarter(filed: string[], want: string, name: string): Resolved {
  if (!filed.length || filed.includes(want)) return { q: want, exact: true, note: null };
  const earlier = filed.filter((q) => q < want);
  if (earlier.length) {
    const q = earlier[earlier.length - 1];
    return { q, exact: false, note: `${name} has no 13F for ${quarterLabel(want)}, so its ${quarterLabel(q)} filing is used.` };
  }
  return { q: filed[0], exact: false, note: `Records for ${name} start in ${quarterLabel(filed[0])}, so that filing is used.` };
}

export interface Row {
  k: string;
  t: string | null;
  s: string | null;
  n: string;
  /** weight per fund slot (0 when not held; a tiny position can also round to 0, so use `has` for membership) */
  w: number[];
  /** whether each fund slot holds it at all */
  has: boolean[];
  /** reported market value (USD) per fund slot (0 when not held) */
  v: number[];
  /** number of selected funds holding it */
  held: number;
  combined: number;
}

export interface Pair {
  a: number;
  b: number;
  shared: number;
  /** sum over shared stocks of min(weight in a, weight in b) */
  overlap: number;
  /** share of each fund's portfolio that sits in the shared stocks */
  wa: number;
  wb: number;
  /** reported dollar value of the shared stocks in each fund */
  va: number;
  vb: number;
}

export interface Comparison {
  rows: Row[];
  /** held by 2+ selected funds, by combined weight */
  shared: Row[];
  /** per slot: positions only that fund holds, by its weight */
  only: Row[][];
  pairs: Pair[];
  /** held by every selected fund */
  all: number;
}

export function compare(holdings: CompareHolding[][]): Comparison {
  const map = new Map<string, Row>();
  const nf = holdings.length;
  holdings.forEach((hs, i) => {
    for (const h of hs) {
      let r = map.get(h.k);
      if (!r) {
        r = { k: h.k, t: h.t, s: h.s, n: h.n, w: Array(nf).fill(0), v: Array(nf).fill(0), has: Array(nf).fill(false), held: 0, combined: 0 };
        map.set(h.k, r);
      }
      if (!r.t && h.t) r.t = h.t;
      if (!r.s && h.s) r.s = h.s;
      // membership, not weight: the export rounds weights, so a small position can carry w = 0
      if (!r.has[i]) {
        r.has[i] = true;
        r.held += 1;
      }
      r.w[i] += h.w;
      r.v[i] += h.v;
      r.combined += h.w;
    }
  });
  const rows = [...map.values()];
  const shared = rows.filter((r) => r.held >= 2).sort((x, y) => y.combined - x.combined);
  const only = holdings.map((_, i) => rows.filter((r) => r.held === 1 && r.has[i]).sort((x, y) => y.w[i] - x.w[i]));
  const pairs: Pair[] = [];
  for (let a = 0; a < nf; a++) {
    for (let b = a + 1; b < nf; b++) {
      let shared = 0, overlap = 0, wa = 0, wb = 0, va = 0, vb = 0;
      for (const r of rows) {
        if (r.has[a] && r.has[b]) {
          shared += 1;
          overlap += Math.min(r.w[a], r.w[b]);
          wa += r.w[a];
          wb += r.w[b];
          va += r.v[a];
          vb += r.v[b];
        }
      }
      pairs.push({ a, b, shared, overlap, wa, wb, va, vb });
    }
  }
  const all = rows.filter((r) => r.held === nf).length;
  return { rows, shared, only, pairs, all };
}

// ---------------- Venn geometry ----------------

/** Area of the lens where two circles (radii r1, r2, centre distance d) intersect. */
export function lensArea(r1: number, r2: number, d: number): number {
  if (d >= r1 + r2) return 0;
  if (d <= Math.abs(r1 - r2)) return Math.PI * Math.min(r1, r2) ** 2;
  const a1 = r1 * r1 * Math.acos((d * d + r1 * r1 - r2 * r2) / (2 * d * r1));
  const a2 = r2 * r2 * Math.acos((d * d + r2 * r2 - r1 * r1) / (2 * d * r2));
  const k = 0.5 * Math.sqrt((-d + r1 + r2) * (d + r1 - r2) * (d - r1 + r2) * (d + r1 + r2));
  return a1 + a2 - k;
}

/** Centre distance whose lens area equals `target` (bisection; lens area falls as d grows). */
export function distanceFor(r1: number, r2: number, target: number): number {
  const full = Math.PI * Math.min(r1, r2) ** 2;
  if (target <= 0) return r1 + r2;
  if (target >= full) return Math.abs(r1 - r2);
  let lo = Math.abs(r1 - r2), hi = r1 + r2;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (lensArea(r1, r2, mid) > target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export interface VennLayout {
  w: number;
  h: number;
  r: [number, number];
  cx: [number, number];
  cy: number;
}

/**
 * Two circles whose areas are proportional to the position counts and whose overlap area is
 * proportional to the shared count, centred in a w×h box.
 */
export function vennLayout(nA: number, nB: number, shared: number, w = 560, h = 280, pad = 12): VennLayout {
  const a = Math.max(1, nA), b = Math.max(1, nB);
  const s = Math.min(shared, a, b);
  // unit scale: area = count, then fit to the box
  const r1 = Math.sqrt(a / Math.PI), r2 = Math.sqrt(b / Math.PI);
  let d = distanceFor(r1, r2, s);
  const gap = s === 0 ? Math.max(r1, r2) * 0.18 : 0;
  d += gap;
  const spanW = Math.max(r1 + d + r2, 2 * r1, 2 * r2);
  const spanH = 2 * Math.max(r1, r2);
  const k = Math.min((w - pad * 2) / spanW, (h - pad * 2) / spanH);
  const R1 = r1 * k, R2 = r2 * k, D = d * k;
  // place horizontally so the union is centred
  const left = Math.min(-R1, D - R2);
  const right = Math.max(R1, D + R2);
  const off = w / 2 - (left + right) / 2;
  return { w, h, r: [R1, R2], cx: [off, off + D], cy: h / 2 };
}

/** Sectors in display order: by the largest weight among the funds, unclassified buckets last. */
const LAST = new Set(["Unclassified", "Other"]);
export function sectorOrder(maps: Record<string, number>[], spx: Record<string, number> | null): string[] {
  const names = new Set<string>();
  maps.forEach((m) => Object.keys(m).forEach((k) => names.add(k)));
  Object.keys(spx ?? {}).forEach((k) => names.add(k));
  const peak = (n: string) => Math.max(0, ...maps.map((m) => m[n] ?? 0));
  return [...names]
    .filter((n) => peak(n) > 0 || (spx?.[n] ?? 0) >= 0.005)
    .sort((a, b) => {
      if (LAST.has(a) !== LAST.has(b)) return LAST.has(a) ? 1 : -1;
      return peak(b) - peak(a) || (spx?.[b] ?? 0) - (spx?.[a] ?? 0);
    });
}

/** The classified sector where the selected funds differ the most (max − min weight). */
export function biggestGap(maps: Record<string, number>[]): { sector: string; hi: number; lo: number } | null {
  let best: { sector: string; hi: number; lo: number; gap: number } | null = null;
  const names = new Set<string>();
  maps.forEach((m) => Object.keys(m).forEach((k) => names.add(k)));
  for (const n of names) {
    if (LAST.has(n)) continue;
    const ws = maps.map((m) => m[n] ?? 0);
    const hi = ws.indexOf(Math.max(...ws)), lo = ws.indexOf(Math.min(...ws));
    const gap = ws[hi] - ws[lo];
    if (!best || gap > best.gap) best = { sector: n, hi, lo, gap };
  }
  return best && best.gap > 0 ? { sector: best.sector, hi: best.hi, lo: best.lo } : null;
}

/** Short display label: ticker if there is one, otherwise the issuer name. */
export function secLabel(x: { t: string | null; n: string }, max = 24): string {
  if (x.t) return x.t;
  return x.n.length > max ? `${x.n.slice(0, max - 1).trimEnd()}…` : x.n;
}

// /compare/ ships the default pair in its HTML; a shared ?f= link marks <html> before first paint so the page shows a
// skeleton instead of the wrong comparison until the URL's picks are on screen (CompareView clears the mark).
// Runs inline in the layout head, before first paint.
export const COMPARE_URL_SCRIPT = `if(/\\/compare\\/?$/.test(location.pathname)&&/[?&]f=/.test(location.search))document.documentElement.dataset.cmpUrl="";`;
