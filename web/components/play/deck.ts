// Deterministic round order and answer options for "Guess the fund".
// One random seed per browser session; everything else derives from it, so a reload
// continues the same deck instead of reshuffling.
import type { GameRound, Style } from "@/lib/types";

export interface GameFund {
  slug: string;
  name: string;
  manager: string;
  style: Style;
  description: string;
  initials: string;
}

/** Small, fast, good-enough PRNG (mulberry32). Returns floats in [0, 1). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rand: () => number): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Shuffled round indices where the same fund never appears within `gap` rounds of itself
 * (best effort: falls back gracefully when the deck is too small).
 */
export function buildDeck(rounds: GameRound[], seed: number, gap = 6): number[] {
  const rand = rng(seed);
  const pool = shuffle(rounds.map((_, i) => i), rand);
  const out: number[] = [];
  while (pool.length) {
    const recent = new Set(out.slice(-gap).map((i) => rounds[i].slug));
    let pick = pool.findIndex((i) => !recent.has(rounds[i].slug));
    if (pick < 0) pick = 0;
    out.push(pool.splice(pick, 1)[0]);
  }
  return out;
}

/**
 * The true fund plus three distractors, each preferably from a different style than the
 * answer and from each other, so the styles become learnable. Order is shuffled.
 */
export function pickOptions(answer: GameFund, funds: GameFund[], seed: number): GameFund[] {
  const rand = rng(seed);
  const others = shuffle(funds.filter((f) => f.slug !== answer.slug), rand);
  const chosen: GameFund[] = [];
  const usedStyles = new Set<Style>([answer.style]);
  for (const f of others) {
    if (chosen.length === 3) break;
    if (!usedStyles.has(f.style)) {
      chosen.push(f);
      usedStyles.add(f.style);
    }
  }
  for (const f of others) {
    if (chosen.length === 3) break;
    if (!chosen.includes(f)) chosen.push(f);
  }
  return shuffle([answer, ...chosen], rand);
}

/** Mix two integers into a new 32-bit seed. */
export function mix(a: number, b: number): number {
  return (Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35)) >>> 0;
}
