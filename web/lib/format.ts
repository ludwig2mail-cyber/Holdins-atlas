// Numbers formatted for humans: $1.2B, +14.3%, 2.1M shares. Always with units, and a fixed number of decimals
// so right-aligned columns line up ("$4.0B" above "$73.4B", never "$4B").

export function money(v: number | null | undefined, digits = 1): string {
  if (v == null || !isFinite(v)) return "—";
  const a = Math.abs(v);
  const sign = v < 0 ? "−" : "";
  const units: [number, string][] = [[1e12, "T"], [1e9, "B"], [1e6, "M"], [1e3, "K"]];
  for (const [d, s] of units) {
    if (a >= d) return `${sign}$${(a / d).toFixed(a / d >= 100 ? 0 : digits)}${s}`;
  }
  return `${sign}$${a.toFixed(0)}`;
}

export function signedMoney(v: number | null | undefined): string {
  if (v == null || !isFinite(v)) return "—";
  return v > 0 ? `+${money(v)}` : money(v);
}

export function count(v: number | null | undefined, digits = 1): string {
  if (v == null || !isFinite(v)) return "—";
  const a = Math.abs(v);
  const sign = v < 0 ? "−" : "";
  if (a >= 1e9) return `${sign}${(a / 1e9).toFixed(digits)}B`;
  if (a >= 1e6) return `${sign}${(a / 1e6).toFixed(digits)}M`;
  if (a >= 1e4) return `${sign}${(a / 1e3).toFixed(digits)}K`;
  return `${sign}${Math.round(a).toLocaleString("en-US")}`;
}

export function shares(v: number | null | undefined): string {
  return v == null ? "—" : `${count(v)} sh`;
}

export function pct(v: number | null | undefined, digits = 1): string {
  if (v == null || !isFinite(v)) return "—";
  const s = (v * 100).toFixed(digits);
  // a real but tiny weight must not read as nothing
  if (Number(s) === 0 && v !== 0) return `${v > 0 ? "<" : ">−"}${(10 ** -digits).toFixed(digits)}%`;
  return `${s}%`.replace("-", "−");
}

export function signedPct(v: number | null | undefined, digits = 1): string {
  if (v == null || !isFinite(v)) return "—";
  return v > 0 ? `+${pct(v, digits)}` : pct(v, digits);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function date(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

export function shortDate(iso: string): string {
  const [y, m] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ’${String(y).slice(2)}`;
}

/** "2024Q3" -> "Q3 2024" */
export function quarterLabel(q: string): string {
  return `Q${q.slice(-1)} ${q.slice(0, 4)}`;
}

export function daysBetween(a: string, b: Date = new Date()): number {
  return Math.floor((b.getTime() - new Date(a + "T00:00:00Z").getTime()) / 86_400_000);
}

export const STYLE_LABEL: Record<string, string> = {
  value: "Value",
  activist: "Activist",
  macro: "Macro",
  quant: "Quant",
  growth: "Growth",
  "multi-strategy": "Multi-strategy",
};
