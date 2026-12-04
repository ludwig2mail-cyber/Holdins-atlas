"use client";
// Guess the fund: an anonymous top-10 portfolio, four answers, one teaching note.
// Streaks persist in localStorage; the round order is seeded once per browser session.
import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { animate, motion } from "motion/react";
import { useData } from "@/lib/data";
import { pct, quarterLabel, STYLE_LABEL } from "@/lib/format";
import { readLS, useReducedMotion, writeLS } from "@/lib/state";
import { burst } from "@/lib/delight";
import type { GameRound } from "@/lib/types";
import { Card, DataNote, EmptyState, Label, PageHeader, Skeleton, StyleTag, Term, cx } from "../ui";
import { buildDeck, mix, pickOptions, type GameFund } from "./deck";

const Treemap = dynamic(() => import("../charts/Treemap"), {
  ssr: false,
  loading: () => <Skeleton className="h-[260px] w-full sm:h-[340px]" />,
});

const SESSION_KEY = "atlas.play.session";
const STATS_KEY = "atlas.play.stats";

interface Stats {
  streak: number;
  best: number;
}
interface Session {
  seed: number;
  pos: number;
}

function readSession(): Session {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (raw) {
      const s = JSON.parse(raw) as Session;
      if (Number.isFinite(s.seed) && Number.isFinite(s.pos)) return s;
    }
  } catch {
    /* private mode: fall through to a fresh seed */
  }
  const fresh = { seed: Math.floor(Math.random() * 2 ** 31), pos: 0 };
  writeSession(fresh);
  return fresh;
}
function writeSession(s: Session) {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(s));
  } catch {
    /* the game still works, it just restarts on reload */
  }
}

/** Phones get a shorter map so the answers start near the first screen. */
const NARROW = "(max-width: 639px)";
function useNarrow() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(NARROW);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(NARROW).matches,
    () => false,
  );
}

function Mark({ ok, size = 12 }: { ok: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {ok ? <path d="M3.5 8.5l3 3 6-7" /> : <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />}
    </svg>
  );
}

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));

export default function GuessGame({ funds, filed, held }: {
  funds: GameFund[];
  filed: Record<string, string>;
  /** stock positions in each round's filing, keyed like `filed` */
  held: Record<string, number>;
}) {
  const { data: allRounds, error: loadError } = useData<GameRound[]>("game.json");
  const reduced = useReducedMotion();
  const narrow = useNarrow();
  const mapHeight = narrow ? 260 : 340;

  const [session, setSession] = useState<Session | null>(null);
  const [stats, setStats] = useState<Stats>({ streak: 0, best: 0 });
  const [choice, setChoice] = useState<string | null>(null);
  /** whether the latest answer came from the keyboard: keyboard actions never animate */
  const [viaKeyboard, setViaKeyboard] = useState(false);

  const streakRef = useRef<HTMLSpanElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const nextRef = useRef<HTMLButtonElement>(null);
  const questionRef = useRef<HTMLHeadingElement>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);

  // Browser-only state (sessionStorage seed, saved streaks) arrives after hydration.
  useEffect(() => {
    setSession(readSession());
    setStats(readLS<Stats>(STATS_KEY, { streak: 0, best: 0 }));
  }, []);

  const bySlug = useMemo(() => new Map(funds.map((f) => [f.slug, f])), [funds]);
  // A one- or two-stock portfolio is not a fair puzzle; everything else (including whole portfolios under 10 names) plays.
  const rounds = useMemo(() => (allRounds ?? []).filter((r) => bySlug.has(r.slug) && r.tiles.length >= 3), [allRounds, bySlug]);

  const current = useMemo(() => {
    if (!session || rounds.length === 0) return null;
    const cycle = Math.floor(session.pos / rounds.length);
    const deck = buildDeck(rounds, mix(session.seed, cycle));
    const round = rounds[deck[session.pos % rounds.length]];
    const answer = bySlug.get(round.slug)!;
    const options = pickOptions(answer, funds, mix(session.seed, session.pos + 7919));
    return { round, answer, options };
  }, [session, rounds, bySlug, funds]);

  const answered = choice !== null;
  const correct = answered && current !== null && choice === current.answer.slug;

  const answer = useCallback(
    (slug: string, keyboard: boolean) => {
      if (!current || choice !== null) return;
      const ok = slug === current.answer.slug;
      const streak = ok ? stats.streak + 1 : 0;
      const next = { streak, best: Math.max(stats.best, streak) };
      setChoice(slug);
      setViaKeyboard(keyboard);
      setStats(next);
      writeLS(STATS_KEY, next);
      // Persist progress now, so a reload after answering moves on instead of replaying a solved round.
      if (session) writeSession({ seed: session.seed, pos: session.pos + 1 });

      const calm = keyboard || reduced;
      if (ok) {
        const el = streakRef.current;
        if (el && !calm) {
          animate(el, { scale: 1.22 }, { duration: 0.08, ease: [0.23, 1, 0.32, 1] }).then(() =>
            animate(el, { scale: 1 }, { type: "spring", bounce: 0.25, duration: 0.35 }),
          );
        }
        if (!calm && streak > 0 && streak % 5 === 0) {
          const r = el?.getBoundingClientRect();
          burst(r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : undefined);
        }
      } else if (!calm) {
        const i = current.options.findIndex((f) => f.slug === slug);
        const btn = optionRefs.current[i];
        if (btn) animate(btn, { x: [0, -4, 4, -4, 3, 0] }, { duration: 0.2, ease: [0.23, 1, 0.32, 1] });
      }
    },
    [current, choice, stats, reduced, session],
  );

  const advance = useCallback(
    (keyboard: boolean) => {
      if (!session) return;
      const s = { seed: session.seed, pos: session.pos + 1 };
      writeSession(s);
      setSession(s);
      setChoice(null);
      // Keep keyboard users in the flow: focus returns to the question, one Tab from the answers.
      if (keyboard) requestAnimationFrame(() => questionRef.current?.focus());
    },
    [session],
  );

  // Keys: 1–4 answer, Enter moves on once answered.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target) || !current) return;
      if (!answered && /^[1-4]$/.test(e.key)) {
        const f = current.options[Number(e.key) - 1];
        if (f) {
          e.preventDefault();
          answer(f.slug, true);
        }
        return;
      }
      if (answered && e.key === "Enter") {
        const t = e.target as HTMLElement | null;
        // Links keep their own Enter; the Next button handles its own click.
        if (t?.closest("a") || t === nextRef.current) return;
        e.preventDefault();
        advance(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [answered, current, answer, advance]);

  // On a phone the verdict lands below the fold: bring it into view (no smooth scroll for keyboard or reduced motion).
  useEffect(() => {
    if (!answered) return;
    const el = feedbackRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.bottom > window.innerHeight) el.scrollIntoView({ block: "nearest", behavior: viaKeyboard || reduced ? "auto" : "smooth" });
  }, [answered, viaKeyboard, reduced]);

  const ready = current !== null;
  const top10 = current ? current.round.tiles.reduce((s, t) => s + t.w, 0) : 0;
  const tileCount = current?.round.tiles.length ?? 10;
  /** every position is on the map (fewer than 10, or exactly 10 in the filing): the whole stock portfolio */
  const whole = current !== null && (tileCount < 10 || (held[`${current.round.slug}|${current.round.q}`] ?? Infinity) <= tileCount);
  const largest = current ? Math.max(...current.round.tiles.map((t) => t.w)) : 0;

  return (
    <div className="page-enter">
      <PageHeader
        eyebrow={<Label>Mini-game</Label>}
        title="Guess the fund"
        sub={
          <>
            A real top-10 portfolio from a <Term term="13F">13F</Term> filing, with the owner&apos;s name hidden. Whose is it? The tickers
            are the clues; the style tags on each answer teach you what to look for.
          </>
        }
        right={
          <div className="flex gap-8">
            <div>
              <Label>Streak</Label>
              <span ref={streakRef} className="fig mt-2 inline-block origin-left text-[22px] font-medium leading-none tracking-[-0.02em] text-text sm:text-[28px]">
                {stats.streak}
              </span>
            </div>
            <div>
              <Label>Best</Label>
              <div className="fig mt-2 text-[22px] font-medium leading-none tracking-[-0.02em] text-muted sm:text-[28px]">{stats.best}</div>
            </div>
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card as="section" aria-label="Mystery portfolio" className="flex min-w-0 flex-col p-5 sm:p-6 lg:self-start">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <div>
              <Label>{whole ? `All ${tileCount} holdings` : "Top 10 holdings"}</Label>
              <div className="fig mt-2 text-[22px] font-medium leading-none tracking-[-0.02em] text-text">
                {ready ? quarterLabel(current.round.q) : <Skeleton className="h-[22px] w-24" />}
              </div>
            </div>
            <div className="text-right">
              {/* A whole portfolio is trivially 100% of itself, so show its largest bet instead. */}
              <Label>{whole ? "Largest position" : <Term term="top-10 weight">Top-10 weight</Term>}</Label>
              <div className="fig mt-2 text-[22px] font-medium leading-none tracking-[-0.02em] text-text">
                {ready ? (whole ? pct(largest) : top10 >= 0.9995 ? ">99.9%" : pct(top10)) : <Skeleton className="ml-auto h-[22px] w-14" />}
              </div>
            </div>
          </div>
          {ready ? (
            <Treemap
              tiles={current.round.tiles}
              anonymous
              linkStocks={false}
              height={mapHeight}
              ariaLabel={`Mystery ${whole ? "" : "top-10 "}portfolio for ${quarterLabel(current.round.q)}: ${current.round.tiles
                .map((t) => `${t.t ?? t.n} ${pct(t.w)}`)
                .join(", ")}`}
            />
          ) : loadError && !allRounds ? (
            <EmptyState title="The portfolios didn't load">Check your connection and reload the page to play.</EmptyState>
          ) : (
            <Skeleton className="h-[260px] w-full sm:h-[340px]" />
          )}
          {ready && (
            // On a phone the small tiles have no room for a label, so the clues are also listed as a ranked key.
            <ol aria-hidden className="num mt-4 grid grid-cols-2 gap-x-6 gap-y-1 text-[12px] leading-5 sm:hidden">
              {[...current.round.tiles]
                .sort((a, b) => b.w - a.w)
                .map((t, i) => (
                  <li key={`${t.t ?? t.n}-${i}`} className="flex min-w-0 items-baseline gap-2">
                    <span className="w-4 shrink-0 text-right text-faint">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate font-medium text-text" title={t.n}>
                      {t.t ?? t.n}
                    </span>
                    <span className="shrink-0 text-muted">{pct(t.w)}</span>
                  </li>
                ))}
            </ol>
          )}
          <div className="mt-5">
            {ready && (
              <DataNote
                quarter={current.round.q}
                filed={filed[`${current.round.slug}|${current.round.q}`]}
                extra="tile size = share of the reported stock portfolio"
              />
            )}
          </div>
        </Card>

        <section aria-labelledby="play-q" className="flex min-w-0 flex-col">
          <h2 id="play-q" ref={questionRef} tabIndex={-1} className="text-[17px] font-semibold tracking-[-0.01em] text-text">
            Whose portfolio is this?
          </h2>
          <p className="mt-1 text-[13px] text-muted">
            Pick one<span className="hidden sm:inline">, or press 1–4</span>.
          </p>

          <div role="group" aria-label="Answers" className="mt-4 grid gap-2">
            {!ready
              ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[68px]" />)
              : current.options.map((f, i) => {
                  const isAnswer = f.slug === current.answer.slug;
                  const isChoice = f.slug === choice;
                  const state = !answered ? "idle" : isAnswer ? "right" : isChoice ? "wrong" : "dim";
                  return (
                    <button
                      key={`${session?.pos}-${f.slug}`}
                      ref={(el) => {
                        optionRefs.current[i] = el;
                      }}
                      type="button"
                      aria-disabled={answered}
                      onClick={(e) => answer(f.slug, e.detail === 0)}
                      className={cx(
                        "flex min-h-[68px] w-full items-center gap-3 rounded-[12px] border px-4 py-3 text-left transition-[background-color,border-color,opacity] duration-200",
                        state === "idle" && "press border-border bg-surface hover:border-border-strong hover:bg-surface-2",
                        state === "right" && "border-buy/40 bg-buy-soft",
                        state === "wrong" && "border-sell/40 bg-sell-soft",
                        state === "dim" && "border-border bg-surface opacity-60",
                        answered && "cursor-default",
                      )}
                    >
                      <span
                        aria-hidden
                        className={cx(
                          "num hidden h-6 w-6 shrink-0 items-center justify-center rounded-[6px] border text-[12px] sm:inline-flex",
                          state === "right" ? "border-buy/40 text-buy" : state === "wrong" ? "border-sell/40 text-sell" : "border-border text-muted",
                        )}
                      >
                        {state === "right" ? <Mark ok /> : state === "wrong" ? <Mark ok={false} /> : i + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-medium text-text">{f.name}</span>
                        <span className="block truncate text-[12px] text-muted">{f.manager}</span>
                      </span>
                      {state === "right" && (
                        <span className="text-buy sm:hidden">
                          <Mark ok size={14} />
                        </span>
                      )}
                      {state === "wrong" && (
                        <span className="text-sell sm:hidden">
                          <Mark ok={false} size={14} />
                        </span>
                      )}
                      {state === "right" && <span className="sr-only">Correct answer</span>}
                      {state === "wrong" && <span className="sr-only">Your pick, incorrect</span>}
                      <StyleTag style={f.style} className="shrink-0" />
                    </button>
                  );
                })}
          </div>

          <div ref={feedbackRef} aria-live="polite" className="mt-6 scroll-mb-6 lg:min-h-[164px]">
            {answered && current && (
              <motion.div
                key={session?.pos}
                initial={viaKeyboard || reduced ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
              >
                <p className={cx("inline-flex items-center gap-1.5 text-[13px] font-semibold", correct ? "text-buy" : "text-sell")}>
                  <Mark ok={correct} />
                  {correct ? "Correct" : "Not quite"}
                </p>
                <p className="mt-2 text-[17px] font-semibold leading-snug tracking-[-0.01em] text-text">
                  {correct ? "It's" : "It was"} {current.answer.name}
                  <span className="font-normal text-muted">
                    , <span className="whitespace-nowrap">{quarterLabel(current.round.q)}</span>
                  </span>
                </p>
                <p className="mt-2 text-[13px] leading-relaxed text-muted">
                  <span className="font-medium text-text">{STYLE_LABEL[current.answer.style]}</span> · {current.answer.manager}.{" "}
                  {current.answer.description}
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button
                    ref={nextRef}
                    type="button"
                    onClick={(e) => advance(e.detail === 0)}
                    className="press inline-flex h-10 items-center gap-2 rounded-full bg-accent px-4 text-[14px] font-medium text-on-accent hover:brightness-110"
                  >
                    Next portfolio
                    <span aria-hidden className="hidden text-[12px] opacity-70 sm:inline">
                      ↵
                    </span>
                  </button>
                  <Link
                    href={`/fund/${current.answer.slug}/`}
                    className="inline-flex h-10 items-center px-1 text-[13px] font-medium text-muted hover:text-text hover:underline hover:underline-offset-4"
                  >
                    See their portfolio →
                  </Link>
                </div>
              </motion.div>
            )}
          </div>
        </section>
      </div>

      <p className="mt-10 text-[12px] text-muted">
        {rounds.length > 0 ? (
          <>
            Round <span className="num">{(session?.pos ?? 0) + 1}</span> · <span className="num">{rounds.length}</span> portfolios from{" "}
            <span className="num">{new Set(rounds.map((r) => r.slug)).size}</span> funds,
            shuffled for this browser session so funds don&apos;t repeat quickly. Streaks are saved in this browser only.
          </>
        ) : (
          loadError ? "" : "Loading portfolios…"
        )}
      </p>
    </div>
  );
}
