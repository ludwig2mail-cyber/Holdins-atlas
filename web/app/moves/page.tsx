import type { Metadata } from "next";
import MovesBoard from "@/components/moves/MovesBoard";
import { DEFAULT_KIND, MAX, type MovesInitial } from "@/components/moves/initial";
import { PageHeader } from "@/components/ui";
import { quarterLabel } from "@/lib/format";
import { getFunds, getMeta, readData } from "@/lib/server-data";
import type { QuarterFile } from "@/lib/types";

export function generateMetadata(): Metadata {
  const meta = getMeta();
  return {
    title: "Biggest moves",
    description: `The largest new positions, complete exits, increases and cuts made by ${meta.fundsTracked} tracked hedge funds, from SEC Form 13F filings. Latest: ${quarterLabel(meta.latestQuarter)}.`,
  };
}

// The default view (latest quarter, first category) renders into the HTML. The full quarter file and funds.json
// still load on the client for the other categories and quarters; this slice only bridges until they arrive.
function loadInitial(): MovesInitial | undefined {
  const q = getMeta().latestQuarter;
  let file: QuarterFile;
  try {
    file = readData<QuarterFile>(`quarter/${q}.json`);
  } catch {
    return undefined;
  }
  // Only the name, initials and filing date of the funds that moved this quarter (not all of funds.json).
  const movers = new Set(Object.values(file.moves).flatMap((list) => list.map((m) => m.f)));
  const funds: MovesInitial["funds"] = {};
  let lastFiled = "";
  for (const f of getFunds()) {
    const filed = f.q[q]?.f ?? null;
    if (filed && filed > lastFiled) lastFiled = filed;
    if (movers.has(f.slug)) funds[f.slug] = { name: f.name, initials: f.initials, filed };
  }
  return { q, moves: { [DEFAULT_KIND]: file.moves[DEFAULT_KIND].slice(0, MAX) }, funds, lastFiled: lastFiled || null };
}

export default function MovesPage() {
  return (
    <div className="page-enter">
      <PageHeader
        title="Biggest moves"
        sub="The largest single trades tracked funds made in one quarter, ranked by dollars. One fund, one stock, one card."
      />
      <MovesBoard initial={loadInitial()} />
    </div>
  );
}
