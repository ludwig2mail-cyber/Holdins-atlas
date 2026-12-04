import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import Link from "next/link";
import CommandPalette from "@/components/shell/CommandPalette";
import TopBar from "@/components/shell/TopBar";
import { date, quarterLabel } from "@/lib/format";
import { getMeta } from "@/lib/server-data";
import { COMPARE_URL_SCRIPT } from "@/components/compare/compute";
import { QuarterProvider, THEME_SCRIPT, WATCHLIST_SCRIPT } from "@/lib/state";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Holdings Atlas — What the smartest money owns", template: "%s · Holdings Atlas" },
  description: "What the world's top hedge funds and investors own, what they bought and sold each quarter, and where they agree. Built from SEC Form 13F filings.",
};

// theme-color is written by THEME_SCRIPT (it follows the stored theme, not the OS)
export const viewport: Viewport = {
  colorScheme: "dark light",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const meta = getMeta();
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <head>
        {/* plain inline scripts (next/script's beforeInteractive runs only once the JS bootstraps): they must run before
            the static HTML's first paint. The root layout is hydrated, never re-rendered, so React never creates them. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: COMPARE_URL_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: WATCHLIST_SCRIPT }} />
      </head>
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2">
          Skip to content
        </a>
        <QuarterProvider meta={meta}>
          <TopBar />
          <main id="main" className="mx-auto min-h-[70vh] max-w-[1200px] px-4 pb-24 pt-10 sm:px-6 sm:pt-14">
            {children}
          </main>
          <footer className="border-t border-border">
            <div className="mx-auto grid max-w-[1200px] gap-8 px-4 py-10 text-[12px] leading-relaxed text-muted sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-12 sm:px-6 sm:py-12">
              <div className="max-w-md">
                <div className="mb-2 text-[13px] font-semibold text-text">Holdings Atlas</div>
                <p>
                  Built from public SEC Form 13F filings. 13F data is delayed up to 45 days after each quarter and shows long US
                  positions only. Historical and hypothetical figures are not investment advice.
                </p>
              </div>
              <div className="flex flex-col gap-4 sm:items-end">
                <dl className="grid grid-cols-[auto_auto] gap-x-3 gap-y-1 sm:text-right">
                  <dt>Latest quarter</dt>
                  <dd className="tabular-nums text-text">{quarterLabel(meta.latestQuarter)}</dd>
                  <dt>Newest filing</dt>
                  <dd className="tabular-nums text-text">{date(meta.latestFilingDate)}</dd>
                  <dt>Data updated</dt>
                  <dd className="tabular-nums text-text">{date(meta.generatedAt)}</dd>
                </dl>
                <nav aria-label="Footer" className="-mx-2 flex flex-wrap sm:max-w-[480px] sm:justify-end">
                  {[
                    ["/consensus/", "Consensus"],
                    ["/moves/", "Moves"],
                    ["/funds/", "Funds"],
                    ["/scorecard/", "Scorecard"],
                    ["/compare/", "Compare"],
                    ["/battle/", "Battles"],
                    ["/play/", "Guess the fund"],
                    ["/watchlist/", "Watchlist"],
                    ["/about/", "About the data"],
                  ].map(([href, label]) => (
                    <Link key={href} href={href} className="inline-flex h-10 items-center rounded-md px-2 hover:text-text sm:h-8">{label}</Link>
                  ))}
                </nav>
              </div>
            </div>
          </footer>
          <CommandPalette />
        </QuarterProvider>
      </body>
    </html>
  );
}
