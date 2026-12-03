import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import Link from "next/link";
import Script from "next/script";
import CommandPalette from "@/components/shell/CommandPalette";
import TopBar from "@/components/shell/TopBar";
import { date, quarterLabel } from "@/lib/format";
import { getMeta } from "@/lib/server-data";
import { QuarterProvider, THEME_SCRIPT } from "@/lib/state";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Holdings Atlas — What the smartest money owns", template: "%s · Holdings Atlas" },
  description: "What the world's top hedge funds and investors own, what they bought and sold each quarter, and where they agree. Built from SEC Form 13F filings.",
};

export const viewport: Viewport = {
  themeColor: [{ media: "(prefers-color-scheme: dark)", color: "#0b0d10" }, { color: "#0b0d10" }],
  colorScheme: "dark light",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const meta = getMeta();
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <head>
        <Script id="theme" strategy="beforeInteractive">{THEME_SCRIPT}</Script>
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
            <div className="mx-auto flex max-w-[1200px] flex-col gap-4 px-4 py-10 text-[12px] text-muted sm:flex-row sm:items-start sm:justify-between sm:px-6">
              <div className="max-w-md space-y-2">
                <div className="font-medium text-text">Holdings Atlas</div>
                <p>
                  Built from public SEC Form 13F filings. 13F data is delayed up to 45 days after each quarter and shows long US
                  positions only. Historical and hypothetical figures are not investment advice.
                </p>
              </div>
              <div className="space-y-1 sm:text-right">
                <div>Latest quarter: <span className="num text-text">{quarterLabel(meta.latestQuarter)}</span></div>
                <div>Data updated: <span className="num text-text">{date(meta.generatedAt)}</span></div>
                <div className="flex gap-4 pt-2 sm:justify-end">
                  <Link href="/about/" className="hover:text-text">About the data</Link>
                  <Link href="/watchlist/" className="hover:text-text">Watchlist</Link>
                </div>
              </div>
            </div>
          </footer>
          <CommandPalette />
        </QuarterProvider>
      </body>
    </html>
  );
}
