"use client";
// Biggest moves of the global quarter: four categories, a card grid, one share image rendered on demand.
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useData } from "@/lib/data";
import { downloadCard } from "@/lib/delight";
import { date, quarterLabel } from "@/lib/format";
import { useQuarter, useReducedMotion } from "@/lib/state";
import type { FundIndexEntry, QuarterFile, QuarterMove } from "@/lib/types";
import { DataNote, EmptyState, Term, cx } from "../ui";
import { DEFAULT_KIND, MAX, type MovesInitial } from "./initial";
import { KINDS, fileSlug, moveId, type Kind } from "./kinds";
import { MoveCard, MoveCardSkeleton, type FundLite } from "./MoveCard";
import { MoveShareCard } from "./MoveShareCard";

const PREVIEW = 12;
// First-view entrance: the first nine cards, 30–40ms apart and slightly uneven, all started by 275ms.
const ENTER = [0, 35, 75, 105, 140, 175, 205, 240, 275];
const EASE = [0.23, 1, 0.32, 1] as const;

export default function MovesBoard({ initial }: {
  /** the default view, rendered at build time; a slice, so it only stands in until the full files arrive */
  initial?: MovesInitial;
}) {
  const { quarter, meta } = useQuarter();
  const reduced = useReducedMotion();
  const { data: full, loading, error } = useData<QuarterFile>(`quarter/${quarter}.json`);
  const { data: fundList } = useData<FundIndexEntry[]>("funds.json");
  // until the quarter file loads, the build-time slice stands in for its own quarter
  const seed = !full && initial?.q === quarter ? initial : undefined;
  const data: { q: string; moves: Partial<QuarterFile["moves"]> } | undefined = full ?? seed;

  const funds = useMemo(() => new Map((fundList ?? []).map((f) => [f.slug, f])), [fundList]);
  const fundOf = (slug: string): FundLite => {
    const f = funds.get(slug) ?? (fundList ? undefined : initial?.funds[slug]);
    return f ? { name: f.name, initials: f.initials } : { name: slug.replace(/-/g, " "), initials: slug.slice(0, 2).toUpperCase() };
  };
  const filedOf = (slug: string, q: string): string | null =>
    fundList ? (funds.get(slug)?.q[q]?.f ?? null) : q === initial?.q ? (initial.funds[slug]?.filed ?? null) : null;

  // which category; `instant` = switched from the keyboard, so nothing animates
  const [view, setView] = useState<{ kind: Kind; instant: boolean }>({ kind: DEFAULT_KIND, instant: false });
  const kind = view.kind;
  // the slice carries one category only; the others wait for the full file
  const ready = data?.moves[kind] !== undefined;
  const shownQ = data?.q ?? quarter;
  const viewKey = `${shownQ}-${kind}`;

  // "Show more" belongs to one quarter + category; switching either collapses it again.
  const [moreKey, setMoreKey] = useState<string | null>(null);
  const expanded = moreKey === viewKey;

  // The staggered entrance runs once, for the first grid the reader sees.
  const [introKey, setIntroKey] = useState<string | null | undefined>(undefined);
  if (ready && introKey === undefined) setIntroKey(viewKey);
  else if (introKey && ready && introKey !== viewKey) setIntroKey(null);
  // the build-time grid gave way to a skeleton (a saved quarter restored after hydration): its cards get the entrance
  else if (introKey && !ready && seed === undefined && introKey === `${initial?.q}-${DEFAULT_KIND}`) setIntroKey(undefined);
  const intro = !reduced && introKey === viewKey;

  const pick = (k: Kind, instant: boolean) => {
    if (k === kind) return;
    setView({ kind: k, instant });
    setIntroKey(null);
  };

  // ---- share: one off-screen frame, mounted only for the move being exported ----
  const frameRef = useRef<HTMLDivElement>(null);
  const running = useRef<string | null>(null);
  const [sharing, setSharing] = useState<QuarterMove | null>(null);
  useEffect(() => {
    if (!sharing) return;
    const id = moveId(sharing);
    if (running.current === id) return;
    running.current = id;
    const name = `holdings-atlas-${fileSlug(sharing.f)}-${fileSlug(sharing.t ?? sharing.n)}-${shownQ.toLowerCase()}`;
    // wait two frames so the freshly mounted frame is laid out before capture
    requestAnimationFrame(() =>
      requestAnimationFrame(async () => {
        try {
          if (frameRef.current) await downloadCard(frameRef.current, name);
        } catch {
          /* export failed (e.g. blocked download); the page itself is unaffected */
        } finally {
          running.current = null;
          setSharing(null);
        }
      }),
    );
  }, [sharing, shownQ]);

  // the note describes the quarter of the cards on screen (useData keeps the previous quarter while the next loads)
  const info = meta.quarterInfo[shownQ];
  // most recent original filing among tracked funds for this quarter (funds.json `f`)
  const lastFiled = useMemo(() => {
    if (!fundList) return shownQ === initial?.q ? initial.lastFiled : null;
    let max = "";
    for (const f of fundList ?? []) {
      const d = f.q[shownQ]?.f;
      if (d && d > max) max = d;
    }
    return max || null;
  }, [fundList, shownQ, initial]);
  const list = (data?.moves[kind] ?? []).slice(0, MAX);
  const shown = expanded ? list : list.slice(0, PREVIEW);
  const firstQuarter = data && meta.quarters[0] === data.q;
  const k = KINDS.find((x) => x.key === kind)!;

  return (
    <>
      <div className="mb-8 space-y-5">
        <DataNote
          quarter={shownQ}
          extra={
            info ? (
              <>
                <span className="num">{info.filed}</span> of <span className="num">{meta.fundsTracked}</span> funds filed
                {lastFiled && <>, latest on <span className="whitespace-nowrap">{date(lastFiled)}</span></>} ·{" "}
                <Term term="filing deadline">deadline</Term> <span className="whitespace-nowrap">{date(info.deadline)}</span>
              </>
            ) : undefined
          }
        />
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <Segmented value={kind} onPick={pick} instant={view.instant || reduced} />
          {ready && list.length > 0 && (
            <p className="text-[13px] text-muted">
              Top <span className="num">{list.length}</span> by dollar size, across all tracked funds
            </p>
          )}
        </div>
      </div>

      <section id="moves-panel" role="tabpanel" aria-labelledby={`moves-tab-${kind}`} aria-busy={loading && !(seed && ready)}>
        {!ready && error ? (
          <EmptyState title="Couldn't load this quarter">Check your connection and reload the page, or pick another quarter.</EmptyState>
        ) : !data || !ready ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => <MoveCardSkeleton key={i} />)}
          </div>
        ) : (
          <div className="relative">
            <AnimatePresence mode="popLayout" initial={false} custom={view.instant || reduced}>
              <motion.div
                key={viewKey}
                custom={view.instant || reduced}
                variants={FADE}
                initial="hidden"
                animate="shown"
                exit="gone"
              >
                {!list.length ? (
                  <EmptyState title={firstQuarter ? "Nothing to compare yet" : k.empty}>
                    {firstQuarter
                      ? `${quarterLabel(data.q)} is the first quarter on record, so there is no earlier filing to measure moves against. Step forward a quarter to see them.`
                      : "Try another category or quarter."}
                  </EmptyState>
                ) : (
                  <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {shown.map((m, i) => (
                      <li key={moveId(m)} className="min-w-0">
                        <MoveCard
                          m={m}
                          fund={fundOf(m.f)}
                          quarter={data.q}
                          filed={filedOf(m.f, data.q)}
                          busy={!!sharing && moveId(sharing) === moveId(m)}
                          onShare={(x) => !sharing && setSharing(x)}
                          enter={intro && i < ENTER.length ? ENTER[i] : undefined}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        )}

        {ready && list.length > PREVIEW && (
          <div className="mt-8 flex justify-center">
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls="moves-panel"
              onClick={() => {
                setMoreKey(expanded ? null : viewKey);
                setIntroKey(null);
              }}
              className="press inline-flex h-10 items-center rounded-full border border-border px-5 text-[13px] font-medium text-text hover:border-border-strong"
            >
              {expanded ? "Show fewer" : <>Show {list.length - PREVIEW} more</>}
            </button>
          </div>
        )}
      </section>

      <footer className="mt-16 space-y-2 border-t border-border pt-6">
        <p className="text-[12px] leading-relaxed text-muted">
          Ranked by dollars, from each fund&apos;s <Term term="13F">13F</Term> filings: a new position at its reported
          quarter-end value, an exit at its value in the previous filing, and an increase or cut as the shares bought or
          sold valued at the quarter-end price, so a price move alone never counts as buying or selling. Share changes
          are split-adjusted. Stock positions only; <Term term="options">options</Term> are excluded. Index funds and ETFs are
          tagged. Historical data, not investment advice.
        </p>
      </footer>

      {sharing && data && (
        <MoveShareCard
          ref={frameRef}
          m={sharing}
          fund={fundOf(sharing.f)}
          quarter={data.q}
          filed={filedOf(sharing.f, data.q)}
        />
      )}

      <style>{`
        .mv-in{animation:mv-in 280ms var(--ease-out) both;animation-delay:var(--d,0ms)}
        @keyframes mv-in{from{opacity:0;transform:translateY(10px)}}
        @media (prefers-reduced-motion: reduce){.mv-in{animation:none}}
      `}</style>
    </>
  );
}

const FADE = {
  hidden: { opacity: 0 },
  shown: (instant: boolean) => ({ opacity: 1, transition: { duration: instant ? 0 : 0.18, ease: EASE } }),
  gone: (instant: boolean) => ({ opacity: 0, transition: { duration: instant ? 0 : 0.12, ease: EASE } }),
};

function Segmented({ value, onPick, instant }: {
  value: Kind;
  onPick: (k: Kind, instant: boolean) => void;
  instant: boolean;
}) {
  return (
    <div
      role="tablist"
      aria-label="Type of move"
      className="grid w-full grid-cols-2 gap-1 rounded-[14px] border border-border bg-surface p-1 sm:inline-grid sm:w-auto sm:grid-flow-col sm:grid-cols-none sm:rounded-full"
      onKeyDown={(e) => {
        if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
        e.preventDefault();
        const cur = KINDS.findIndex((x) => x.key === value);
        const i = e.key === "Home" ? 0 : e.key === "End" ? KINDS.length - 1 : cur + (e.key === "ArrowRight" ? 1 : -1);
        const next = KINDS[(i + KINDS.length) % KINDS.length].key;
        onPick(next, true);
        document.getElementById(`moves-tab-${next}`)?.focus();
      }}
    >
      {KINDS.map((x) => {
        const on = x.key === value;
        return (
          <button
            key={x.key}
            id={`moves-tab-${x.key}`}
            type="button"
            role="tab"
            aria-selected={on}
            aria-controls="moves-panel"
            tabIndex={on ? 0 : -1}
            // detail === 0: activated with Enter/Space, which should not animate
            onClick={(e) => onPick(x.key, e.detail === 0)}
            className={cx(
              "press relative inline-flex h-10 items-center justify-center gap-2 rounded-[10px] px-4 text-[13px] font-medium sm:rounded-full",
              on ? "text-text" : "text-muted hover:text-text",
            )}
          >
            {on && (
              <motion.span
                layoutId="moves-seg"
                aria-hidden
                className="absolute inset-0 rounded-[10px] border border-border-strong bg-surface-3 sm:rounded-full"
                transition={instant ? { duration: 0 } : { duration: 0.22, ease: EASE }}
              />
            )}
            <span aria-hidden className="relative text-[10px]">{x.glyph}</span>
            <span className="relative lg:hidden">{x.short}</span>
            <span className="relative hidden lg:inline">{x.label}</span>
          </button>
        );
      })}
    </div>
  );
}
