"use client";
// A searchable fund select: a button that opens a small listbox with a filter input.
// Keyboard: type to filter, ↑/↓ to move, Enter to pick, Esc to close.
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "@/lib/state";
import { FundAvatar, cx } from "../ui";
import type { PickerFund } from "./compute";
import { Swatch } from "./palette";

export function FundPicker({ funds, value, slot, taken, onPick, onRemove, placeholder }: {
  funds: PickerFund[];
  value: string | null;
  slot: number;
  /** slugs already picked in other slots */
  taken: string[];
  onPick: (slug: string) => void;
  onRemove?: () => void;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const reduced = useReducedMotion();
  const current = funds.find((f) => f.slug === value) ?? null;

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const hits = q ? funds.filter((f) => f.name.toLowerCase().includes(q) || f.manager.toLowerCase().includes(q) || f.slug.includes(q)) : funds;
    return hits.filter((f) => f.slug !== value);
  }, [funds, query, value]);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onDown = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  function openMenu() {
    setQuery("");
    setActive(0);
    setOpen(true);
  }
  function close(refocus = true) {
    setOpen(false);
    if (refocus) button.current?.focus();
  }
  function choose(slug: string) {
    if (taken.includes(slug)) return;
    onPick(slug);
    close();
  }
  function onKey(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(list.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const f = list[active];
      if (f) choose(f.slug);
    }
  }

  useEffect(() => {
    if (!open) return;
    document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, open, listId]);

  return (
    <div
      ref={root}
      className="relative min-w-0 flex-1 md:max-w-[320px]"
      onBlur={(e) => {
        // Tab (or any focus move) out of the picker closes it, so a stale popover never lingers
        if (open && !root.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <div className="flex items-stretch">
        <button
          ref={button}
          type="button"
          onClick={() => (open ? close(false) : openMenu())}
          aria-haspopup="listbox"
          aria-expanded={open}
          className={cx(
            "press flex h-14 w-full min-w-0 items-center gap-3 rounded-[14px] border bg-surface px-3 text-left",
            open ? "border-border-strong" : "border-border hover:border-border-strong",
            onRemove && "pr-12",
          )}
        >
          {current ? (
            <>
              <Swatch i={slot} />
              <FundAvatar initials={current.initials} size={32} />
              <span className="min-w-0 flex-1">
                {/* the name comes from the visible text (voice control matches what is on screen); the hidden
                    parts only add the separators and the slot */}
                <span className="block truncate text-[14px] font-medium text-text">{current.name}</span>
                {current.manager && <span className="sr-only">, </span>}
                <span className="block truncate text-[12px] text-muted">{current.manager}</span>
                <span className="sr-only">. Fund {slot + 1}, change fund</span>
              </span>
            </>
          ) : (
            <span className="flex flex-1 items-center gap-2 text-[14px] text-muted">
              <span aria-hidden className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] border border-dashed border-border-strong text-[16px]">+</span>
              {placeholder ?? "Add a fund"}
            </span>
          )}
          <svg aria-hidden width="12" height="12" viewBox="0 0 12 12" className={cx("shrink-0 text-muted", onRemove && "hidden")}>
            <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Remove ${current?.name ?? "fund"} from the comparison`}
            className="press absolute right-1.5 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-text"
          >
            <svg aria-hidden width="12" height="12" viewBox="0 0 12 12"><path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
          </button>
        )}
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            key="menu"
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0, transition: { duration: reduced ? 0.12 : 0.16, ease: [0.23, 1, 0.32, 1] } }}
            exit={{ opacity: 0, transition: { duration: 0.1, ease: [0.23, 1, 0.32, 1] } }}
            style={{ transformOrigin: "top left" }}
            className="absolute left-0 right-0 top-[calc(100%+6px)] z-40 overflow-hidden rounded-[14px] border border-border-strong bg-surface-2 shadow-[var(--shadow-lift)]"
          >
            <div className="border-b border-border p-2">
              <input
                ref={input}
                type="text"
                role="combobox"
                aria-expanded="true"
                aria-controls={listId}
                aria-autocomplete="list"
                aria-activedescendant={list[active] ? `${listId}-${active}` : undefined}
                aria-label="Search funds by name or manager"
                placeholder="Search funds or managers"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActive(0);
                }}
                onKeyDown={onKey}
                className="h-10 w-full rounded-[10px] bg-surface px-3 text-[16px] text-text placeholder:text-muted focus:outline-none sm:text-[14px]"
              />
            </div>
            <ul
              id={listId}
              role="listbox"
              aria-label="Funds"
              // keep focus in the search box while clicking an option, so blur doesn't close the menu first
              onMouseDown={(e) => e.preventDefault()}
              className="max-h-[300px] overflow-y-auto py-1"
            >
              {list.length === 0 && <li className="px-4 py-6 text-center text-[13px] text-muted">No fund matches &ldquo;{query}&rdquo;</li>}
              {list.map((f, i) => {
                const off = taken.includes(f.slug);
                return (
                  <li
                    key={f.slug}
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={i === active}
                    aria-disabled={off}
                    onPointerEnter={() => setActive(i)}
                    onClick={() => choose(f.slug)}
                    className={cx(
                      "mx-1 flex cursor-pointer items-center gap-3 rounded-[10px] px-3 py-2",
                      i === active && !off && "bg-surface-3",
                      off && "cursor-not-allowed opacity-50",
                    )}
                  >
                    <FundAvatar initials={f.initials} size={28} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-text">{f.name}</span>
                      <span className="block truncate text-[12px] text-muted">{f.manager}</span>
                    </span>
                    {off && <span className="text-[11px] text-muted">Selected</span>}
                  </li>
                );
              })}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
