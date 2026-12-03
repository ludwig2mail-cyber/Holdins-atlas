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
          className={cx("num h-10 cursor-pointer appearance-none rounded-full bg-transparent text-center text-[13px] font-medium text-text sm:h-8",
            compact ? "w-[88px] pl-3 pr-[22px] text-left sm:w-[72px] sm:px-0 sm:text-center" : "w-[84px]")}
        >
          {[...quarters].reverse().map((q) => (
            <option key={q} value={q} className="bg-surface text-text">{quarterLabel(q)}</option>
          ))}
        </select>
        {/* phones have no step arrows, so the pill needs a cue that it opens a list */}
        {compact && (
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden
            className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted sm:hidden">
            <path d="m6 9 6 6 6-6" />
          </svg>
        )}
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

const ITEM = "flex h-10 w-full items-center rounded-[8px] px-3 text-left text-[14px] text-muted hover:bg-surface-2 hover:text-text sm:h-9 sm:text-[13px]";

function MenuThemeItem({ tabIndex }: { tabIndex: number }) {
  const theme = useTheme();
  return (
    <button type="button" tabIndex={tabIndex} onClick={() => setTheme(theme === "dark" ? "light" : "dark")} className={ITEM}>
      {theme === "dark" ? "Light theme" : "Dark theme"}
    </button>
  );
}

// "⌘K" on Apple keyboards, "Ctrl K" elsewhere. Server render assumes Apple; the client corrects after hydration.
const noop = () => () => {};
function useIsMac() {
  return useSyncExternalStore(noop, () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent), () => true);
}

export default function TopBar() {
  const path = usePathname();
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuBtn = useRef<HTMLButtonElement>(null);
  const mac = useIsMac();
  // close the menu when the route changes (state adjusted during render, not in an effect)
  const [menuPath, setMenuPath] = useState(path);
  if (menuPath !== path) {
    setMenuPath(path);
    setMenu(false);
  }
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setMenu(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMenu(false);
      menuBtn.current?.focus();
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);
  const active = (href: string) => path.startsWith(href);
  const search = () => window.dispatchEvent(new Event("atlas:search"));

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-[color-mix(in_srgb,var(--bg)_82%,transparent)] backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-[1200px] items-center gap-2 px-4 sm:gap-4 sm:px-6">
        <Link href="/" className="-ml-1 flex h-10 shrink-0 items-center gap-2 rounded-[10px] px-1" aria-label="Holdings Atlas home">
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
            <rect x="2" y="2" width="9" height="13" rx="2.5" fill="var(--accent)" />
            <rect x="13" y="2" width="9" height="7" rx="2.5" fill="var(--accent)" opacity=".55" />
            <rect x="13" y="11" width="9" height="11" rx="2.5" fill="var(--accent)" opacity=".3" />
            <rect x="2" y="17" width="9" height="5" rx="2.5" fill="var(--accent)" opacity=".75" />
          </svg>
          {/* the smallest phones keep the mark only, so the controls never push past the edge */}
          <span className="text-[15px] font-semibold tracking-[-0.01em] text-text max-[359px]:sr-only">Holdings Atlas</span>
        </Link>
        <nav aria-label="Main" className="ml-4 hidden items-center gap-1 lg:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={active(n.href) ? "page" : undefined}
              className={cx("rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors duration-150",
                active(n.href) ? "bg-surface-2 text-text" : "text-muted hover:text-text")}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <button type="button" onClick={search}
            className="press hidden h-8 items-center gap-2 rounded-full border border-border pl-3 pr-2 text-[13px] text-muted hover:border-border-strong hover:text-text sm:flex"
            aria-keyshortcuts="Meta+K Control+K /">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            Search
            <kbd className="num ml-1 rounded-[6px] border border-border px-1.5 py-px text-[11px] text-muted" aria-hidden>{mac ? "⌘K" : "Ctrl K"}</kbd>
          </button>
          <button type="button" onClick={search}
            className="press flex h-10 w-10 items-center justify-center rounded-full border border-border text-muted sm:hidden" aria-label="Search">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          </button>
          <QuarterSelector compact />
          <ThemeToggle className="hidden sm:flex" />
          <div className="relative" ref={menuRef}>
            <button ref={menuBtn} type="button" onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-controls="more-menu" aria-label="More pages"
              className={cx("press flex h-10 w-10 items-center justify-center rounded-full border text-muted hover:text-text sm:h-8 sm:w-8",
                menu ? "border-border-strong text-text" : "border-border hover:border-border-strong")}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M4 7h16M4 12h16M4 17h16" /></svg>
            </button>
            <div id="more-menu" className={cx("absolute right-0 top-12 w-60 origin-top-right rounded-[12px] border border-border-strong bg-surface p-1.5 shadow-[var(--shadow-lift)] sm:top-10",
              "transition-[opacity,transform,visibility] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none",
              menu ? "scale-100 opacity-100" : "invisible pointer-events-none scale-[0.97] opacity-0")}>
              {/* primary pages live in the bar from lg up; below that they lead the menu */}
              <div className="lg:hidden">
                {NAV.map((n) => (
                  <Link key={n.href} href={n.href} tabIndex={menu ? 0 : -1} aria-current={active(n.href) ? "page" : undefined}
                    className={cx(ITEM, active(n.href) && "bg-surface-2 text-text")}>
                    {n.label}
                  </Link>
                ))}
                <div className="mx-3 my-1.5 h-px bg-border" />
              </div>
              {MORE.map((n) => (
                <Link key={n.href} href={n.href} tabIndex={menu ? 0 : -1} aria-current={active(n.href) ? "page" : undefined}
                  className={cx(ITEM, active(n.href) && "bg-surface-2 text-text")}>
                  {n.label}
                </Link>
              ))}
              <div className="pointer-coarse:hidden">
                <div className="mx-3 my-1.5 h-px bg-border" />
                <button type="button" tabIndex={menu ? 0 : -1} onClick={() => { setMenu(false); window.dispatchEvent(new Event("atlas:help")); }}
                  className={cx(ITEM, "justify-between")}>
                  Keyboard shortcuts <kbd className="num rounded-[6px] border border-border px-1.5 text-[11px] text-muted">?</kbd>
                </button>
              </div>
              <div className="sm:hidden">
                <div className="mx-3 my-1.5 h-px bg-border" />
                <MenuThemeItem tabIndex={menu ? 0 : -1} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
