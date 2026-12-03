"use client";
// ⌘K / Ctrl+K and "/" open search; "?" shows shortcuts; ←/→ change quarter.
// Opened many times a day from the keyboard, so it appears instantly: no animation.
import Fuse from "fuse.js";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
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

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
}

export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [help, setHelp] = useState(false);
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState<SearchIndex | null>(null);
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const { step, quarter } = useQuarter();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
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
        setOpen(true);
      } else if (e.key === "?") {
        setHelp((h) => !h);
      } else if (e.key === "ArrowLeft" && !open) {
        step(-1);
      } else if (e.key === "ArrowRight" && !open) {
        step(1);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("atlas:search", onOpen);
    window.addEventListener("atlas:help", () => setHelp(true));
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("atlas:search", onOpen);
    };
  }, [open, step]);

  useEffect(() => {
    if (open) {
      fetchData<SearchIndex>("search.json").then(setIdx).catch(() => {});
      setQ("");
      setSel(0);
      requestAnimationFrame(() => input.current?.focus());
    }
  }, [open]);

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

  const go = (it: Item) => {
    setOpen(false);
    router.push(it.href);
  };

  return (
    <>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-start justify-center bg-black/50 px-4 pt-[12vh]" onMouseDown={() => setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Search funds and stocks"
            className="w-full max-w-[560px] overflow-hidden rounded-[14px] border border-border-strong bg-surface shadow-[0_24px_64px_-24px_rgba(0,0,0,.7)]"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 border-b border-border px-4">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-muted" aria-hidden>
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
                    go(results[sel]);
                  }
                }}
                placeholder="Search a fund, manager or ticker…"
                aria-label="Search"
                aria-controls="cmdk-list"
                aria-activedescendant={results[sel] ? `cmdk-${results[sel].key}` : undefined}
                className="h-14 w-full bg-transparent text-[16px] text-text outline-none placeholder:text-faint"
              />
              <kbd className="num rounded-md border border-border px-1.5 py-0.5 text-[11px] text-muted">esc</kbd>
            </div>
            <ul id="cmdk-list" role="listbox" className="max-h-[50vh] overflow-y-auto p-2">
              {!idx && <li className="px-3 py-6 text-center text-[13px] text-muted">Loading index…</li>}
              {idx && results.length === 0 && <li className="px-3 py-6 text-center text-[13px] text-muted">No matches for “{q}”.</li>}
              {results.map((r, i) => (
                <li
                  key={r.key}
                  id={`cmdk-${r.key}`}
                  role="option"
                  aria-selected={i === sel}
                  onMouseMove={() => setSel(i)}
                  onClick={() => go(r)}
                  className={cx("flex cursor-pointer items-center justify-between gap-4 rounded-[10px] px-3 py-2.5", i === sel && "bg-surface-2")}
                >
                  <div className="min-w-0">
                    <div className={cx("truncate text-[14px] text-text", r.kind === "stock" && "num font-semibold")}>{r.title}</div>
                    <div className="truncate text-[12px] text-muted">{r.sub}</div>
                  </div>
                  <span className="shrink-0 text-[11px] uppercase tracking-[0.06em] text-faint">{r.kind}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {help && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 px-4" onMouseDown={() => setHelp(false)}>
          <div role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" className="w-full max-w-[400px] rounded-[14px] border border-border-strong bg-surface p-6" onMouseDown={(e) => e.stopPropagation()}>
            <h2 className="mb-4 text-[15px] font-semibold">Keyboard shortcuts</h2>
            <dl className="space-y-3 text-[13px]">
              {[
                ["⌘ K  /  Ctrl K", "Search funds and stocks"],
                ["/", "Focus search"],
                ["←  →", `Previous / next quarter (now ${quarterLabel(quarter)})`],
                ["?", "Show this list"],
                ["Esc", "Close"],
              ].map(([k, d]) => (
                <div key={k} className="flex items-center justify-between gap-4">
                  <dt className="text-muted">{d}</dt>
                  <dd>
                    <kbd className="num rounded-md border border-border bg-surface-2 px-2 py-1 text-[12px] text-text">{k}</kbd>
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}
    </>
  );
}
