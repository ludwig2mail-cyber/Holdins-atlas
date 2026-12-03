import Link from "next/link";
import { getMeta, readData } from "@/lib/server-data";
import type { LatestFiling, QuarterFile } from "@/lib/types";
import { date, quarterLabel } from "@/lib/format";
import { HomeCounters, LatestFilings, QuarterIn30, ConsensusPreview } from "@/components/home/HomeSections";

export default function Home() {
  const meta = getMeta();
  // The default view (latest quarter) is rendered into the HTML: only what the home sections show travels.
  const qf = readData<QuarterFile>(`quarter/${meta.latestQuarter}.json`);
  const initial: QuarterFile = {
    ...qf,
    consensusTop: qf.consensusTop.slice(0, 6),
    moves: { new: qf.moves.new.filter((m) => !m.etf).slice(0, 1), exits: [], adds: [], cuts: [] },
  };
  const filings = readData<LatestFiling[]>("latest-filings.json").slice(0, 8);
  return (
    <div className="page-enter">
      {/* Hero: title leads, subtitle and actions follow (one entrance, staggered by importance) */}
      <section className="pb-16 pt-6 sm:pb-24 sm:pt-12">
        <p className="hero-in mb-5 text-pretty text-[13px] font-medium text-muted" style={{ ["--d" as string]: "0ms" }}>
          <span className="pulse-dot mr-2 inline-block h-1.5 w-1.5 rounded-full bg-buy align-middle" aria-hidden />
          {quarterLabel(meta.latestQuarter)} filings are in · {meta.filedLatest} of {meta.fundsTracked} funds reported{" "}
          <span className="whitespace-nowrap">by {date(meta.latestFilingDate)}</span>
        </p>
        <h1 className="hero-in max-w-[820px] text-balance text-[40px] font-semibold leading-[1.04] tracking-[-0.035em] text-text sm:text-[64px]" style={{ ["--d" as string]: "0ms", ["--y" as string]: "14px" }}>
          See what the smartest money bought last quarter.
        </h1>
        <p className="hero-in mt-6 max-w-[580px] text-[17px] leading-relaxed text-muted" style={{ ["--d" as string]: "90ms" }}>
          Every quarter, the world&apos;s best-known investors must show the SEC what they own. Holdings Atlas turns those filings into
          something you can read in a minute: what they hold, what they changed, and where they agree.
        </p>
        <div className="hero-in mt-9 flex flex-col gap-3 sm:flex-row" style={{ ["--d" as string]: "150ms", ["--y" as string]: "6px" }}>
          <Link href="/consensus/" className="press inline-flex h-12 items-center justify-center rounded-full bg-accent px-5 sm:h-11 text-[14px] font-medium text-on-accent hover:brightness-110">
            Explore the Consensus Board
          </Link>
          <Link href="/funds/" className="press inline-flex h-12 items-center justify-center rounded-full border border-border px-5 sm:h-11 text-[14px] font-medium text-text hover:border-border-strong">
            Browse {meta.fundsTracked} funds
          </Link>
        </div>
      </section>

      <HomeCounters meta={meta} />
      <QuarterIn30 initial={initial} />
      <ConsensusPreview initial={initial} />
      <LatestFilings initial={filings} />

      <style>{`
        .hero-in{animation:hero-in 600ms var(--ease-out) both;animation-delay:var(--d,0ms)}
        @keyframes hero-in{from{opacity:0;transform:translateY(var(--y,8px))}}
        @media (prefers-reduced-motion: reduce){.hero-in{animation:fade-in 300ms ease both}}
      `}</style>
    </div>
  );
}
