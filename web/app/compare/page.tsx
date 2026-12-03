import type { Metadata } from "next";
import { Suspense } from "react";
import CompareView, { CompareSkeleton } from "@/components/compare/CompareView";
import type { PickerFund } from "@/components/compare/compute";
import { PageHeader } from "@/components/ui";
import { getFunds, getMeta } from "@/lib/server-data";
import { quarterLabel } from "@/lib/format";

export function generateMetadata(): Metadata {
  const meta = getMeta();
  return {
    title: "Compare funds",
    description: `Put two or three top hedge funds side by side: shared stocks, portfolio overlap and sector bets, from SEC Form 13F filings. Latest: ${quarterLabel(meta.latestQuarter)}.`,
  };
}

export default function ComparePage() {
  // Only what the pickers need travels with the HTML; holdings load on the client per fund and quarter.
  const funds: PickerFund[] = getFunds()
    .map((f) => ({ slug: f.slug, name: f.name, manager: f.manager, initials: f.initials, filed: Object.keys(f.q).sort() }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="page-enter">
      <PageHeader
        title="Compare funds"
        sub="Pick two or three funds to see what they both own, how much their portfolios overlap, and where their sector bets differ."
      />
      {/* the picks are read from ?f=… on the client, so the static page renders a placeholder until then */}
      <Suspense fallback={<CompareSkeleton />}>
        <CompareView funds={funds} />
      </Suspense>
    </div>
  );
}
