// The four move categories and how each one is worded. Every figure comes from quarter/{q}.json.
import { money, pct, signedMoney, signedPct } from "@/lib/format";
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
      return { value: money(m.va), label: "new position" };
    case "EXIT":
      return { value: money(Math.abs(m.vd)), label: "stake sold" };
    case "ADD":
      return { value: signedMoney(m.vd), label: m.pct != null ? `added · ${signedPct(m.pct, 0)} shares` : "added" };
    default:
      return { value: signedMoney(m.vd), label: m.pct != null ? `cut · ${signedPct(m.pct, 0)} shares` : "cut" };
  }
}

/** "now 3.4% of portfolio" / "was 31.5% of portfolio" */
export function weightLine(m: QuarterMove): string {
  return m.c === "EXIT" ? `was ${pct(m.wb)} of portfolio` : `now ${pct(m.wa)} of portfolio`;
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
