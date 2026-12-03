import type { Metadata } from "next";
import MovesBoard from "@/components/moves/MovesBoard";
import { PageHeader } from "@/components/ui";
import { quarterLabel } from "@/lib/format";
import { getMeta } from "@/lib/server-data";

export function generateMetadata(): Metadata {
  const meta = getMeta();
  return {
    title: "Biggest moves",
    description: `The largest new positions, complete exits, increases and cuts made by ${meta.fundsTracked} tracked hedge funds, from SEC Form 13F filings. Latest: ${quarterLabel(meta.latestQuarter)}.`,
  };
}

export default function MovesPage() {
  return (
    <div className="page-enter">
      <PageHeader
        title="Biggest moves"
        sub="The largest single trades tracked funds made in one quarter, ranked by dollars. One fund, one stock, one card."
      />
      <MovesBoard />
    </div>
  );
}
