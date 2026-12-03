import type { Metadata } from "next";
import Link from "next/link";
import SearchButton from "@/components/shell/SearchButton";

export const metadata: Metadata = { title: "Page not found" };

const PLACES = [
  { href: "/consensus/", title: "Consensus Board", sub: "Stocks that several funds bought in the same quarter" },
  { href: "/moves/", title: "Biggest Moves", sub: "The largest buys and sells, fund by fund" },
  { href: "/funds/", title: "All funds", sub: "Every tracked manager and what they own" },
  { href: "/scorecard/", title: "Copycat Scorecard", sub: "What copying each fund would have returned" },
];

export default function NotFound() {
  return (
    <div className="page-enter max-w-[720px] pt-6 sm:pt-12">
      <p className="text-[13px] font-medium text-muted">Error <span className="num">404</span></p>
      <h1 className="mt-3 text-balance text-[32px] font-semibold leading-[1.1] tracking-[-0.025em] text-text sm:text-[40px]">We couldn’t find that page.</h1>
      <p className="mt-4 max-w-[520px] text-[15px] leading-relaxed text-muted">
        The address may be mistyped, or the page may have moved. Search for a fund, manager or ticker, or pick up from one of the pages below.
      </p>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <SearchButton className="press inline-flex h-12 items-center justify-center gap-2 rounded-full bg-accent px-5 text-[14px] font-medium text-on-accent hover:brightness-110 sm:h-11">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          Search funds and stocks
        </SearchButton>
        <Link href="/" className="press inline-flex h-12 items-center justify-center rounded-full border border-border px-5 text-[14px] font-medium text-text hover:border-border-strong sm:h-11">
          Back to the home page
        </Link>
      </div>
      <nav aria-label="Popular pages" className="mt-14">
        <h2 className="mb-3 text-[12px] font-medium uppercase tracking-[0.06em] text-muted">Popular pages</h2>
        <ul className="divide-y divide-border overflow-hidden rounded-[14px] border border-border bg-surface">
          {PLACES.map((p) => (
            <li key={p.href}>
              <Link href={p.href} className="group flex items-center justify-between gap-4 px-5 py-4 transition-colors duration-150 hover:bg-surface-2 focus-visible:-outline-offset-2">
                <span className="min-w-0">
                  <span className="block text-[14px] font-medium text-text">{p.title}</span>
                  <span className="mt-0.5 block text-[13px] text-muted">{p.sub}</span>
                </span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden
                  className="shrink-0 text-faint transition-transform duration-150 ease-[var(--ease-out)] group-hover:translate-x-0.5 group-hover:text-text motion-reduce:transition-none">
                  <path d="m9 6 6 6-6 6" />
                </svg>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
