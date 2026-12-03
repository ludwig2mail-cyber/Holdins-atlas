import type { Metadata } from "next";
import Link from "next/link";
import BattleView from "@/components/scorecard/BattleView";
import { DataNote, PageHeader, Term } from "@/components/ui";
import { getMeta, readData } from "@/lib/server-data";
import type { ScoreRow } from "@/lib/types";

export const metadata: Metadata = {
  title: "Head-to-head Battles",
  description:
    "Race two hypothetical copycat portfolios against each other and SPY: $10,000 copying each fund's top 10 13F holdings, from the same start date. Historical, not investment advice.",
};

export default function BattlePage() {
  const meta = getMeta();
  // Unscored funds stay pickable: the battle explains why they cannot be raced instead of hiding them.
  const rows = readData<ScoreRow[]>("scorecard.json");
  return (
    <div className="page-enter">
      <PageHeader
        eyebrow={<span className="text-[13px] font-medium text-muted">Historical · hypothetical</span>}
        title="Head-to-head"
        sub={
          <>
            Pick two funds. Each starts with $10,000 copying its top 10 holdings from the same day, rebalanced at every new{" "}
            <Term term="13F">13F</Term>. Who finishes ahead, and does either beat <Term term="SPY">SPY</Term>?
          </>
        }
        right={
          <Link href="/scorecard/" className="press inline-flex h-10 items-center rounded-full border border-border px-4 text-[13px] font-medium text-text hover:border-border-strong">
            ← Copycat Scorecard
          </Link>
        }
      />
      <div className="mb-6">
        <DataNote quarter={meta.latestQuarter} filed={meta.latestFilingDate} extra="full history, not tied to the quarter selector" />
      </div>
      <BattleView rows={rows} />
    </div>
  );
}
