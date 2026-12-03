"use client";
// Section 2: what they own. The scrubber here is local: it walks this fund's own history
// without moving the site-wide quarter.
import dynamic from "next/dynamic";
import { useState } from "react";
import { money, quarterLabel } from "@/lib/format";
import type { Fund } from "@/lib/types";
import { TreemapLegend } from "../charts/Treemap";
import TimeMachine from "../TimeMachine";
import { SectionHeading, Skeleton } from "../ui";

const Treemap = dynamic(() => import("../charts/Treemap"), { ssr: false, loading: () => <Skeleton className="h-[420px]" /> });

export function HoldingsMap({ fund, q, name }: { fund: Fund | undefined; q: string; name: string }) {
  // Local quarter, reset whenever the page's quarter changes (derived, no effect needed).
  const [local, setLocal] = useState<{ base: string; q: string }>({ base: q, q });
  const tq = local.base === q ? local.q : q;
  const quarters = fund?.quarters.map((x) => x.q) ?? [];
  const tiles = fund?.treemaps[tq] ?? [];
  const fq = fund?.quarters.find((x) => x.q === tq);

  return (
    <section aria-labelledby="holdings-map" className="mb-20">
      <SectionHeading
        id="holdings-map"
        title="What they own"
        sub={<>Top 30 positions. Tile size is the share of the stock portfolio; colour is what changed that quarter.</>}
        right={<TreemapLegend />}
      />
      <div className="rounded-[14px] border border-border bg-surface p-2">
        {!fund ? (
          <Skeleton className="h-[420px]" />
        ) : tiles.length ? (
          <Treemap tiles={tiles} height={420} ariaLabel={`Treemap of ${name}'s largest holdings in ${quarterLabel(tq)}`} />
        ) : (
          <div className="flex h-[420px] items-center justify-center text-[13px] text-muted">No stock positions reported for {quarterLabel(tq)}.</div>
        )}
      </div>
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
        {quarters.length > 1 ? (
          <TimeMachine className="min-w-0 flex-1" quarters={quarters} value={tq} onChange={(v) => setLocal({ base: q, q: v })} />
        ) : (
          <Skeleton className="h-9 flex-1" />
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[12px] text-muted">
        <span>
          {fq ? (
            <>
              <span className="num text-text">{quarterLabel(tq)}</span> · <span className="num">{money(fq.stockValue)}</span> across{" "}
              <span className="num">{fq.n.toLocaleString("en-US")}</span> positions
              {fq.n > tiles.length ? <> · largest {tiles.length} shown</> : null}
            </>
          ) : (
            " "
          )}
        </span>
        <span className="flex items-center gap-3">
          <span className="hidden sm:inline">Scrub to watch the portfolio change. Click a tile to open the stock.</span>
          {tq !== q && (
            <button
              type="button"
              onClick={() => setLocal({ base: q, q })}
              className="press rounded-full border border-border px-3 py-1 text-[12px] font-medium text-text hover:border-border-strong"
            >
              Back to {quarterLabel(q)}
            </button>
          )}
        </span>
      </div>
    </section>
  );
}
