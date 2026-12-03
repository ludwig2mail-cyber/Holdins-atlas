import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFunds, getMeta, getSearch, readData } from "@/lib/server-data";
import type { StockFile } from "@/lib/types";
import { PageHeader, StarButton } from "@/components/ui";
import StockView from "@/components/stock/StockView";
import type { FundRef } from "@/components/stock/types";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return getSearch().stocks.map((s) => ({ slug: s.s }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const st = getSearch().stocks.find((x) => x.s === slug);
  if (!st) return { title: "Stock" };
  const label = st.t ? `${st.t} · ${st.n}` : st.n;
  return {
    title: label,
    description: `Which tracked hedge funds own ${st.n}${st.t ? ` (${st.t})` : ""}, what they bought and sold each quarter, and how ownership changed over time. From SEC Form 13F filings.`,
  };
}

function loadStock(slug: string): StockFile | null {
  try {
    return readData<StockFile>(`stock/${slug}.json`);
  } catch {
    return null;
  }
}

export default async function StockPage({ params }: Props) {
  const { slug } = await params;
  const file = loadStock(slug);
  if (!file) notFound();

  // Only the funds that ever held this stock travel to the client (not all of funds.json).
  const held = new Set(Object.values(file.holders).flatMap((rows) => rows.map((r) => r.f)));
  const funds: Record<string, FundRef> = {};
  const index = getFunds();
  for (const f of index) if (held.has(f.slug)) funds[f.slug] = { name: f.name, style: f.style, initials: f.initials };

  // When the holders' 13F filings for each quarter were filed (earliest, latest), for the DataNote.
  const bySlug = new Map(index.map((f) => [f.slug, f]));
  const filed: Record<string, [string, string]> = {};
  for (const [q, rows] of Object.entries(file.holders)) {
    const dates = rows
      .filter((r) => r.c !== "EXIT")
      .map((r) => bySlug.get(r.f)?.q[q]?.f)
      .filter((d): d is string => !!d)
      .sort();
    if (dates.length) filed[q] = [dates[0], dates[dates.length - 1]];
  }

  // The default view (latest quarter) renders into the HTML; other quarters' holders come with the full file.
  const latest = getMeta().latestQuarter;
  const initial: StockFile = { ...file, holders: latest in file.holders ? { [latest]: file.holders[latest] } : {} };

  const ticker = file.t || null;
  const classification = [file.sector, file.industry].filter(Boolean).join(" · ");

  return (
    <div className="page-enter">
      <PageHeader
        eyebrow={
          ticker ? (
            <span className="fig inline-block text-[22px] font-semibold leading-none tracking-[-0.02em] text-accent sm:text-[26px]">{ticker}</span>
          ) : (
            <span className="text-[12px] font-medium uppercase tracking-[0.06em] text-muted">Stock</span>
          )
        }
        title={file.n}
        sub={
          classification ? (
            <>
              {classification}{" "}
              {/* wraps as one unit, flush left, instead of splitting "(industry from / SEC SIC code)" */}
              <span className="inline-block whitespace-nowrap text-[12px] text-muted">(industry from SEC SIC code)</span>
            </>
          ) : (
            "Sector not classified"
          )
        }
        right={<StarButton kind="stocks" id={file.slug} label={ticker ?? file.n} />}
      />
      <StockView slug={file.slug} ticker={ticker} name={file.n} funds={funds} filed={filed} initial={initial} initialQ={latest} />
    </div>
  );
}
