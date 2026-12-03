// Small pure helpers for the fund views (no React).
import { quarterLabel } from "@/lib/format";

/** Short display label: ticker if we have one, otherwise the issuer name. */
export function secLabel(x: { t: string | null; n: string }, max = 22): string {
  if (x.t) return x.t;
  return x.n.length > max ? `${x.n.slice(0, max - 1).trimEnd()}…` : x.n;
}

export interface Resolved {
  /** quarter actually shown */
  q: string;
  /** true when the fund filed for the requested quarter */
  exact: boolean;
  /** human sentence explaining a fallback, null when exact */
  note: string | null;
}

/** The fund's filing for `want`, or the nearest earlier one (or its first, if `want` predates its records). */
export function resolveQuarter(filed: string[], want: string, name: string): Resolved {
  if (!filed.length) return { q: want, exact: false, note: null };
  if (filed.includes(want)) return { q: want, exact: true, note: null };
  const earlier = filed.filter((q) => q < want);
  if (earlier.length) {
    const q = earlier[earlier.length - 1];
    return { q, exact: false, note: `${name} has no 13F on record for ${quarterLabel(want)}. Showing ${quarterLabel(q)}, its nearest earlier filing.` };
  }
  const q = filed[0];
  return { q, exact: false, note: `Our records for ${name} start in ${quarterLabel(q)}, so that quarter is shown instead of ${quarterLabel(want)}.` };
}

/** Share (0..1) of `others` strictly below `v`. */
export function shareBelow(v: number, others: number[]): number {
  if (!others.length) return 0;
  return others.filter((o) => o < v).length / others.length;
}

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function edgarUrl(cik: number): string {
  return `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${String(cik).padStart(10, "0")}&type=13F-HR`;
}

/** "2-for-1 split", "1-for-4 reverse split", or a plain adjustment factor. */
export function splitText(f: number): string {
  const r = (x: number) => Math.abs(x - Math.round(x)) < 0.01;
  if (f >= 1 && r(f)) return `${Math.round(f)}-for-1 split`;
  if (f < 1 && r(1 / f)) return `1-for-${Math.round(1 / f)} reverse split`;
  return `share adjustment ×${f.toFixed(3).replace(/\.?0+$/, "")}`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
}
