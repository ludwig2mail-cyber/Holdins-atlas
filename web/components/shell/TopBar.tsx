"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { quarterLabel } from "@/lib/format";
import { setTheme, useQuarter, useTheme } from "@/lib/state";
import { cx } from "../ui";

const NAV = [
  { href: "/consensus/", label: "Consensus" },
  { href: "/moves/", label: "Moves" },
  { href: "/funds/", label: "Funds" },
  { href: "/scorecard/", label: "Scorecard" },
  { href: "/compare/", label: "Compare" },
];
const MORE = [
  { href: "/play/", label: "Guess the fund" },
  { href: "/watchlist/", label: "Watchlist" },
  { href: "/about/", label: "About the data" },
];

export function QuarterSelector({ compact = false }: { compact?: boolean }) {
  const { quarter, quarters, setQuarter, step, isLatest } = useQuarter();
  const i = quarters.indexOf(quarter);
  return (
    <div className="flex items-center rounded-full border border-border bg-surface">
      <button type="button" onClick={() => step(-1)} disabled={i <= 0} aria-label="Previous quarter"
        className={cx("press h-8 w-8 items-center justify-center rounded-full text-muted hover:text-text disabled:opacity-30", compact ? "hidden sm:flex" : "flex")}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m15 6-6 6 6 6" /></svg>
      </button>
      <label className="relative">
        <span className="sr-only">Quarter</span>
        <select
          value={quarter}
          onChange={(e) => setQuarter(e.target.value)}
          className={cx("num h-10 cursor-pointer appearance-none rounded-full bg-transparent text-center text-[13px] font-medium text-text sm:h-8", compact ? "w-[80px] sm:w-[72px]" : "w-[84px]")}
        >
          {[...quarters].reverse().map((q) => (
            <option key={q} value={q} className="bg-surface text-text">{quarterLabel(q)}</option>
          ))}
        </select>
      </label>
      <button type="button" onClick={() => step(1)} disabled={isLatest} aria-label="Next quarter"
        className={cx("press h-8 w-8 items-center justify-center rounded-full text-muted hover:text-text disabled:opacity-30", compact ? "hidden sm:flex" : "flex")}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m9 6 6 6-6 6" /></svg>
      </button>
    </div>
  );
}

function ThemeToggle({ className }: { className?: string }) {
  const theme = useTheme();
  return (
    <button type="button" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
      aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
      className={cx("press h-8 w-8 items-center justify-center rounded-full border border-border text-muted hover:border-border-strong hover:text-text", className ?? "flex")}>
      {theme === "dark" ? (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
      ) : (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
      )}
    </button>
  );
}

function MenuThemeItem({ tabIndex }: { tabIndex: number }) {
  const theme = useTheme();
  return (
    <button type="button" tabIndex={tabIndex} onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
      className="block w-full rounded-[8px] px-3 py-2 text-left text-[13px] text-muted hover:bg-surface-2 hover:text-text sm:hidden">
      {theme === "dark" ? "Light theme" : "Dark theme"}
    </button>
  );
}

export default function TopBar() {
  const path = usePathname();
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => setMenu(false), [path]);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setMenu(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menu]);

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-[color-mix(in_srgb,var(--bg)_82%,transparent)] backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-[1200px] items-center gap-3 px-4 sm:gap-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2 rounded-md" aria-label="Holdings Atlas home">
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
            <rect x="2" y="2" width="9" height="13" rx="2.5" fill="var(--accent)" />
            <rect x="13" y="2" width="9" height="7" rx="2.5" fill="var(--accent)" opacity=".55" />
            <rect x="13" y="11" width="9" height="11" rx="2.5" fill="var(--accent)" opacity=".3" />
            <rect x="2" y="17" width="9" height="5" rx="2.5" fill="var(--accent)" opacity=".75" />
          </svg>
          <span className="text-[15px] font-semibold tracking-[-0.01em] text-text">Holdings Atlas</span>
        </Link>
        <nav aria-label="Main" className="ml-4 hidden items-center gap-1 lg:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={path.startsWith(n.href) ? "page" : undefined}
              className={cx("rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors duration-150",
                path.startsWith(n.href) ? "bg-surface-2 text-text" : "text-muted hover:text-text")}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <button type="button" onClick={() => window.dispatchEvent(new Event("atlas:search"))}
            className="press hidden h-8 items-center gap-2 rounded-full border border-border px-3 text-[13px] text-muted hover:text-text sm:flex"
            aria-label="Search (Command K)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            Search
            <kbd className="num ml-2 text-[11px] text-faint">⌘K</kbd>
          </button>
          <button type="button" onClick={() => window.dispatchEvent(new Event("atlas:search"))}
            className="press flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted sm:hidden" aria-label="Search">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          </button>
          <QuarterSelector compact />
          <ThemeToggle className="hidden sm:flex" />
          <div className="relative" ref={menuRef}>
            <button type="button" onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-label="More pages"
              className="press flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted hover:text-text">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M4 7h16M4 12h16M4 17h16" /></svg>
            </button>
            <div className={cx("absolute right-0 top-10 w-56 origin-top-right rounded-[12px] border border-border-strong bg-surface p-1.5 shadow-[var(--shadow-lift)]",
              "transition-[opacity,transform] duration-150 ease-[var(--ease-out)]",
              menu ? "scale-100 opacity-100" : "pointer-events-none scale-[0.97] opacity-0")}>
              {[...NAV.map((n) => ({ ...n, mobileOnly: true })), ...MORE.map((n) => ({ ...n, mobileOnly: false }))].map((n) => (
                <Link key={n.href} href={n.href} tabIndex={menu ? 0 : -1}
                  className={cx("block rounded-[8px] px-3 py-2 text-[13px] text-muted hover:bg-surface-2 hover:text-text", n.mobileOnly && "lg:hidden")}>
                  {n.label}
                </Link>
              ))}
              <MenuThemeItem tabIndex={menu ? 0 : -1} />
              <button type="button" tabIndex={menu ? 0 : -1} onClick={() => window.dispatchEvent(new Event("atlas:help"))}
                className="block w-full rounded-[8px] px-3 py-2 text-left text-[13px] text-muted hover:bg-surface-2 hover:text-text">
                Keyboard shortcuts <kbd className="num ml-1 text-faint">?</kbd>
              </button>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
