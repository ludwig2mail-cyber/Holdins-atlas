import Link from "next/link";
import { getMeta, readData } from "@/lib/server-data";
import type { Fund, GameRound, LatestFiling, QuarterFile, ScoreRow } from "@/lib/types";
import { date, money, pct, quarterLabel } from "@/lib/format";
import { excessOf, shortName, splitScored } from "@/components/scorecard/util";
import { Card, ChangeChip, FundAvatar, InlineBar, SectionHeading, StyleTag, Term, TickerLink } from "@/components/ui";
import { HeroConsensus, LatestFilings, QuarterIn30 } from "@/components/home/HomeSections";

const footRow = "flex h-12 items-center justify-between gap-4 border-t border-border px-5 text-[13px]";

export default function Home() {
  const meta = getMeta();
  const latest = quarterLabel(meta.latestQuarter);
  const span = `${quarterLabel(meta.quarters[0])} to ${latest}`;
  // The default view (latest quarter) is rendered into the HTML: only what the home sections show travels.
  const qf = readData<QuarterFile>(`quarter/${meta.latestQuarter}.json`);
  const initial: QuarterFile = {
    ...qf,
    consensusTop: qf.consensusTop.slice(0, 5),
    moves: { new: qf.moves.new.filter((m) => !m.etf).slice(0, 1), exits: [], adds: [], cuts: [] },
  };
  const filings = readData<LatestFiling[]>("latest-filings.json").slice(0, 5);

  // Featured fund: its labels come from its own last filing.
  const bh = readData<Fund>("fund/berkshire-hathaway.json");
  const last = bh.quarters.at(-1)!;
  const tiles = bh.treemaps[last.q].slice(0, 5);

  // Same split and "beat" rule as the Scorecard leaderboard (equal-weighted).
  const { scored } = splitScored(readData<ScoreRow[]>("scorecard.json"));
  const beat = scored.filter((r) => (excessOf(r.equal) ?? -1) > 0).length;
  const top = scored.filter((r) => r.equal?.cagr != null).sort((a, b) => b.equal!.cagr! - a.equal!.cagr!).slice(0, 3);
  const topMax = top[0]?.equal?.cagr ?? 0;

  // same rule as the game: portfolios under three stocks are not played
  const games = readData<GameRound[]>("game.json").filter((r) => r.tiles.length >= 3).length;
  const ways: [string, string, string][] = [
    ["/compare/", "Compare two funds", "Overlap, shared stocks and differences"],
    ["/battle/", "Fund battles", "Two copycat portfolios, head to head"],
    ["/play/", "Guess the fund", `${games} rounds from real portfolios`],
    ["/consensus/", "Rewind any quarter", `${meta.quarters.length} quarters, ${span}`],
    ["/watchlist/", "Your watchlist", "Follow funds and stocks on this device"],
    ["/about/", "About the data", "What 13F shows, and what it leaves out"],
  ];

  return (
    <div>
      {/* Hero: the title leads, its support follows, the live board arrives last (one entrance each, uneven delays) */}
      <section className="grid gap-10 pb-16 sm:pb-20 lg:grid-cols-12 lg:gap-12">
        <div className="self-center lg:col-span-5">
          <p className="hero-in mb-5 text-pretty text-[13px] font-medium text-muted" style={{ ["--y" as string]: "14px", ["--dur" as string]: "600ms" }}>
            <span className="pulse-dot mr-2 inline-block h-1.5 w-1.5 rounded-full bg-buy align-middle" aria-hidden />
            {latest} filings are in · {meta.filedLatest} of {meta.fundsTracked} funds reported{" "}
            <span className="whitespace-nowrap">by {date(meta.latestFilingDate)}</span>
          </p>
          <h1 className="hero-in text-balance text-[36px] font-semibold leading-[1.04] tracking-[-0.035em] text-text sm:text-[52px]" style={{ ["--y" as string]: "14px", ["--dur" as string]: "600ms" }}>
            See what the smartest money bought last quarter.
          </h1>
          <div className="hero-in" style={{ ["--d" as string]: "70ms", ["--dur" as string]: "500ms" }}>
            <p className="mt-5 max-w-[560px] text-pretty text-[16px] leading-relaxed text-muted sm:text-[17px]">
              Every quarter, {meta.fundsTracked} of the best-known investors must show the SEC what they own. Here is what they hold, what they
              changed, and where they agree.
            </p>
            <div className="mt-8 grid grid-cols-2 gap-3 sm:flex">
              <Link href="/consensus/" className="press inline-flex h-12 items-center justify-center rounded-full bg-accent px-5 text-[14px] font-medium text-on-accent hover:brightness-110 sm:h-11">
                Consensus Board
              </Link>
              <Link href="/funds/" className="press inline-flex h-12 items-center justify-center rounded-full border border-border px-5 text-[14px] font-medium text-text hover:border-border-strong sm:h-11">
                Browse {meta.fundsTracked} funds
              </Link>
            </div>
            <p className="mt-6 text-[13px] leading-relaxed text-muted">
              <span className="num text-text">{money(meta.totalValueLatest)}</span> reported · <span className="num text-text">{meta.stocks.toLocaleString("en-US")}</span> stocks · {span}
              <br />
              <Term term="13F">13F</Term> data: delayed up to 45 days, long US positions only.
            </p>
          </div>
        </div>
        <div className="hero-in lg:col-span-7" style={{ ["--d" as string]: "130ms", ["--dur" as string]: "520ms", ["--y" as string]: "6px" }}>
          <HeroConsensus initial={initial} />
        </div>
      </section>

      <QuarterIn30 initial={initial} />

      <div className="mb-20 grid gap-x-6 gap-y-14 lg:grid-cols-2">
        <section aria-labelledby="fund-preview" className="flex flex-col">
          <SectionHeading id="fund-preview" title="Read any fund" sub={<>{bh.name}&apos;s 13F for {quarterLabel(last.q)}, filed {date(last.filedAt)}</>} />
          <Card className="flex flex-1 flex-col overflow-hidden">
            <div className="flex items-center gap-3 border-b border-border p-5">
              <FundAvatar initials={bh.initials} size={36} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-semibold text-text">{bh.name}</div>
                <div className="truncate text-[13px] text-muted">{bh.manager}</div>
              </div>
              <StyleTag style={bh.style} />
            </div>
            <ol className="flex-1 divide-y divide-border">
              {tiles.map((t) => (
                <li key={t.k} className="grid h-14 grid-cols-[minmax(0,1fr)_56px_64px] items-center gap-4 px-5 text-[14px] sm:grid-cols-[minmax(0,1fr)_120px_56px_64px]">
                  <TickerLink s={t.s} t={t.t} n={t.n} />
                  <InlineBar value={t.w} max={tiles[0].w} className="hidden sm:block" />
                  <span className="num text-right text-[13px] text-text">{pct(t.w)}</span>
                  <span className="flex justify-end"><ChangeChip c={t.c} /></span>
                </li>
              ))}
            </ol>
            <div className={footRow}>
              <span className="text-muted"><span className="num">{last.n}</span> positions · <span className="num">{money(last.value)}</span></span>
              <Link href={`/fund/${bh.slug}/`} className="-mx-3 inline-flex h-10 items-center rounded-full px-3 font-medium text-text hover:bg-surface-2">Full portfolio →</Link>
            </div>
          </Card>
        </section>

        <section aria-labelledby="score-preview" className="flex flex-col">
          <SectionHeading id="score-preview" title="Should you copy them?" sub="Copycat Scorecard, all filings since 2018" />
          <Card className="flex flex-1 flex-col overflow-hidden">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-border p-5">
              <span className="fig text-[32px] font-medium leading-none tracking-[-0.02em] text-text">{beat} of {scored.length}</span>
              <span className="text-pretty text-[15px] text-muted">funds beat the S&amp;P 500 when copied on filing day</span>
            </div>
            {/* rows share any spare height, so both preview cards end on one line */}
            <ol className="flex flex-1 flex-col divide-y divide-border">
              {top.map((r) => {
                const m = r.equal!;
                return (
                  <li key={r.slug} className="grid min-h-16 flex-1 grid-cols-[minmax(0,1fr)_132px] items-center gap-4 px-5 py-2 sm:grid-cols-[minmax(0,1fr)_180px]">
                    <span className="flex min-w-0 items-center gap-3">
                      <FundAvatar initials={r.initials} size={24} className="rounded-[7px]" />
                      <span className="min-w-0">
                        <span className="block text-[14px] font-medium leading-snug text-text">{shortName(r.name, 40)}</span>
                        <span className="block text-[12px] text-muted">since {date(m.start)}</span>
                      </span>
                    </span>
                    <span className="flex flex-col gap-1.5">
                      <span className="flex items-baseline justify-between text-[13px]">
                        <span className="num text-text">{pct(m.cagr)}</span>
                        <span className="num text-muted"><span className="font-sans">SPY</span> {pct(m.spy_cagr)}</span>
                      </span>
                      <InlineBar value={m.cagr!} max={topMax} />
                      <InlineBar value={m.spy_cagr ?? 0} max={topMax} tone="muted" />
                    </span>
                  </li>
                );
              })}
            </ol>
            <p className="px-5 pb-4 pt-3 text-[12px] leading-relaxed text-muted">
              Yearly returns (<Term term="CAGR">CAGR</Term>). Hypothetical: each fund&apos;s top 10, equal-weighted, bought at the close of the next
              trading day after the 13F was filed, through {date(top[0]?.equal?.end)}. Not investment advice.
            </p>
            <div className={footRow}>
              <Link href="/scorecard/" className="-mx-3 inline-flex h-10 items-center rounded-full px-3 font-medium text-text hover:bg-surface-2">Open the Scorecard →</Link>
              <Link href="/battle/" className="-mx-3 inline-flex h-10 items-center rounded-full px-3 text-muted hover:bg-surface-2 hover:text-text">Head-to-head battles →</Link>
            </div>
          </Card>
        </section>
      </div>

      <LatestFilings initial={filings} />

      <section aria-labelledby="more" className="mt-20">
        <SectionHeading id="more" title="More ways in" />
        <div className="grid gap-px overflow-hidden rounded-[14px] border border-border bg-border sm:grid-cols-3">
          {ways.map(([href, title, line]) => (
            <Link key={href + title} href={href} className="group flex min-h-16 items-center justify-between gap-4 bg-surface px-5 py-3 transition-colors duration-150 hover:bg-surface-2 focus-visible:-outline-offset-2 sm:min-h-[72px] sm:py-5">
              <span className="min-w-0">
                <span className="block text-[14px] font-medium text-text">{title}</span>
                <span className="block text-[13px] text-muted">{line}</span>
              </span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden className="shrink-0 text-faint transition-colors duration-150 group-hover:text-text">
                <path d="m9 6 6 6-6 6" />
              </svg>
            </Link>
          ))}
        </div>
      </section>

      <style>{`
        .hero-in{animation:hero-in var(--dur,600ms) var(--ease-out) both;animation-delay:var(--d,0ms)}
        @keyframes hero-in{from{opacity:.01;transform:translateY(var(--y,8px))}}
        @media (prefers-reduced-motion: reduce){.hero-in{animation:fade-in 300ms ease both}}
      `}</style>
    </div>
  );
}
