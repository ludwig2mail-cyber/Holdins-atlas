// The four move categories and how each one is worded. Every figure comes from quarter/{q}.json.
import { money, signedMoney, signedPct } from "@/lib/format";
import type { QuarterFile, QuarterMove } from "@/lib/types";
import { heldPct as weight } from "../consensus/compute";

export { weight };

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
      return { value: signedMoney(m.vd), label: "added" };
    default:
      return { value: signedMoney(m.vd), label: "cut" };
  }
}

/** Share count change for increases and cuts ("+120%"), null when it does not apply.
 *  From +1,000% up it reads as a multiple ("65×" for +6,421%): five-digit percentages are unreadable and pushed the
 *  card's figures onto a second line. A cut never rounds to "−100%" (that reads as an exit while a position remains):
 *  it is truncated to "−99%" instead (the weight next to it, often "<0.1%", tells the rest). */
export function shareChange(m: QuarterMove): string | null {
  if ((m.c !== "ADD" && m.c !== "TRIM") || m.pct == null) return null;
  if (m.pct >= 10) return `${Math.round(1 + m.pct).toLocaleString("en-US")}×`;
  if (m.pct > -1 && Math.round(m.pct * 100) <= -100) return "−99%";
  return signedPct(m.pct, 0);
}

/** True when shareChange() reads as a multiple of the shares held before ("65×"), not a percentage. */
export function shareMultiple(m: QuarterMove): boolean {
  return m.pct != null && m.pct >= 10 && (m.c === "ADD" || m.c === "TRIM");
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
