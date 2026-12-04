"use client";
// ⌘K / Ctrl+K and "/" open search; "?" shows shortcuts; ←/→ change quarter.
// Opened many times a day from the keyboard, so it appears instantly: no animation.
import Fuse from "fuse.js";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { fetchData } from "@/lib/data";
import { STYLE_LABEL, quarterLabel } from "@/lib/format";
import { useQuarter } from "@/lib/state";
import type { SearchIndex } from "@/lib/types";
import { cx } from "../ui";

type Item = { kind: "fund" | "stock" | "page"; href: string; title: string; sub: string; key: string };

const PAGES: Item[] = [
  { kind: "page", href: "/consensus/", title: "Consensus Board", sub: "Where many funds agree", key: "p-cons" },
  { kind: "page", href: "/moves/", title: "Biggest Moves", sub: "Largest buys and sells", key: "p-moves" },
  { kind: "page", href: "/scorecard/", title: "Copycat Scorecard", sub: "Copying each fund vs SPY", key: "p-score" },
  { kind: "page", href: "/compare/", title: "Compare funds", sub: "Overlap and differences", key: "p-cmp" },
  { kind: "page", href: "/funds/", title: "All funds", sub: "Every tracked manager", key: "p-funds" },
  { kind: "page", href: "/play/", title: "Guess the fund", sub: "Mini-game", key: "p-play" },
  { kind: "page", href: "/watchlist/", title: "Your watchlist", sub: "Starred funds and stocks", key: "p-wl" },
  { kind: "page", href: "/about/", title: "About the data", sub: "How 13F works", key: "p-about" },
];

const GROUP: Record<Item["kind"], string> = { page: "Pages", fund: "Funds", stock: "Stocks" };

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
}

function Key({ children }: { children: React.ReactNode }) {
  return <kbd className="num inline-flex h-6 min-w-6 items-center justify-center rounded-[6px] border border-border bg-surface-2 px-1.5 text-[12px] text-text">{children}</kbd>;
}

// Apple keyboards show ⌘, everything else Ctrl. Server render assumes Apple; the client corrects after hydration.
const noop = () => () => {};
function useIsMac() {
  return useSyncExternalStore(noop, () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent), () => true);
}

/** Remember what had focus, lock page scroll while open, and put focus back on close. */
function useModal(open: boolean) {
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const root = document.documentElement;
    const { overflow, background } = root.style;
    root.style.overflow = "hidden";
    // with the scrollbar hidden its stable gutter shows the root background, outside the fixed scrim: tint it to match
    // (body paints the page's own background, so only the gutter changes)
    root.style.background = "var(--scrim-solid)";
    return () => {
      root.style.overflow = overflow;
      root.style.background = background;
      if (prev && document.contains(prev)) prev.focus({ preventScroll: true });
    };
  }, [open]);
}

export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [help, setHelp] = useState(false);
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState<SearchIndex | null>(null);
  const [failed, setFailed] = useState(false);
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const helpRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const { step, quarter } = useQuarter();
  const mac = useIsMac();
  useModal(open);
  useModal(help);

  // every open starts from an empty query with the first row selected
  const show = useCallback(() => {
    setQ("");
    setSel(0);
    setFailed(false);
    setHelp(false);
    setOpen(true);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (open) setOpen(false);
        else show();
        return;
      }
      if (e.key === "Escape") {
        setOpen(false);
        setHelp(false);
        return;
      }
      if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "/") {
        e.preventDefault();
        show();
      } else if (e.key === "?") {
        if (!open) setHelp((h) => !h);
      } else if (e.key === "ArrowLeft" && !open) {
        step(-1);
      } else if (e.key === "ArrowRight" && !open) {
        step(1);
      }
    };
    const onOpen = () => show();
    const onHelp = () => setHelp(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("atlas:search", onOpen);
    window.addEventListener("atlas:help", onHelp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("atlas:search", onOpen);
      window.removeEventListener("atlas:help", onHelp);
    };
  }, [open, step, show]);

  useEffect(() => {
    if (!open) return;
    fetchData<SearchIndex>("search.json").then(setIdx).catch(() => setFailed(true));
    requestAnimationFrame(() => input.current?.focus());
  }, [open]);

  useEffect(() => {
    if (help) requestAnimationFrame(() => helpRef.current?.focus());
  }, [help]);
  const fuse = useMemo(() => {
    if (!idx) return null;
    const items: Item[] = [
      ...idx.funds.map((f) => ({ kind: "fund" as const, href: `/fund/${f.slug}/`, title: f.name, sub: `${f.manager} · ${STYLE_LABEL[f.style]}`, key: `f-${f.slug}` })),
      ...idx.stocks.map((s) => ({ kind: "stock" as const, href: `/stock/${s.s}/`, title: s.t, sub: `${s.n}${s.h ? ` · held by ${s.h} fund${s.h === 1 ? "" : "s"}` : ""}`, key: `s-${s.s}` })),
      ...PAGES,
    ];
    return { items, fuse: new Fuse(items, { keys: [{ name: "title", weight: 2 }, "sub"], threshold: 0.32, ignoreLocation: true }) };
  }, [idx]);

  const results: Item[] = useMemo(() => {
    if (!fuse) return [];
    if (!q.trim()) return [...PAGES.slice(0, 4), ...fuse.items.filter((i) => i.kind === "fund").slice(0, 4), ...fuse.items.filter((i) => i.kind === "stock").slice(0, 4)];
    const exact = fuse.items.filter((i) => i.kind === "stock" && i.title.toLowerCase() === q.trim().toLowerCase());
    const hits = fuse.fuse.search(q, { limit: 12 }).map((r) => r.item);
    return [...exact, ...hits.filter((h) => !exact.includes(h))].slice(0, 12);
  }, [fuse, q]);

  // keep the keyboard selection visible; "nearest" never scrolls when it already is
  useEffect(() => {
    list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [sel, results]);

  const go = (it: Item) => {
    setOpen(false);
    router.push(it.href);
  };

  return (
    <>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-start justify-center bg-[var(--scrim)] px-3 pt-3 sm:px-4 sm:pt-[12vh]" onMouseDown={() => setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Search funds and stocks"
            className="flex max-h-[calc(100dvh-24px)] w-full max-w-[560px] flex-col overflow-hidden rounded-[14px] border border-border-strong bg-surface shadow-[var(--shadow-dialog)] sm:max-h-[min(560px,76vh)]"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-center gap-3 border-b border-border pl-4 pr-2 sm:pr-4">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 text-muted" aria-hidden>
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                ref={input}
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setSel(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setSel((s) => Math.min(results.length - 1, s + 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setSel((s) => Math.max(0, s - 1));
                  } else if (e.key === "Enter" && results[sel]) {
                    // closing moves focus back to the opener (often the Search button); without this, Enter's
                    // default action then lands on that button and reopens the palette on the new page
                    e.preventDefault();
                    go(results[sel]);
                  } else if (e.key === "Tab") {
                    e.preventDefault(); // the input is the only stop inside the dialog
                  }
                }}
                placeholder="Fund, manager or ticker"
                aria-label="Search"
                role="combobox"
                aria-expanded="true"
                aria-autocomplete="list"
                aria-controls="cmdk-list"
                aria-activedescendant={results[sel] ? `cmdk-${results[sel].key}` : undefined}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="go"
                className="h-14 min-w-0 flex-1 bg-transparent text-[16px] text-text outline-none placeholder:text-muted focus-visible:outline-none"
              />
              <kbd className="num hidden rounded-[6px] border border-border px-1.5 py-0.5 text-[11px] text-muted sm:block">esc</kbd>
              <button type="button" onClick={() => setOpen(false)} className="press h-10 shrink-0 rounded-full px-3 text-[14px] font-medium text-accent sm:hidden">
                Cancel
              </button>
            </div>
            <ul ref={list} id="cmdk-list" role="listbox" aria-label="Results" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
              {!idx && !failed && <li className="px-3 py-8 text-center text-[13px] text-muted">Loading the index…</li>}
              {failed && !idx && <li className="px-3 py-8 text-center text-[13px] text-muted">The search index didn’t load. Check your connection, then close and reopen search to try again.</li>}
              {idx && results.length === 0 && (
                <li className="px-3 py-8 text-center text-[13px] text-muted">
                  No fund, manager or ticker matches “<span className="text-text">{q.trim()}</span>”.
                </li>
              )}
              {results.map((r, i) => (
                <Fragment key={r.key}>
                  {!q.trim() && (i === 0 || results[i - 1].kind !== r.kind) && (
                    <li role="presentation" className={cx("px-3 pb-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-muted", i === 0 ? "pt-1.5" : "pt-4")}>
                      {GROUP[r.kind]}
                    </li>
                  )}
                  <li
                    id={`cmdk-${r.key}`}
                    role="option"
                    aria-selected={i === sel}
                    onMouseMove={() => sel !== i && setSel(i)}
                    onClick={() => go(r)}
                    className={cx("flex min-h-12 cursor-pointer items-center justify-between gap-4 rounded-[10px] px-3 py-2", i === sel && "bg-surface-2")}
                  >
                    <div className="min-w-0">
                      <div className={cx("truncate text-[14px] text-text", r.kind === "stock" && "num font-semibold")}>{r.title}</div>
                      <div className="truncate text-[12px] text-muted">{r.sub}</div>
                    </div>
                    {q.trim() ? (
                      <span className="shrink-0 text-[11px] font-medium uppercase tracking-[0.06em] text-faint">{r.kind}</span>
                    ) : (
                      i === sel && <span aria-hidden className="shrink-0 text-[12px] text-faint">↵</span>
                    )}
                  </li>
                </Fragment>
              ))}
            </ul>
            <div className="hidden shrink-0 items-center gap-4 border-t border-border px-4 py-2.5 text-[12px] text-muted sm:flex">
              <span className="flex items-center gap-1.5"><Key>↑</Key><Key>↓</Key> to move</span>
              <span className="flex items-center gap-1.5"><Key>↵</Key> to open</span>
              {/* "?" types into the search box here, so this is a button rather than a key hint */}
              <button type="button" onClick={() => { setOpen(false); setHelp(true); }}
                className="press -my-1 -mr-2 ml-auto inline-flex h-8 items-center rounded-full px-2 text-muted hover:bg-surface-2 hover:text-text">
                All shortcuts
              </button>
            </div>
          </div>
        </div>
      )}
      {help && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[var(--scrim)] px-4" onMouseDown={() => setHelp(false)}>
          <div ref={helpRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="kbd-title"
            className="w-full max-w-[420px] rounded-[14px] border border-border-strong bg-surface p-6 shadow-[var(--shadow-dialog)] outline-none focus-visible:outline-none"
            onMouseDown={(e) => e.stopPropagation()}>
            <div className="mb-5 flex items-center justify-between">
              <h2 id="kbd-title" className="text-[15px] font-semibold text-text">Keyboard shortcuts</h2>
              <button type="button" onClick={() => setHelp(false)} aria-label="Close"
                className="press -my-2 -mr-3 flex h-10 w-10 items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-text">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg>
              </button>
            </div>
            <dl className="divide-y divide-border text-[13px]">
              {([
                [<><Key>{mac ? "⌘" : "Ctrl"}</Key><Key>K</Key><span className="px-0.5 text-muted">or</span><Key>/</Key></>, "Search funds, managers and stocks"],
                [<><Key>↑</Key><Key>↓</Key><Key>↵</Key></>, "Move through results and open one"],
                [<><Key>←</Key><Key>→</Key></>, <>Previous or next quarter <span className="whitespace-nowrap text-faint">(now {quarterLabel(quarter)})</span></>],
                [<Key key="q">?</Key>, "Show this list"],
                [<Key key="e">esc</Key>, "Close a dialog"],
              ] as [React.ReactNode, React.ReactNode][]).map(([k, d], i) => (
                <div key={i} className="flex items-center justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
                  <dt className="text-muted">{d}</dt>
                  <dd className="flex shrink-0 items-center gap-1">{k}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}
    </>
  );
}
