"use client";
// Scorecard-only glossary tooltips. Looks and behaves exactly like ui.tsx's <Term>, but with explanations that
// belong to the copycat method (ui.tsx's GLOSSARY is shared and stays untouched).
import { useId, useLayoutEffect, useRef, useState } from "react";
import { COVERAGE_MIN, SCORABLE_MIN } from "./util";

const p = (v: number) => `${Math.round(v * 100)}%`;

export const SCORE_GLOSSARY = {
  "price coverage": `For each filing, the share of its top-10 value that had a market price on the day the copy would have bought it, averaged over all filings. Below ${p(COVERAGE_MIN)} on a given day, the copy holds cash until the next filing.`,
  "not scored": `Fewer than ${p(SCORABLE_MIN)} of this fund's filings had at least ${p(COVERAGE_MIN)} of their top-10 value priced on the copy date, so any result would mostly measure missing prices, not the fund.`,
  "in cash": `Filings whose top 10 was less than ${p(COVERAGE_MIN)} priced on the copy date. The copy holds cash (no return) until the next filing, and those periods are left out of the hit rate.`,
} as const;
export type ScoreTermKey = keyof typeof SCORE_GLOSSARY;

export function ScoreTerm({ term, children }: { term: ScoreTermKey; children?: React.ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [instant, setInstant] = useState(false); // opened from the keyboard: appear without a fade
  const [shift, setShift] = useState(0);
  const tip = useRef<HTMLSpanElement>(null);
  // Keep the tooltip inside the viewport (phones): nudge it sideways after it opens.
  useLayoutEffect(() => {
    if (!open || !tip.current) return setShift(0);
    const r = tip.current.getBoundingClientRect();
    const w = document.documentElement.clientWidth;
    setShift(r.left < 8 ? 8 - r.left : r.right > w - 8 ? w - 8 - r.right : 0);
  }, [open]);
  return (
    <span
      className="relative inline-block"
      onMouseEnter={() => {
        setInstant(false);
        setOpen(true);
      }}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-describedby={open ? id : undefined}
        onFocus={(e) => {
          setInstant(e.currentTarget.matches(":focus-visible"));
          setOpen(true);
        }}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          e.stopPropagation(); // inside clickable rows: explain, do not select
          setOpen((o) => !o);
        }}
        className="cursor-help underline decoration-dotted [text-transform:inherit] decoration-faint underline-offset-[3px]"
      >
        {children ?? term}
      </button>
      {open && (
        <span
          ref={tip}
          role="tooltip"
          id={id}
          style={{ transform: `translateX(calc(-50% + ${shift}px))` }}
          className={`pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 w-64 max-w-[calc(100vw-16px)] origin-bottom rounded-[10px] border border-border-strong bg-surface-2 px-3 py-2 text-left text-[12px] font-normal normal-case leading-[1.45] tracking-normal text-text shadow-[var(--shadow-lift)] ${instant ? "" : "transition-opacity duration-150 ease-[var(--ease-out)] starting:opacity-0"}`}
        >
          {SCORE_GLOSSARY[term]}
        </span>
      )}
    </span>
  );
}
