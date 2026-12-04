"use client";
// Small shared building blocks. Pages compose these; they never restyle them.
import Link from "next/link";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { animate, useInView } from "motion/react";
import type { ChangeType, Style } from "@/lib/types";
import { STYLE_LABEL, date, quarterLabel } from "@/lib/format";
import { toggleWatch, useReducedMotion, useWatchlist } from "@/lib/state";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function Card({ className, children, as: As = "div", ...rest }: { className?: string; children: React.ReactNode; as?: "div" | "section" | "article" } & React.HTMLAttributes<HTMLElement>) {
  return (
    <As className={cx("rounded-[14px] border border-border bg-surface", className)} {...rest}>
      {children}
    </As>
  );
}

export function SectionHeading({ title, sub, right, id }: { title: string; sub?: React.ReactNode; right?: React.ReactNode; id?: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
      <div>
        <h2 id={id} className="text-[17px] font-semibold tracking-[-0.01em] text-text">{title}</h2>
        {sub && <div className="mt-1 text-[13px] text-muted">{sub}</div>}
      </div>
      {right}
    </div>
  );
}

export function Label({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cx("text-[12px] font-medium uppercase tracking-[0.06em] text-muted", className)}>{children}</div>;
}

export function Stat({ label, value, sub, className }: { label: React.ReactNode; value: React.ReactNode; sub?: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <Label>{label}</Label>
      <div className="fig mt-2 text-[28px] font-medium leading-none tracking-[-0.02em] text-text">{value}</div>
      {sub && <div className="mt-2 text-[12px] text-muted">{sub}</div>}
    </div>
  );
}

// ---- change chips: colour + icon + word, never colour alone ----
const CHIP: Record<ChangeType, { label: string; icon: string; cls: string }> = {
  NEW: { label: "New", icon: "✦", cls: "bg-accent-soft text-accent" },
  ADD: { label: "Add", icon: "▲", cls: "bg-buy-soft text-buy" },
  TRIM: { label: "Trim", icon: "▼", cls: "bg-sell-soft text-sell" },
  EXIT: { label: "Exit", icon: "✕", cls: "bg-sell-soft text-sell" },
  HOLD: { label: "Hold", icon: "•", cls: "bg-surface-3 text-muted" },
};
export function ChangeChip({ c, className }: { c: ChangeType | null | undefined; className?: string }) {
  if (!c) return null;
  const x = CHIP[c];
  return (
    <span className={cx("inline-flex h-[22px] items-center gap-1 rounded-full px-2 text-[11px] font-semibold uppercase tracking-[0.04em]", x.cls, className)}>
      <span aria-hidden className="text-[9px]">{x.icon}</span>
      {x.label}
    </span>
  );
}

export function StyleTag({ style, className }: { style: Style; className?: string }) {
  return (
    <span className={cx("inline-flex h-[22px] items-center rounded-full border border-border px-2 text-[11px] font-medium text-muted", className)}>
      {STYLE_LABEL[style]}
    </span>
  );
}

export function FundAvatar({ initials, size = 36, className }: { initials: string; size?: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cx("inline-flex shrink-0 items-center justify-center rounded-[10px] border border-border bg-surface-2 font-semibold text-text", className)}
      style={{ width: size, height: size, fontSize: size * 0.36 }}
    >
      {initials}
    </span>
  );
}

export function Skeleton({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <div aria-hidden className={cx("skeleton", className)} style={style} />;
}

/**
 * Shows the final value from the first (server) render, so an on-screen figure is painted at once.
 * Only a counter that is below/above the viewport at mount counts up, once, when it scrolls into view.
 */
export function CountUp({ value, format, className }: { value: number; format: (v: number) => string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });
  const reduced = useReducedMotion();
  // armed: off-screen at mount, so it may count up later. Never armed for one already on screen.
  const [armed, setArmed] = useState(false);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    // Layout is only known after mount; it is off-screen, so the swap to 0 is never seen.
    if (r.bottom <= 0 || r.top >= window.innerHeight) setArmed(true);
  }, []);
  useEffect(() => {
    if (!armed || !inView || reduced) return;
    const ctl = animate(0, value, { duration: 1.1, ease: [0.23, 1, 0.32, 1], onUpdate: setShown, onComplete: () => setArmed(false) });
    return () => ctl.stop();
  }, [armed, inView, value, reduced]);
  return (
    // a display figure (the home counters, 28px+): sans with tabular digits, like every other headline number
    <span ref={ref} className={cx("fig inline-grid", className)}>
      {/* both layers share one grid cell: the invisible final value reserves the width, so nothing shifts while counting */}
      <span className="invisible [grid-area:1/1]" aria-hidden>{format(value)}</span>
      <span className="[grid-area:1/1]" aria-hidden>{format(armed && !reduced ? shown : value)}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}

// ---- plain-English glossary tooltips ----
export const GLOSSARY: Record<string, string> = {
  "13F": "A quarterly SEC report that big US investment managers file, listing the US stocks and options they owned at quarter end.",
  turnover: "How much of the portfolio was bought or sold this quarter: the smaller of buys and sells, divided by its average size.",
  drawdown: "The largest drop from a previous peak to a later low, before a new high.",
  CAGR: "Compound annual growth rate: the steady yearly return that would get you from the start value to the end value.",
  volatility: "How much returns swing around, annualised. Higher means a bumpier ride.",
  "hit rate": "The share of holding periods (filing to filing) in which the copycat beat SPY.",
  "top-10 weight": "How much of the reported portfolio sits in its ten largest positions. Higher means more concentrated.",
  consensus: "Stocks that several tracked funds bought (new position or added shares) in the same quarter.",
  options: "Listed puts and calls. 13F reports the value of the underlying shares, so they are shown separately and never counted in stock weights.",
  SPY: "The SPDR S&P 500 ETF, used as the benchmark for the whole US large-cap market.",
  "filing deadline": "Managers have 45 days after each quarter ends to file their 13F (the next business day when that falls on a weekend or holiday), so the data is always at least a few weeks old.",
};

export function Term({ term, children }: { term: keyof typeof GLOSSARY | string; children?: React.ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [shift, setShift] = useState(0);
  const tip = useRef<HTMLSpanElement>(null);
  // Keep the tooltip inside the viewport (phones): nudge it sideways after it opens.
  useLayoutEffect(() => {
    if (!open || !tip.current) return setShift(0);
    const r = tip.current.getBoundingClientRect();
    const w = document.documentElement.clientWidth;
    setShift(r.left < 8 ? 8 - r.left : r.right > w - 8 ? w - 8 - r.right : 0);
  }, [open]);
  const text = GLOSSARY[term];
  if (!text) return <>{children ?? term}</>;
  return (
    <span className="relative inline-block" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        aria-describedby={open ? id : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen((o) => !o)}
        className="cursor-help underline decoration-dotted decoration-faint underline-offset-[3px] [text-transform:inherit]"
      >
        {children ?? term}
      </button>
      {/* rendered only while open, so a closed tooltip never widens the page; enters via @starting-style, exits instantly */}
      {open && (
        <span
          ref={tip}
          role="tooltip"
          id={id}
          style={{ transform: `translateX(calc(-50% + ${shift}px))` }}
          className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 w-64 max-w-[calc(100vw-16px)] origin-bottom rounded-[10px] border border-border-strong bg-surface-2 px-3 py-2 text-left text-[12px] font-normal normal-case leading-[1.45] tracking-normal text-text shadow-[var(--shadow-lift)] transition-opacity duration-150 ease-[var(--ease-out)] starting:opacity-0"
        >
          {text}
        </span>
      )}
    </span>
  );
}

export function StarButton({ kind, id, label }: { kind: "funds" | "stocks"; id: string; label: string }) {
  const wl = useWatchlist();
  const on = wl[kind].includes(id);
  return (
    <button
      type="button"
      onClick={() => toggleWatch(kind, id)}
      aria-pressed={on}
      // starts with the visible word, so voice control ("click Watch") finds it; aria-pressed carries the state
      aria-label={on ? `Watching ${label}` : `Watch ${label}`}
      className={cx(
        "press inline-flex h-10 items-center gap-2 rounded-full border px-3.5 text-[13px] font-medium",
        on ? "border-accent/40 bg-accent-soft text-accent" : "border-border text-muted hover:border-border-strong hover:text-text",
      )}
    >
      <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
        <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.8z" strokeLinejoin="round" />
      </svg>
      {on ? "Watching" : "Watch"}
    </button>
  );
}

/** A thin horizontal bar for inline magnitudes in tables. */
export function InlineBar({ value, max, tone = "accent", className }: { value: number; max: number; tone?: "accent" | "buy" | "sell" | "muted"; className?: string }) {
  const w = max > 0 ? Math.max(2, Math.min(100, (Math.abs(value) / max) * 100)) : 0;
  const bg = { accent: "bg-accent", buy: "bg-buy", sell: "bg-sell", muted: "bg-faint" }[tone];
  return (
    <span aria-hidden className={cx("block h-[6px] w-full overflow-hidden rounded-full bg-surface-3", className)}>
      <span className={cx("block h-full rounded-full", bg)} style={{ width: `${w}%` }} />
    </span>
  );
}

export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[14px] border border-dashed border-border px-6 py-12 text-center">
      <div className="text-[15px] font-medium text-text">{title}</div>
      {children && <div className="mt-2 max-w-md text-[13px] text-muted">{children}</div>}
    </div>
  );
}

/** Every page shows the quarter and filing dates its data comes from. */
export function DataNote({ quarter, filed, extra }: { quarter: string; filed?: string | null; extra?: React.ReactNode }) {
  return (
    <p className="text-[12px] text-muted">
      Data for {quarterLabel(quarter)} (quarter ended {date(periodEndOf(quarter))})
      {filed ? <> · filed {date(filed)}</> : null}
      {extra ? <> · {extra}</> : null} · Source: SEC Form <Term term="13F">13F</Term>
    </p>
  );
}

export function periodEndOf(q: string) {
  const y = q.slice(0, 4);
  return { "1": `${y}-03-31`, "2": `${y}-06-30`, "3": `${y}-09-30`, "4": `${y}-12-31` }[q.slice(-1)]!;
}

export function PageHeader({ eyebrow, title, sub, right }: { eyebrow?: React.ReactNode; title: React.ReactNode; sub?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <header className="mb-10 flex flex-wrap items-end justify-between gap-6">
      <div className="max-w-2xl">
        {eyebrow && <div className="mb-3">{eyebrow}</div>}
        <h1 className="text-[32px] font-semibold leading-[1.1] tracking-[-0.025em] text-text sm:text-[40px]">{title}</h1>
        {sub && <p className="mt-3 text-[15px] leading-relaxed text-muted">{sub}</p>}
      </div>
      {right}
    </header>
  );
}

export function TickerLink({ s, t, n, className }: { s: string | null; t: string | null; n: string; className?: string }) {
  const body = (
    <span className={cx("flex min-w-0 items-baseline gap-2", className)}>
      {t && <span className="num shrink-0 font-semibold text-text">{t}</span>}
      {/* a name that is just the ticker again ('SLM SLM') adds nothing */}
      {(!t || n !== t) && <span className={cx("min-w-0 truncate", t ? "text-muted" : "text-text")}>{n}</span>}
    </span>
  );
  return s ? (
    <Link href={`/stock/${s}/`} className="-my-2.5 block min-w-0 rounded py-2.5 hover:underline hover:decoration-border-strong hover:underline-offset-4">
      {body}
    </Link>
  ) : (
    body
  );
}
