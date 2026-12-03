// Fixed-decimal formatters for the stock page. lib/format trims trailing zeros ("$7B" next to "$1.7B"); in stat tiles
// and right-aligned columns that reads as uneven precision, so these always keep one decimal below 100 of a unit.

/**
 * units: [from, divisor, suffix]; counts below 10,000 stay whole ("5,761"). Columns drop the decimal from 100 of a
 * unit up ("228M") to stay narrow; stat tiles (`wide`) keep it ("104.7M", not "105M").
 */
function scaled(a: number, units: [number, number, string][], wide = false): string {
  for (const [from, d, s] of units) if (a >= from) return `${(a / d).toFixed(a / d >= 100 && !wide ? 0 : 1)}${s}`;
  return Math.round(a).toLocaleString("en-US");
}
const MONEY_UNITS: [number, number, string][] = [[1e12, 1e12, "T"], [1e9, 1e9, "B"], [1e6, 1e6, "M"], [1e3, 1e3, "K"]];
const COUNT_UNITS: [number, number, string][] = [[1e9, 1e9, "B"], [1e6, 1e6, "M"], [1e4, 1e3, "K"]];

export const moneyCol = (v: number, wide = false) => `${v < 0 ? "−" : ""}$${scaled(Math.abs(v), MONEY_UNITS, wide)}`;
export const countCol = (v: number, wide = false) => `${v < 0 ? "−" : ""}${scaled(Math.abs(v), COUNT_UNITS, wide)}`;

/** Weights are stored rounded, so a real but tiny position can arrive as 0: show it as "<0.1%", never "0%". */
export function weightCol(w: number, v: number): string {
  if (w <= 0 && v <= 0) return "0.0%";
  return w < 0.001 ? "<0.1%" : `${(w * 100).toFixed(1)}%`;
}

/** "1 fund", "13 funds" */
export const fundsN = (n: number) => `${n} fund${n === 1 ? "" : "s"}`;
