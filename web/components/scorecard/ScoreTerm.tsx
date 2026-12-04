"use client";
// Scorecard-only glossary tooltips: ui.tsx's <Term>, with explanations that belong to the copycat method
// (ui.tsx's GLOSSARY is shared and stays untouched).
import { Term } from "../ui";
import { COVERAGE_MIN, SCORABLE_MIN } from "./util";

const p = (v: number) => `${Math.round(v * 100)}%`;

export const SCORE_GLOSSARY = {
  "price coverage": `For each filing, the share of its top-10 value that had a market price on the day the copy would have bought it, averaged over all filings. Below ${p(COVERAGE_MIN)} on a given day, the copy holds cash until the next filing.`,
  "not scored": `Fewer than ${p(SCORABLE_MIN)} of this fund's filings had at least ${p(COVERAGE_MIN)} of their top-10 value priced on the copy date, so any result would mostly measure missing prices, not the fund.`,
  "in cash": `Filings whose top 10 was less than ${p(COVERAGE_MIN)} priced on the copy date. The copy holds cash (no return) until the next filing, and those periods are left out of the hit rate.`,
} as const;
export type ScoreTermKey = keyof typeof SCORE_GLOSSARY;

export function ScoreTerm({ term, children }: { term: ScoreTermKey; children?: React.ReactNode }) {
  return <Term term={term} text={SCORE_GLOSSARY[term]}>{children}</Term>;
}
