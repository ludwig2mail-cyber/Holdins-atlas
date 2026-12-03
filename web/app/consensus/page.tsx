import type { Metadata } from "next";
import ConsensusBoard from "@/components/consensus/ConsensusBoard";
import { PageHeader, Term } from "@/components/ui";
import { getMeta } from "@/lib/server-data";
import { quarterLabel } from "@/lib/format";

export function generateMetadata(): Metadata {
  const meta = getMeta();
  return {
    title: "Consensus Board",
    description: `Stocks that several of the ${meta.fundsTracked} tracked hedge funds bought in the same quarter, from SEC Form 13F filings. Latest: ${quarterLabel(meta.latestQuarter)}.`,
  };
}

export default function ConsensusPage() {
  return (
    <div className="page-enter">
      <PageHeader
        title="Consensus Board"
        sub={
          <>
            Stocks that several top funds bought in the same quarter. When independent investors reach the same idea at once,
            that is <Term term="consensus">consensus</Term>.
          </>
        }
      />
      <ConsensusBoard />
    </div>
  );
}
