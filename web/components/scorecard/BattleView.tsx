"use client";
// Head-to-head: two copycats race each other (and SPY) from the same day and the same $10,000.
import dynamic from "next/dynamic";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState, useSyncExternalStore } from "react";
import { useData } from "@/lib/data";
import { useReducedMotion, useTheme } from "@/lib/state";
import type { Fund, Metrics, ScoreRow } from "@/lib/types";
import { SERIES_HEX } from "../compare/palette";
import { Card, EmptyState, FundAvatar, Skeleton, Term, cx } from "../ui";
import { FundSelect, HonestyNote, MethodToggle, setMethod, useMethod } from "./controls";
import { ScoreTerm } from "./ScoreTerm";
import { METHOD_LABEL, START_CASH, alignMatchup, bestByCagr, curveOf, dollars, flatWeeks, isScored, fixedPct as pct, multiple, reasonText, shortOfPrices, type Matchup, type Method } from "./util";

const RaceChart = dynamic(() => import("./RaceChart"), {
  ssr: false,
  loading: () => <Skeleton className="mt-[50px] h-[300px] w-full sm:h-[380px]" />,
});

// The comparison slots shared with Compare: the race lines, end labels and swatches all use these, and the light
// orange clears 3:1 on white (charts/EChart's light #f47230 is 2.9:1).
const SWATCH = SERIES_HEX;

/** The opening pair: two scored funds when possible (an unscored fund can still be picked by hand or by link). */
function defaults(rows: ScoreRow[]): [string, string] {
  const pool = rows.filter(isScored).length >= 2 ? rows.filter(isScored) : rows;
  const has = (s: string) => pool.some((r) => r.slug === s);
  const best = bestByCagr(pool, "equal")?.slug ?? pool[0]?.slug ?? "";
  const a = has("berkshire-hathaway") ? "berkshire-hathaway" : best;
  const b = has("pershing-square") && a !== "pershing-square" ? "pershing-square" : pool.find((r) => r.slug !== a)?.slug ?? a;
  return [a, b];
}

const noSubscribe = () => () => {};

/** The pair a `?a=…&b=…` link asks for (unknown slugs fall back to the defaults), or null when it names none. */
function pairFromQuery(search: string, rows: ScoreRow[]): [string, string] | null {
  const q = new URLSearchParams(search);
  const ok = (s: string | null) => !!s && rows.some((r) => r.slug === s);
  const qa = q.get("a"), qb = q.get("b");
  if (!ok(qa) && !ok(qb)) return null;
  const [da, db] = defaults(rows);
  const na = ok(qa) ? qa! : da;
  let nb = ok(qb) && qb !== na ? qb! : db;
  if (nb === na) nb = bestByCagr(rows.filter((r) => r.slug !== na), "equal")?.slug ?? nb;
  return [na, nb];
}

/** Shown above a race whose curve exists although a side is unscored (not the case in today's export): no winner is declared. */
function UnscoredNote({ rows }: { rows: ScoreRow[] }) {
  return (
    <div className="rounded-[12px] border border-border bg-surface-2 px-4 py-3 text-[13px] leading-relaxed text-muted">
      {rows.map((r) => (
        <p key={r.slug}>
          <span className="font-medium text-text">{r.name}</span> is{" "}
          {shortOfPrices(r) ? <ScoreTerm term="not scored">not scored</ScoreTerm> : "not scored"}.{" "}
          {reasonText(r.reason)}
        </p>
      ))}
      <p className="mt-1">The race below is shown for interest only. No winner is declared on data this incomplete.</p>
    </div>
  );
}

type Side = { key: "a" | "b" | "spy"; name: string; color: string; final: number; cagr: number; mdd: number; slug?: string; initials?: string };

function Result({ mu, sides, fair, cash, approx }: { mu: Matchup; sides: Side[]; fair: boolean; cash: string | null; approx: string | null }) {
  const [x, y, spy] = sides;
  const win = x.final >= y.final ? x : y;
  const lose = win === x ? y : x;
  const beat = [x, y].filter((s) => s.final > spy.final);
  const spyLine =
    beat.length === 2 ? "Both copies beat SPY over this stretch." :
    beat.length === 1 ? `Only ${beat[0].name} beat SPY over this stretch.` :
    "Neither copy beat SPY over this stretch.";
  return (
    <Card className="p-5 sm:p-6">
      {!fair ? (
        <div>
          <div className="text-[12px] font-medium uppercase tracking-[0.06em] text-muted">Race finished</div>
          <div className="mt-1 text-[24px] font-semibold tracking-[-0.02em] text-text sm:text-[28px]">No winner declared</div>
          <p className="mt-2 max-w-2xl text-[13px] text-muted">
            At least one of these funds is not scored, so too few of its largest holdings had a price for the result to mean much.
          </p>
        </div>
      ) : (
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <div className="flex min-w-0 items-center gap-4">
          <FundAvatar initials={win.initials ?? ""} size={48} />
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[12px] font-medium uppercase tracking-[0.06em] text-muted">
              <span aria-hidden className="h-[3px] w-3.5 rounded-full" style={{ background: win.color }} />
              Winner
            </div>
            {/* wraps, never truncates: on a phone "Scion Asset Mana…" hid the answer the race was run for */}
            <div className="mt-1 text-balance text-[24px] font-semibold leading-tight tracking-[-0.02em] text-text sm:text-[28px]">{win.name}</div>
          </div>
        </div>
        <div className="sm:ml-auto sm:text-right">
          <div className="fig text-[28px] font-medium leading-none tracking-[-0.02em] text-text sm:text-[32px]">{multiple(win.final)}</div>
          <div className="mt-2 text-[13px] text-muted">
            <span className="num">{pct(win.cagr)}</span> <Term term="CAGR">CAGR</Term> · beat {lose.name} by{" "}
            <span className="text-text tabular-nums">{dollars((win.final - lose.final) * START_CASH)}</span>
          </div>
        </div>
      </div>
      )}

      <div className="mt-6 grid gap-px overflow-hidden rounded-[12px] border border-border bg-border sm:grid-cols-3">
        {sides.map((s) => (
          <div key={s.key} className={cx("min-w-0 px-4 py-4 sm:px-5", fair && s === win ? "bg-surface-2" : "bg-surface")}>
            <div className="flex min-w-0 items-center gap-2 text-[12px] text-muted">
              <span aria-hidden className={cx("h-[3px] w-3 shrink-0 rounded-full", s.key === "spy" && "opacity-70")} style={{ background: s.color }} />
              <span className="truncate">{s.name}</span>
            </div>
            <div className="mt-2 text-[18px] font-semibold tracking-[-0.01em] text-text tabular-nums sm:text-[20px]">{dollars(s.final * START_CASH)}</div>
            <dl className="mt-2 space-y-0.5 text-[12px] text-muted">
              <div className="flex justify-between gap-2"><dt>Multiple</dt><dd className="num text-text">{multiple(s.final)}</dd></div>
              <div className="flex justify-between gap-2"><dt>CAGR</dt><dd className="num text-text">{pct(s.cagr)}</dd></div>
              <div className="flex justify-between gap-2"><dt>Max drawdown</dt><dd className="num text-text">{pct(s.mdd)}</dd></div>
            </dl>
          </div>
        ))}
      </div>
      <p className="mt-4 text-[13px] text-muted">
        {fair ? `${spyLine} ` : ""}Over {mu.years.toFixed(1)} years, with both curves rebased to $10,000 on the later of their two start dates.
        {cash && <> {cash}</>}
        {approx && <> {approx}</>}
      </p>
    </Card>
  );
}

export default function BattleView({ rows }: { rows: ScoreRow[] }) {
  const method = useMethod();
  const reduced = useReducedMotion();
  const theme = useTheme();
  const [[a, b], setPair] = useState<[string, string]>(() => defaults(rows));
  const [run, setRun] = useState(0); // 0 = on the starting line; each Start increments it
  const [done, setDone] = useState(false);

  // Deep links: /battle/?a=scion&b=pabrai. The static HTML has no query (server snapshot ""), so the pair is
  // adjusted while rendering once the client sees one, instead of in an effect after paint.
  const search = useSyncExternalStore(noSubscribe, () => window.location.search, () => "");
  const [seenSearch, setSeenSearch] = useState("");
  if (search !== seenSearch) {
    setSeenSearch(search);
    const linked = pairFromQuery(search, rows);
    if (linked && (linked[0] !== a || linked[1] !== b)) setPair(linked);
  }

  const reset = () => {
    setRun(0);
    setDone(false);
  };
  const choose = (na: string, nb: string) => {
    setPair([na, nb]);
    reset();
    const u = new URL(window.location.href);
    u.searchParams.set("a", na);
    u.searchParams.set("b", nb);
    window.history.replaceState(null, "", u.pathname + u.search);
  };
  // Random matchups only draw scored funds: a random pick should always produce a real race.
  const pool = useMemo(() => (rows.filter(isScored).length >= 2 ? rows.filter(isScored) : rows), [rows]);
  const random = () => {
    if (pool.length < 2) return;
    const i = Math.floor(Math.random() * pool.length);
    let j = Math.floor(Math.random() * (pool.length - 1));
    if (j >= i) j++;
    choose(pool[i].slug, pool[j].slug);
  };
  const changeMethod = (m: Method) => {
    setMethod(m);
    reset();
  };

  const { data: fa, error: ea } = useData<Fund>(a ? `fund/${a}.json` : null);
  const { data: fb, error: eb } = useData<Fund>(b ? `fund/${b}.json` : null);
  const ready = fa?.slug === a && fb?.slug === b;
  const ca = ready ? curveOf(fa, method) : null;
  const cb = ready ? curveOf(fb, method) : null;
  const mu = useMemo(() => (ca && cb ? alignMatchup(ca, cb) : null), [ca, cb]);
  const ra = rows.find((r) => r.slug === a);
  const rb = rows.find((r) => r.slug === b);
  const sw = SWATCH[theme];
  const unscored = [ra, rb].filter((r): r is ScoreRow => !!r && !isScored(r));
  const fair = unscored.length === 0;

  // A side whose own copy covers exactly the race's dates takes the Scorecard's figures (drawdown on daily closes), so
  // both pages show the same number. The earlier starter is cut to the race's dates: its drawdown can only be read
  // from the weekly points of its curve, which can miss a daily low, and the note below says so.
  const ma = ra?.[method], mb = rb?.[method];
  const exact = (m: Metrics | null | undefined): m is Metrics => !!m && !!mu && m.start === mu.start && m.end === mu.end;
  const spyM = exact(ma) ? ma : exact(mb) ? mb : null; // SPY is rebased on the later start, i.e. on that fund's dates
  const sides: Side[] | null = mu && ra && rb
    ? [
      { key: "a", name: ra.name, initials: ra.initials, color: sw[0], final: mu.final.a, cagr: exact(ma) ? ma.cagr ?? mu.cagr.a : mu.cagr.a, mdd: exact(ma) ? ma.max_drawdown : mu.mdd.a },
      { key: "b", name: rb.name, initials: rb.initials, color: sw[1], final: mu.final.b, cagr: exact(mb) ? mb.cagr ?? mu.cagr.b : mu.cagr.b, mdd: exact(mb) ? mb.max_drawdown : mu.mdd.b },
      { key: "spy", name: "SPY", color: "var(--muted)", final: mu.final.spy, cagr: spyM?.spy_cagr ?? mu.cagr.spy, mdd: spyM ? spyM.spy_max_drawdown : mu.mdd.spy },
    ]
    : null;
  const cut = mu ? [exact(ma) ? null : ra?.name, exact(mb) ? null : rb?.name].filter((n): n is string => !!n) : [];
  const approxNote = cut.length
    ? `${cut.join(" and ")} started copying earlier, so ${cut.length > 1 ? "their" : "its"} figures cover only this race's dates (max drawdown from weekly points).`
    : null;
  // Cash stretches flatten a copy's line; say so, so a winner is read with that in mind. Counted on the race's own
  // dates (flat weeks), so a copy whose skipped filings all came before the race gets no note.
  const flat = mu && ra && rb ? [{ r: ra, w: flatWeeks(mu.a) }, { r: rb, w: flatWeeks(mu.b) }].filter((x) => x.w > 0) : [];
  const cashNote = flat.length
    ? `Flat stretches are time in cash, after filings whose top 10 had too little priced: ${flat.map((x) => `${x.w} weeks for ${x.r.name}`).join(", ")}.`
    : null;
  const winner = sides && fair ? (sides[0].final >= sides[1].final ? sides[0] : sides[1]) : null;
  const racing = run > 0 && !done;
  const failed = !ready && !!(ea || eb);

  // Keep the last ready matchup on screen while the next pair loads, so the chart stays mounted and morphs.
  const [shown, setShown] = useState<{ mu: Matchup; names: [string, string] } | null>(null);
  if (mu && ra && rb && shown?.mu !== mu) setShown({ mu, names: [ra.name, rb.name] });
  const stale = !mu;

  if (rows.length < 2) {
    return <EmptyState title="Not enough funds to race">At least two funds need a copycat history before a battle can start.</EmptyState>;
  }

  return (
    <>
      <Card className="p-5 sm:p-6">
        <div className="grid items-end gap-4 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <FundSelect id="fund-a" label="Fund A" rows={rows} value={a} disabled={b} swatch={sw[0]} onChange={(s) => choose(s, b)} />
          <span className="hidden h-10 items-center text-[13px] font-medium text-muted sm:flex" aria-hidden>vs</span>
          <FundSelect id="fund-b" label="Fund B" rows={rows} value={b} disabled={a} swatch={sw[1]} onChange={(s) => choose(a, s)} />
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <MethodToggle value={method} onChange={changeMethod} />
            <button type="button" onClick={random} className="press inline-flex h-10 items-center rounded-full border border-border px-4 text-[13px] font-medium text-text hover:border-border-strong">
              Random matchup
            </button>
          </div>
          {/* aria-disabled (not disabled) so keyboard focus is not dropped when the race starts */}
          <button
            type="button"
            onClick={() => {
              if (!mu || racing) return;
              setDone(false);
              setRun((r) => r + 1);
            }}
            aria-disabled={!mu || racing}
            className="press inline-flex h-10 w-full items-center justify-center rounded-full bg-accent px-5 text-[14px] sm:w-auto font-medium text-on-accent hover:brightness-110 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
          >
            {racing ? "Racing…" : run > 0 ? "Race again" : "Start race"}
          </button>
        </div>

        {unscored.length > 0 && mu && (
          <div className="mt-6">
            <UnscoredNote rows={unscored} />
          </div>
        )}

        <div className="mt-8">
          {failed ? (
            <EmptyState title="Couldn't load this matchup">The weekly copycat curves did not load. Try again in a moment.</EmptyState>
          ) : ready && !mu && !fair ? (
            <EmptyState title={`Nothing to race: ${unscored.map((r) => r.name).join(" and ")} ${unscored.length > 1 ? "are" : "is"} not scored`}>
              {unscored.map((r) => (
                <span key={r.slug} className="block">
                  {unscored.length > 1 && <>{r.name}: </>}
                  {reasonText(r.reason)}
                </span>
              ))}
              <span className="mt-2 block">
                Without enough prices there is no copycat curve to race and no winner to declare. Pick a scored fund instead.
              </span>
            </EmptyState>
          ) : ready && !mu ? (
            <EmptyState title="No copycat history for this pair">One of these funds has no {METHOD_LABEL[method].toLowerCase()} curve yet. Try another matchup.</EmptyState>
          ) : shown ? (
            <div aria-busy={stale} className={cx("transition-opacity duration-200 ease-[var(--ease-out)]", stale && "opacity-50")}>
              <RaceChart mu={shown.mu} names={shown.names} colors={[sw[0], sw[1]]} run={stale ? 0 : run} onDone={() => setDone(true)} />
            </div>
          ) : (
            <Skeleton className="mt-[50px] h-[300px] w-full sm:h-[380px]" />
          )}
        </div>
      </Card>

      <p className="sr-only" aria-live="polite">
        {done && sides
          ? winner
            ? `${winner.name} wins with ${multiple(winner.final)}, ${pct(winner.cagr)} a year. SPY returned ${multiple(sides[2].final)}.`
            : `Race finished. No winner declared: ${unscored.map((r) => r.name).join(" and ")} ${unscored.length > 1 ? "are" : "is"} not scored.`
          : ""}
      </p>

      <div className="mt-4">
        <AnimatePresence mode="wait" initial={false}>
          {done && mu && sides ? (
            <motion.div
              key={`result-${run}`}
              initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1, transition: { duration: 0.25, ease: [0.23, 1, 0.32, 1] } }}
              exit={{ opacity: 0, transition: { duration: 0.12, ease: [0.23, 1, 0.32, 1] } }}
              style={{ transformOrigin: "50% 0%" }}
            >
              <Result mu={mu} sides={sides} fair={fair} cash={cashNote} approx={approxNote} />
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
      <HonestyNote className="mt-4" />
      <p className="mt-2 max-w-3xl text-[12px] leading-relaxed text-muted">
        Each copy holds the fund&apos;s 10 largest share positions, bought at the close of the next trading day after every 13F filing,
        and holds cash after a filing whose top 10 is less than 80% priced. Only scored funds are drawn for a random matchup.
        See every fund ranked on the <Link href="/scorecard/" className="text-text underline decoration-border-strong underline-offset-4 hover:decoration-text">Copycat Scorecard</Link>.
      </p>
    </>
  );
}
