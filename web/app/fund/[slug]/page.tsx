import type { Metadata } from "next";
import { notFound } from "next/navigation";
import FundView from "@/components/fund/FundView";
import { getFunds, readData } from "@/lib/server-data";
import type { Fund } from "@/lib/types";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return getFunds().map((f) => ({ slug: f.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const f = getFunds().find((x) => x.slug === slug);
  if (!f) return { title: "Fund not found" };
  return {
    title: `${f.name} holdings`,
    description: `What ${f.name} (${f.manager}) owns and what it bought and sold each quarter, from SEC Form 13F filings. ${f.description}`,
  };
}

export default async function FundPage({ params }: Props) {
  const { slug } = await params;
  const entry = getFunds().find((x) => x.slug === slug);
  if (!entry) notFound();
  // Only the small per-quarter summary travels with the HTML so the header renders on the server;
  // the full fund file (treemaps, history, sectors, scorecard) loads on the client.
  const quarters = readData<Fund>(`fund/${slug}.json`).quarters;
  return <FundView entry={entry} quarters={quarters} />;
}
