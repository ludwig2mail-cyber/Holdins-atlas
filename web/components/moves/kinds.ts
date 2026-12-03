// The four move categories and how each one is worded. Every figure comes from quarter/{q}.json.
import { signedPct } from "@/lib/format";
import { signedUsd, usd, weightPct } from "../consensus/compute";
import type { QuarterFile, QuarterMove } from "@/lib/types";

export type Kind = keyof QuarterFile["moves"];

export const KINDS: { key: Kind; label: string; short: string; glyph: string; empty: string }[] = [
  { key: "new", label: "Largest new positions", short: "New", glyph: "✦", empty: "No new positions this quarter" },
  { key: "exits", label: "Complete exits", short: "Exits", glyph: "✕", empty: "No complete exits this quarter" },
  { key: "adds", label: "Biggest increases", short: "Increases", glyph: "▲", empty: "No increases this quarter" },
  { key: "cuts", label: "Biggest cuts", short: "Cuts", glyph: "▼", empty: "No cuts this quarter" },
];

/** Headline dollar figure and its small label. */
export function figure(m: QuarterMove): { value: string; label: string } {
  switch (m.c) {
    case "NEW":
      return { value: usd(m.va), label: "new position" };
    case "EXIT":
      return { value: usd(Math.abs(m.vd)), label: "stake sold" };
    case "ADD":
      return { value: signedUsd(m.vd), label: "added" };
    default:
      return { value: signedUsd(m.vd), label: "cut" };
  }
}

/** Portfolio weight that never reads "0%" for a position that still exists (weights are rounded to 4 decimals). */
export function weight(w: number): string {
  return w < 0.0005 ? "<0.1%" : weightPct(w);
}

/** Share count change for increases and cuts ("+120%"), null when it does not apply. */
export function shareChange(m: QuarterMove): string | null {
  return (m.c === "ADD" || m.c === "TRIM") && m.pct != null ? signedPct(m.pct, 0) : null;
}

/** "now 3.4% of portfolio" / "was 31.5% of portfolio" */
export function weightLine(m: QuarterMove): string {
  return m.c === "EXIT" ? `was ${weight(m.wb)} of portfolio` : `now ${weight(m.wa)} of portfolio`;
}

/** The pipeline's one-liner rounds tiny weights to "0%"; say what is true instead (the position still exists). */
export function moveText(m: QuarterMove): string {
  return m.text.replace("now 0% of the portfolio", "now under 0.1% of the portfolio");
}

export const ACTION: Record<string, { word: string; glyph: string; tone: string }> = {
  NEW: { word: "Opened a new position", glyph: "✦", tone: "var(--accent)" },
  ADD: { word: "Increased the stake", glyph: "▲", tone: "var(--buy)" },
  TRIM: { word: "Cut the stake", glyph: "▼", tone: "var(--sell)" },
  EXIT: { word: "Sold the entire stake", glyph: "✕", tone: "var(--sell)" },
};

export function cusipOf(k: string): string | null {
  return k.startsWith("CUSIP:") ? k.slice(6) : null;
}

export function moveId(m: QuarterMove): string {
  return `${m.f}|${m.k}`;
}

export function fileSlug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
}
