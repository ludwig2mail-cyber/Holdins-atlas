"use client";
// Compare 2–3 funds for the global quarter. Picks live in the URL (?f=a,b,c) so a comparison can be shared.
// While a new fund or quarter loads, the previous comparison stays on screen (dimmed) instead of blanking.
// The default pair at the latest quarter comes with the page (`initial`), so the static HTML shows it; the URL's
// picks are read after hydration and replace it.
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useData } from "@/lib/data";
import { count, date, pct, quarterLabel } from "@/lib/format";
import { useQuarter } from "@/lib/state";
import type { Fund, FundQuarterDetail } from "@/lib/types";
import { DataNote, EmptyState, SectionHeading, Skeleton, Term, cx } from "../ui";
import { FundPicker } from "./FundPicker";
import { OverlapSummary, type Side } from "./OverlapSummary";
import { SERIES_VARS, SeriesStyle, Swatch } from "./palette";
import { SharedHoldings } from "./SharedHoldings";
import { type CompareHolding, type Comparison, type FundSlice, type PickerFund, MAX_FUNDS, biggestGap, compare, parsePick, resolveQuarter, sectorOrder } from "./compute";

const SLOTS = [0, 1, 2] as const;

/**
 * Reports ?f= to the view. Kept in its own Suspense boundary: in a static export useSearchParams renders on the
 * client only, and this way only this empty component waits for it, not the comparison.
 */
function UrlPick({ onChange }: { onChange: (raw: string | null) => void }) {
  const raw = useSearchParams().get("f");
  useEffect(() => onChange(raw), [raw, onChange]);
  return null;
}

export default function CompareView({ funds, initial }: { funds: PickerFund[]; initial?: FundSlice[] }) {
  const { quarter, meta } = useQuarter();
  const known = useMemo(() => new Set(funds.map((f) => f.slug)), [funds]);
  const bySlug = useMemo(() => new Map(funds.map((f) => [f.slug, f])), [funds]);

  // URL -> picks (re-parsed only when the query itself changes, e.g. back/forward or a shared link).
  // The first render (server and hydration) has no query yet, so it shows the default pair.
  const [raw, setRaw] = useState<string | null>(null);
  const [urlRead, setUrlRead] = useState(false);
  const onUrl = useCallback((r: string | null) => {
    setRaw(r);
    setUrlRead(true);
  }, []);
  const [pick, setPickState] = useState(() => parsePick(null, known));
  const [seen, setSeen] = useState(raw);
  if (raw !== seen) {
    setSeen(raw);
    const next = parsePick(raw, known);
    if (next.join() !== pick.join()) setPickState(next);
  }
  function setPick(next: string[]) {
    setPickState(next);
    const q = next.join(",");
    setRaw(q);
    setSeen(q);
    window.history.replaceState(window.history.state, "", `${window.location.pathname}?f=${q}`);
  }

  const slugs = SLOTS.map((i) => pick[i] ?? null);
  const res = slugs.map((s) => (s ? resolveQuarter(bySlug.get(s)!.filed, quarter, bySlug.get(s)!.name) : null));
  // a fund/quarter the page shipped needs no fetch: the slice holds everything this view reads from both files
  const slices = SLOTS.map((i) => (slugs[i] && res[i] ? initial?.find((x) => x.slug === slugs[i] && x.q === res[i]!.q) : undefined));
  const [s0, s1, s2] = slices;
  const detailPath = (i: number) => (slugs[i] && res[i] && !slices[i] ? `fund/${slugs[i]}/${res[i]!.q}.json` : null);
  const fundPath = (i: number) => (slugs[i] && !slices[i] ? `fund/${slugs[i]}.json` : null);
  const d0 = useData<FundQuarterDetail>(detailPath(0));
  const d1 = useData<FundQuarterDetail>(detailPath(1));
  const d2 = useData<FundQuarterDetail>(detailPath(2));
  const f0 = useData<Fund>(fundPath(0));
  const f1 = useData<Fund>(fundPath(1));
  const f2 = useData<Fund>(fundPath(2));
  const shipped = (s: FundSlice) => ({ data: s, loading: false, error: null });
  const details = [d0, d1, d2].map((d, i) => (slices[i] ? shipped(slices[i]!) : d));
  const fundFiles = [f0, f1, f2].map((f, i) => (slices[i] ? shipped(slices[i]!) : f));
  const n = pick.length;

  // ---- core comparison (holdings) ----
  // useData keeps the previous file on a failed load, so an error must never count as ready
  const coreError = SLOTS.slice(0, n).some((i) => details[i].error && !details[i].loading);
  const coreReady = !coreError && SLOTS.slice(0, n).every((i) => !details[i].loading && details[i].data);
  const coreKey = coreReady ? pick.map((s, i) => `${s}@${res[i]!.q}`).join("|") : null;
  const core = useMemo(() => {
    if (!coreKey) return null;
    const ds: { holdings: CompareHolding[]; holdingsTotal: number; optionsTotal: number }[] = SLOTS.slice(0, n).map((i) => details[i].data!);
    const sides: Side[] = pick.map((s, i) => {
      const f = bySlug.get(s)!;
      return { slug: s, name: f.name, initials: f.initials, n: ds[i].holdingsTotal, listed: ds[i].holdings.length };
    });
    const cmp: Comparison = compare(ds.map((d) => d.holdings));
    const listedWeight = ds.map((d) => d.holdings.reduce((t, h) => t + h.w, 0));
    const options = ds.map((d) => d.optionsTotal);
    return { key: coreKey, sides, cmp, listedWeight, options, qs: pick.map((_, i) => res[i]!.q) };
    // details' data objects are stable per path (and slices per page); coreKey captures picks + quarters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coreKey, d0.data, d1.data, d2.data, s0, s1, s2]);
  const [lastCore, setLastCore] = useState(core);
  if (core && core !== lastCore) setLastCore(core);
  const view = core ?? lastCore;
  const pending = !core;

  // ---- sectors + filing dates (full fund files; verified by slug so stale files never mix in) ----
  const sectorError = SLOTS.slice(0, n).some((i) => fundFiles[i].error && !fundFiles[i].loading);
  const fundsReady = !sectorError && SLOTS.slice(0, n).every((i) => !fundFiles[i].loading && fundFiles[i].data?.slug === pick[i]);
  const sectorKey = fundsReady ? pick.map((s, i) => `${s}@${res[i]!.q}`).join("|") : null;
  const sectorView = useMemo(() => {
    if (!sectorKey) return null;
    const maps = pick.map((_, i) => {
      const s = slices[i];
      return s ? s.sectors : (fundFiles[i].data as Fund).sectors[res[i]!.q] ?? {};
    });
    const filed = pick.map((_, i) => {
      const s = slices[i];
      return s ? s.filedAt : (fundFiles[i].data as Fund).quarters.find((x) => x.q === res[i]!.q)?.filedAt ?? null;
    });
    return { key: sectorKey, maps, filed, labels: pick.map((s) => bySlug.get(s)!.name), initials: pick.map((s) => bySlug.get(s)!.initials) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sectorKey, f0.data, f1.data, f2.data, s0, s1, s2]);
  const [lastSectors, setLastSectors] = useState(sectorView);
  if (sectorView && sectorView !== lastSectors) setLastSectors(sectorView);
  const sectors = sectorView ?? lastSectors;

  // a shared ?f= link hides this view (html[data-cmp-url]) until the URL's picks are fully on screen (holdings and
  // sectors, so no stale default-pair section shows) or failed to load
  const urlSettled = urlRead && ((core != null && sectorView != null) || coreError || sectorError);
  useEffect(() => {
    if (urlSettled) delete document.documentElement.dataset.cmpUrl;
  }, [urlSettled]);
  useEffect(() => () => void delete document.documentElement.dataset.cmpUrl, []);

  const notes = res.filter((r) => r && r.note).map((r) => r!.note!);
  const spx = meta.sp500Sectors;

  return (
    <div>
      <SeriesStyle />
      <Suspense fallback={null}>
        <UrlPick onChange={onUrl} />
      </Suspense>

      {/* pickers */}
      <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-center">
        {SLOTS.map((i) => {
          if (i >= n && i !== n) return null;
          if (i === n && n >= MAX_FUNDS) return null;
          const value = pick[i] ?? null;
          return (
            <div key={i} className="contents">
              {i > 0 && i < n && <span aria-hidden className="hidden shrink-0 text-[13px] font-medium text-muted md:block">vs</span>}
              <FundPicker
                funds={funds}
                value={value}
                slot={i}
                taken={pick.filter((_, j) => j !== i)}
                placeholder={i === n ? "Add a third fund" : undefined}
                onPick={(s) => {
                  const next = [...pick];
                  next[i] = s;
                  setPick(next);
                }}
                onRemove={n === 3 ? () => setPick(pick.filter((_, j) => j !== i)) : undefined}
              />
            </div>
          );
        })}
      </div>

      <div className="mb-12 space-y-3">
        <DataNote
          quarter={quarter}
          extra={
            sectors && sectors.filed.some(Boolean) ? (
              <>
                {sectors.labels.map((l, i) => (
                  <span key={l}>
                    {i > 0 ? "; " : ""}
                    {l} filed {date(sectors.filed[i])}
                  </span>
                ))}
              </>
            ) : null
          }
        />
        {notes.length > 0 && (
          <div role="status" className="rounded-[14px] border border-border bg-surface-2 px-5 py-4 text-[13px] text-muted">
            {notes.map((t) => <p key={t}>{t}</p>)}
          </div>
        )}
      </div>

      {coreError ? (
        <div className="mb-20">
          <EmptyState title="These holdings didn't load">
            One of the filings could not be fetched. Check your connection and reload the page, or pick a different fund.
          </EmptyState>
        </div>
      ) : !view ? (
        <div className="space-y-20">
          <Skeleton className="h-[360px]" />
          <Skeleton className="h-[420px]" />
        </div>
      ) : (
        <div className={cx("transition-opacity duration-200 ease-[var(--ease-out)]", pending && "opacity-60")} aria-busy={pending}>
          <section aria-labelledby="overlap" className="mb-20">
            <SectionHeading
              id="overlap"
              title="How much they overlap"
              sub={
                view.sides.length === 2 ? (
                  <>Circle areas match each fund&apos;s number of stock positions; the overlap matches how many they share.</>
                ) : (
                  <>Every pair side by side: shared stocks and how much of the portfolios is the same.</>
                )
              }
            />
            <OverlapSummary sides={view.sides} cmp={view.cmp} />
            <Footnotes sides={view.sides} listedWeight={view.listedWeight} options={view.options} />
          </section>

          <section aria-labelledby="shared" className="mb-20">
            <SectionHeading
              id="shared"
              title={view.sides.length === 2 ? "What they both own" : "What they have in common"}
              sub={
                <>
                  {view.sides.length === 2 ? "Stocks in both portfolios" : "Stocks in at least two of the three portfolios"}, largest combined weight first.
                  Weight is the share of each fund&apos;s stock portfolio.
                </>
              }
            />
            <SharedHoldings sides={view.sides} cmp={view.cmp} />
          </section>
        </div>
      )}

      <SectorSection sectors={sectorError ? null : sectors} failed={sectorError} spx={spx?.weights ?? null} spxPeriod={spx?.period ?? null} n={n} />
    </div>
  );
}

function Footnotes({ sides, listedWeight, options }: { sides: Side[]; listedWeight: number[]; options: number[] }) {
  const capped = sides.map((s, i) => ({ s, i })).filter(({ s }) => s.n > s.listed);
  const withOptions = sides.map((s, i) => ({ s, o: options[i] })).filter(({ o }) => o > 0);
  if (!capped.length && !withOptions.length) {
    return <p className="mt-3 text-[12px] text-muted">Long stock positions only. Counts cover every stock position each fund reported.</p>;
  }
  return (
    <div className="mt-3 space-y-1 text-[12px] text-muted">
      {capped.map(({ s, i }) => (
        <p key={s.slug}>
          {s.name} reported <span className="num">{count(s.n)}</span> stock positions; shared stocks are counted among its{" "}
          <span className="num">{s.listed}</span> largest, which make up <span className="num">{pct(listedWeight[i])}</span> of its portfolio.
        </p>
      ))}
      {withOptions.map(({ s, o }) => (
        <p key={s.slug}>
          {s.name} also reported <span className="num">{count(o)}</span> <Term term="options">option</Term> position{o === 1 ? "" : "s"} (puts and calls), which are not counted here.
        </p>
      ))}
    </div>
  );
}

function SectorSection({ sectors, failed, spx, spxPeriod, n }: {
  sectors: { key: string; maps: Record<string, number>[]; labels: string[]; initials: string[] } | null;
  failed: boolean;
  spx: Record<string, number> | null;
  spxPeriod: string | null;
  n: number;
}) {
  const names = sectors ? sectorOrder(sectors.maps, spx) : [];
  const gap = sectors ? biggestGap(sectors.maps) : null;
  return (
    <section aria-labelledby="sectors">
      <SectionHeading
        id="sectors"
        title="Where they differ by sector"
        sub="Share of each stock portfolio in every sector, with the S&P 500 for reference."
        right={
          sectors && (
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted" aria-label="Chart key">
              {sectors.labels.map((l, i) => (
                <li key={l} className="flex items-center gap-1.5"><Swatch i={i} />{l}</li>
              ))}
              {spx && (
                <li className="flex items-center gap-1.5">
                  <span aria-hidden className="inline-block h-3 w-[2px] rounded-full bg-text opacity-75" />S&amp;P 500
                </li>
              )}
            </ul>
          )
        }
      />
      <div className="rounded-[14px] border border-border bg-surface p-5 sm:p-6">
        {failed ? (
          <p className="py-10 text-center text-[13px] text-muted">The sector data didn&apos;t load. Reload the page to try again.</p>
        ) : !sectors ? (
          <Skeleton className={n > 2 ? "h-[560px]" : "h-[460px]"} />
        ) : !names.length ? (
          <p className="py-10 text-center text-[13px] text-muted">No sector data for these filings yet.</p>
        ) : (
          <>
            {gap && (
              <p className="mb-6 text-[14px] leading-relaxed text-text">
                Biggest gap: <span className="font-medium">{gap.sector}</span>
                <span className="text-muted">
                  , {sectors.labels[gap.hi]} <span className="num text-text">{fixedW(sectors.maps[gap.hi][gap.sector] ?? 0)}</span> vs{" "}
                  {sectors.labels[gap.lo]} <span className="num text-text">{fixedW(sectors.maps[gap.lo][gap.sector] ?? 0)}</span>
                </span>
              </p>
            )}
            <SectorList names={names} funds={sectors.maps} initials={sectors.initials} spx={spx} />
          </>
        )}
      </div>
      <p className="mt-3 text-[12px] text-muted">
        Sectors from SEC SIC codes; S&amp;P 500 from <Term term="SPY">SPY</Term>&apos;s N-PORT filing
        {spxPeriod ? <> (holdings as of {date(spxPeriod)})</> : null}. &ldquo;Unclassified&rdquo; means no sector is on record for that holding yet.
        {" "}Quarter shown: {quarterLabelSafe(sectors?.key)}.
      </p>
    </section>
  );
}

/** One fixed decimal so a column lines up ("6.0%", not "6%"); a held sliver reads "<0.1%", never "0%". */
function fixedW(v: number): string {
  return v > 0 && v < 0.0005 ? "<0.1%" : `${(v * 100).toFixed(1)}%`;
}

/**
 * Sectors as labelled rows (two columns from lg): every figure is printed, the S&P 500 weight is a number as well as
 * a tick, and three funds read as easily as two. A canvas chart left three funds' values to hover only.
 */
function SectorList({ names, funds, initials, spx }: {
  names: string[]; funds: Record<string, number>[]; initials: string[]; spx: Record<string, number> | null;
}) {
  const max = Math.max(0.0001, ...names.flatMap((n) => [...funds.map((f) => f[n] ?? 0), spx?.[n] ?? 0]));
  const fixed = fixedW;
  // sectors none of the funds hold collapse into one line instead of rows of empty bars
  const held = names.filter((n) => funds.some((f) => (f[n] ?? 0) > 0));
  const none = names.filter((n) => !held.includes(n));
  const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} or ${xs[xs.length - 1]}` : xs[0]);
  // lg: two columns that read top to bottom, like the ranked list they are
  const rows = Math.ceil(held.length / 2);
  return (
    <>
    <ul
      className="grid grid-cols-1 lg:grid-flow-col lg:grid-cols-2 lg:gap-x-12 lg:[grid-template-rows:repeat(var(--rows),auto)]"
      style={{ ["--rows" as string]: rows }}
    >
      {held.map((n, idx) => {
        const ref = spx?.[n];
        return (
          <li
            key={n}
            className={cx(
              "border-t border-border py-3.5",
              idx === 0 && "border-t-0 pt-0",
              idx === rows && "lg:border-t-0 lg:pt-0",
            )}
          >
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-[13px] font-medium text-text">{n}</span>
              {ref != null && (
                <span className="shrink-0 text-[12px] text-muted">
                  S&amp;P 500 <span className="num">{fixed(ref)}</span>
                </span>
              )}
            </div>
            <div className="relative mt-2 space-y-1.5">
              {funds.map((f, i) => {
                const v = f[n] ?? 0;
                return (
                  <div key={i} className="grid grid-cols-[28px_minmax(0,1fr)_48px] items-center gap-2">
                    <span className="num text-[11px] text-muted">{initials[i]}</span>
                    <span aria-hidden className="block h-[6px] overflow-hidden rounded-full bg-surface-3">
                      <span className="block h-full rounded-full" style={{ width: `${v > 0 ? Math.max(2, (v / max) * 100) : 0}%`, background: SERIES_VARS[i] }} />
                    </span>
                    <span className={cx("num text-right text-[12px]", v > 0 ? "text-text" : "text-muted")}>{v > 0 ? fixed(v) : "—"}</span>
                  </div>
                );
              })}
              {ref != null && (
                // the index tick spans the bar column only (28px initials + 8px gap on the left, 8px gap + 48px value on the right)
                <span
                  aria-hidden
                  className="absolute -bottom-1 -top-1 w-[2px] rounded-full bg-text opacity-75"
                  style={{ left: `calc(36px + (100% - 92px) * ${Math.min(1, ref / max)} - 1px)` }}
                />
              )}
            </div>
          </li>
        );
      })}
    </ul>
    {none.length > 0 && (
      <p className="mt-2 border-t border-border pt-3.5 text-[12px] leading-relaxed text-muted">
        {funds.length === 2 ? "Neither fund holds" : "None of the three holds"} {list(none)}
        {spx && none.some((n) => spx[n] != null) && (
          <>
            {" "}(S&amp;P 500:{" "}
            {none
              .filter((n) => spx[n] != null)
              .map((n, i) => (
                <span key={n}>
                  {i > 0 && ", "}
                  {n} <span className="num">{fixed(spx[n])}</span>
                </span>
              ))}
            )
          </>
        )}
        .
      </p>
    )}
    </>
  );
}

function quarterLabelSafe(key: string | undefined): string {
  if (!key) return "—";
  const qs = Array.from(new Set(key.split("|").map((p) => p.split("@")[1])));
  return qs.map(quarterLabel).join(" / ");
}
