import type { Metadata } from "next";
import GuessGame from "@/components/play/GuessGame";
import type { GameFund } from "@/components/play/deck";
import { getFunds, readData } from "@/lib/server-data";
import type { GameRound } from "@/lib/types";

export const metadata: Metadata = {
  title: "Guess the fund",
  description:
    "A mini-game: look at a real top-10 portfolio from an SEC Form 13F filing and guess which famous hedge fund owns it. Learn the investing styles as you go.",
};

export default function PlayPage() {
  const index = getFunds();
  // Only what the answer buttons and teaching note need travels to the client.
  const funds: GameFund[] = index.map((f) => ({
    slug: f.slug,
    name: f.name,
    manager: f.manager,
    style: f.style,
    description: f.description,
    initials: f.initials,
  }));
  // Filing date per round, for the data note (rounds themselves load client-side from game.json).
  const filed: Record<string, string> = {};
  // Stock positions in each round's filing: a fund with exactly 10 is shown whole, not as a "top 10" of 100%.
  const held: Record<string, number> = {};
  const bySlug = new Map(index.map((f) => [f.slug, f]));
  for (const r of readData<GameRound[]>("game.json")) {
    const fq = bySlug.get(r.slug)?.q[r.q];
    if (fq?.f) filed[`${r.slug}|${r.q}`] = fq.f;
    if (fq?.n) held[`${r.slug}|${r.q}`] = fq.n;
  }
  return <GuessGame funds={funds} filed={filed} held={held} />;
}
