"use client";
// Global UI state: selected quarter, theme, watchlist. Persisted in localStorage (always wrapped in try/catch).
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { Meta } from "./types";

export function readLS<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v == null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
}
/** A stored string, whether it was saved JSON-encoded (as writeLS does) or set by hand as plain text. */
export function readLSString(key: string): string | null {
  try {
    const v = localStorage.getItem(key);
    if (v == null) return null;
    try {
      const p: unknown = JSON.parse(v);
      return typeof p === "string" ? p : v;
    } catch {
      return v;
    }
  } catch {
    return null;
  }
}
export function writeLS(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the UI still works for this session */
  }
}

// ---------------- quarter ----------------
interface QuarterCtx {
  meta: Meta;
  quarter: string;
  quarters: string[];
  setQuarter: (q: string) => void;
  step: (d: -1 | 1) => void;
  isLatest: boolean;
}
const QuarterContext = createContext<QuarterCtx | null>(null);

export function QuarterProvider({ meta, children }: { meta: Meta; children: React.ReactNode }) {
  const [quarter, setQ] = useState(meta.latestQuarter);
  useEffect(() => {
    const saved = readLSString("atlas.quarter");
    if (saved && meta.quarters.includes(saved)) setQ(saved);
  }, [meta.quarters]);
  const setQuarter = useCallback(
    (q: string) => {
      if (!meta.quarters.includes(q)) return;
      setQ(q);
      writeLS("atlas.quarter", q);
    },
    [meta.quarters],
  );
  const step = useCallback(
    (d: -1 | 1) => {
      setQ((cur) => {
        const i = meta.quarters.indexOf(cur) + d;
        const next = meta.quarters[Math.max(0, Math.min(meta.quarters.length - 1, i))];
        writeLS("atlas.quarter", next);
        return next;
      });
    },
    [meta.quarters],
  );
  const value = useMemo(
    () => ({ meta, quarter, quarters: meta.quarters, setQuarter, step, isLatest: quarter === meta.latestQuarter }),
    [meta, quarter, setQuarter, step],
  );
  return <QuarterContext.Provider value={value}>{children}</QuarterContext.Provider>;
}

export function useQuarter(): QuarterCtx {
  const c = useContext(QuarterContext);
  if (!c) throw new Error("useQuarter outside QuarterProvider");
  return c;
}

// ---------------- theme ----------------
export type Theme = "dark" | "light";
export function getTheme(): Theme {
  return typeof document !== "undefined" && document.documentElement.dataset.theme === "light" ? "light" : "dark";
}
const themeListeners = new Set<() => void>();
export function setTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", t === "light" ? "#f7f7f5" : "#0b0d10"));
  writeLS("atlas.theme", t);
  themeListeners.forEach((l) => l());
}
export function useTheme(): Theme {
  return useSyncExternalStore(
    (cb) => {
      themeListeners.add(cb);
      return () => themeListeners.delete(cb);
    },
    getTheme,
    () => "dark",
  );
}
/**
 * A plain inline script in <head>, so the right theme paints first (the value may be JSON-encoded, as writeLS saves it, or plain). It also creates the one theme-color meta: one that
 * React rendered would be re-created on hydration once this script had changed it, leaving a stale duplicate.
 */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("atlas.theme")}catch(e){}var l=t==='"light"'||t==="light";if(l)document.documentElement.dataset.theme="light";var m=document.createElement("meta");m.name="theme-color";m.content=l?"#f7f7f5":"#0b0d10";document.head.appendChild(m);`;

// ---------------- watchlist ----------------
/** Inline head script for /watchlist/: marks <html> when the stored list has items, so the static HTML can show its
 * empty state at first paint (the common first visit) and a skeleton instead for a reader with starred items. */
export const WATCHLIST_SCRIPT = `if(/\\/watchlist\\/?$/.test(location.pathname))try{var w=JSON.parse(localStorage.getItem("atlas.watchlist")||"null");if(w&&((w.funds||[]).length||(w.stocks||[]).length))document.documentElement.dataset.wlItems=""}catch(e){}`;
export interface Watchlist {
  funds: string[];
  stocks: string[];
}
const wlListeners = new Set<() => void>();
let wlCache: Watchlist | null = null;
const EMPTY: Watchlist = { funds: [], stocks: [] };
function getWL(): Watchlist {
  if (!wlCache) wlCache = readLS<Watchlist>("atlas.watchlist", EMPTY);
  return wlCache;
}
export function toggleWatch(kind: "funds" | "stocks", id: string) {
  const cur = getWL();
  const list = cur[kind].includes(id) ? cur[kind].filter((x) => x !== id) : [...cur[kind], id];
  wlCache = { ...cur, [kind]: list };
  writeLS("atlas.watchlist", wlCache);
  wlListeners.forEach((l) => l());
}
export function useWatchlist(): Watchlist {
  return useSyncExternalStore(
    (cb) => {
      wlListeners.add(cb);
      return () => wlListeners.delete(cb);
    },
    getWL,
    () => EMPTY,
  );
}

// ---------------- motion preference ----------------
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia("(prefers-reduced-motion: reduce)");
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}
