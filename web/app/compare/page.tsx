import type { Metadata } from "next";
import CompareView from "@/components/compare/CompareView";
import { type FundSlice, type PickerFund, parsePick, resolveQuarter } from "@/components/compare/compute";
import { PageHeader, Skeleton } from "@/components/ui";
import { getFunds, getMeta, readData } from "@/lib/server-data";
import { quarterLabel } from "@/lib/format";
import type { Fund, FundQuarterDetail } from "@/lib/types";

export function generateMetadata(): Metadata {
  const meta = getMeta();
  return {
    title: "Compare funds",
    description: `Put two or three top hedge funds side by side: shared stocks, portfolio overlap and sector bets, from SEC Form 13F filings. Latest: ${quarterLabel(meta.latestQuarter)}.`,
  };
}

/** The default pair at the latest quarter, trimmed to what the comparison reads, so the first view is in the HTML. */
function defaultSlices(funds: PickerFund[], latest: string): FundSlice[] {
  const bySlug = new Map(funds.map((f) => [f.slug, f]));
  const out: FundSlice[] = [];
  for (const slug of parsePick(null, new Set(bySlug.keys()))) {
    const f = bySlug.get(slug)!;
    const { q } = resolveQuarter(f.filed, latest, f.name);
    try {
      const d = readData<FundQuarterDetail>(`fund/${slug}/${q}.json`);
      const file = readData<Fund>(`fund/${slug}.json`);
      out.push({
        slug,
        q,
        holdings: d.holdings.map(({ k, t, s, n, w, v }) => ({ k, t, s, n, w, v })),
        holdingsTotal: d.holdingsTotal,
        optionsTotal: d.optionsTotal,
        sectors: file.sectors[q] ?? {},
        filedAt: file.quarters.find((x) => x.q === q)?.filedAt ?? null,
      });
    } catch {
      // no file for this fund and quarter: the client loads (and reports) it as before
    }
  }
  return out;
}

export default function ComparePage() {
  // Only what the pickers need travels with the HTML, plus the default pair's latest quarter; other picks and
  // quarters load on the client per fund and quarter.
  const funds: PickerFund[] = getFunds()
    .map((f) => ({ slug: f.slug, name: f.name, manager: f.manager, initials: f.initials, filed: Object.keys(f.q).sort() }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="page-enter">
      <PageHeader
        title="Compare funds"
        sub="Pick two or three funds to see what they both own, how much their portfolios overlap, and where their sector bets differ."
      />
      {/* renders the default pair; the picks in ?f=… replace it after hydration. A shared ?f= link sees the skeleton
          instead of the default pair until then (html[data-cmp-url], set in the layout's head script). */}
      <div className="cmp-url-skel" aria-hidden>
        <div className="mb-6 flex flex-col gap-3 md:flex-row">
          <Skeleton className="h-14 flex-1 md:max-w-[320px]" />
          <Skeleton className="h-14 flex-1 md:max-w-[320px]" />
          <Skeleton className="h-14 flex-1 md:max-w-[320px]" />
        </div>
        <Skeleton className="mb-12 h-4 w-80 max-w-full" />
        <Skeleton className="h-[360px]" />
      </div>
      <div className="cmp-url-live">
        <CompareView funds={funds} initial={defaultSlices(funds, getMeta().latestQuarter)} />
      </div>
    </div>
  );
}
