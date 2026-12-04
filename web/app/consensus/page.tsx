import type { Metadata } from "next";
import ConsensusBoard from "@/components/consensus/ConsensusBoard";
import { PageHeader, Term } from "@/components/ui";
import { boardSlice } from "@/components/consensus/board-slice";
import { getFunds, getMeta, readData } from "@/lib/server-data";
import type { ConsensusRow } from "@/lib/types";
import { quarterLabel } from "@/lib/format";

export function generateMetadata(): Metadata {
  const meta = getMeta();
  return {
    title: "Consensus Board",
    description: `Stocks that several of the ${meta.fundsTracked} tracked hedge funds bought in the same quarter, from SEC Form 13F filings. Latest: ${quarterLabel(meta.latestQuarter)}.`,
  };
}

export default function ConsensusPage() {
  const meta = getMeta();
  // The default view (latest quarter, default filters) is rendered into the HTML from a slice of the board;
  // the full board still loads on the client and replaces it.
  const q = meta.latestQuarter;
  const initial = boardSlice(q, readData<ConsensusRow[]>(`consensus/${q}.json`));
  const funds = getFunds().map(({ slug, name, style, initials }) => ({ slug, name, style, initials }));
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
      <ConsensusBoard fundList={funds} initial={initial} />
    </div>
  );
}
