import type { Metadata } from "next";
import Link from "next/link";
import { Aside, Facts, List, P, Section, Steps } from "@/components/about/Prose";
import { PageHeader, Term } from "@/components/ui";
import { COVERAGE_MIN, SCORABLE_MIN } from "@/components/scorecard/util";
import { count, date, pct, quarterLabel } from "@/lib/format";
import { getFunds, getMeta, readData } from "@/lib/server-data";
import type { Fund } from "@/lib/types";

export function generateMetadata(): Metadata {
  return {
    title: "About the data",
    description:
      "How SEC Form 13F works, what it leaves out, and how Holdings Atlas turns the filings into fund pages, the Consensus Board and the Copycat Scorecard.",
  };
}

const TOC: [string, string][] = [
  ["what", "What Form 13F is"],
  ["who", "Who has to file"],
  ["delay", "Why the data is late"],
  ["missing", "What a 13F leaves out"],
  ["options", "Options are kept separate"],
  ["amendments", "Amendments"],
  ["units", "Thousands, then dollars"],
  ["tickers", "From CUSIP to ticker"],
  ["splits", "Stock splits"],
  ["sectors", "Sectors and the benchmark"],
  ["copycat", "How the Copycat Scorecard works"],
  ["funds", "The fund list"],
  ["freshness", "How fresh this is"],
  ["advice", "Not investment advice"],
];

/** Funds that changed filing entity: when the current CIK took over, read from the exported history. */
function successors() {
  const names: Record<string, string> = {
    greenlight: "David Einhorn's firm now files as DME Capital Management.",
    elliott: "Paul Singer's firm moved its filings to a new legal entity.",
    "pershing-square": "Bill Ackman's firm moved its filings to a new legal entity.",
  };
  const out: { slug: string; name: string; note: string; old: number[]; cur: number; since: string | null }[] = [];
  for (const slug of Object.keys(names)) {
    try {
      const f = readData<Fund>(`fund/${slug}.json`);
      const first = f.quarters.find((q) => q.cik === f.cik)?.q ?? null;
      out.push({ slug, name: f.name, note: names[slug], old: f.ciks.filter((c) => c !== f.cik), cur: f.cik, since: first });
    } catch {
      /* fund not in this export: skip it */
    }
  }
  return out;
}

export default function AboutPage() {
  const meta = getMeta();
  const funds = getFunds();
  const latest = meta.quarterInfo[meta.latestQuarter];
  const spx = meta.sp500Sectors;
  const succ = successors();
  /** the SEC accession number of the SPY filing, kept as a reference in the sources table */
  const spxAccession = spx?.source.match(/\d{10}-\d{2}-\d{6}/)?.[0] ?? null;
  const sourceRows = Object.entries(meta.sources);
  const sourceName: Record<string, string> = { holdings: "Holdings", tickers: "Tickers", sectors: "Sectors", prices: "Prices" };
  let n = 0;

  return (
    <div className="page-enter">
      <div className="mx-auto max-w-[680px]">
        <PageHeader
          eyebrow={<span className="text-[12px] font-medium uppercase tracking-[0.06em] text-muted">About the data</span>}
          title="How to read a 13F"
          sub="Everything on Holdings Atlas comes from one public SEC form. Here is what it shows, what it leaves out, and how we turn it into this site."
        />

        <nav aria-label="On this page" className="mb-16 rounded-[14px] border border-border bg-surface px-5 py-5">
          <div className="mb-3 text-[12px] font-medium uppercase tracking-[0.06em] text-muted">On this page</div>
          {/* Whole rows are the links: 40px tall on phones, compact from sm up. */}
          <ol className="-mx-2 grid gap-x-6 text-[14px] sm:grid-cols-2 sm:gap-y-0.5">
            {TOC.map(([id, label], i) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className="group flex min-h-10 items-center gap-3 rounded-[8px] px-2 text-text hover:bg-surface-2 sm:min-h-8"
                >
                  <span aria-hidden className="num w-5 shrink-0 text-[12px] text-faint group-hover:text-muted">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  {label}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="space-y-12">
          <Section id="what" n={++n} title="What Form 13F is">
            <P>
              Every quarter, large investment managers must tell the SEC what they own. The report is called Form{" "}
              <Term term="13F">13F</Term>. It lists each US-listed stock, ETF and listed option the manager held on the last day of the
              quarter: the company, its CUSIP identifier, the number of shares and their market value.
            </P>
            <P>
              The filings are public on SEC EDGAR as soon as the SEC accepts them. Holdings Atlas downloads them, cleans them up and
              turns them into something you can read in a minute.
            </P>
          </Section>

          <Section id="who" n={++n} title="Who has to file">
            <P>
              Any institutional manager with <strong>$100 million or more</strong> in qualifying US securities: hedge funds, mutual fund
              companies, banks, insurers, pension funds, endowments and family offices. A manager that crosses the line at the end of any
              month must file for that year&apos;s last quarter and for at least the first three quarters of the next year.
            </P>
            <P>
              We follow {meta.fundsTracked} of the best-known names. See <Link href="/funds/" className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">all funds</Link>.
            </P>
          </Section>

          <Section id="delay" n={++n} title="Why the data is late">
            <P>
              Managers have <strong>45 days</strong> after each quarter ends to file (the <Term term="filing deadline">filing deadline</Term>),
              and most file close to it. So a 13F shows what a fund owned weeks ago, not what it owns today. A stock listed at quarter
              end may have been sold the next morning.
            </P>
            {latest && (
              <Facts
                items={[
                  { label: "Latest quarter", value: quarterLabel(meta.latestQuarter), sub: <>Ended {date(latest.periodEnd)}</> },
                  { label: "Filing deadline", value: date(latest.deadline), sub: rolled(latest) ? "45 days after quarter end, moved to the next business day" : "45 days after the quarter ended" },
                  { label: "Filed so far", value: `${latest.filed} of ${meta.fundsTracked}`, sub: "tracked funds for this quarter" },
                ]}
              />
            )}
          </Section>

          <Section id="missing" n={++n} title="What a 13F leaves out">
            <P>A 13F is a partial picture. It only covers long positions in US-listed securities. Not included:</P>
            <List
              items={[
                { title: "Short positions", body: "Bets against a stock are not reported, so a fund that is heavily hedged can look far more bullish than it is." },
                { title: "Cash", body: "A fund sitting on a large cash pile looks fully invested." },
                { title: "Bonds and most debt", body: "Treasuries, corporate bonds and loans are not on the form (a few convertible notes are)." },
                { title: "Most non-US holdings", body: "Shares that trade only on foreign exchanges are left out. Foreign companies show up only through US listings or ADRs." },
                { title: "Private companies", body: "Venture and private-equity stakes stay invisible until the company goes public." },
              ]}
            />
            <P>That is why every percentage on this site is a share of the <strong>reported</strong> stock portfolio, not of the whole fund.</P>
          </Section>

          <Section id="options" n={++n} title="Options are kept separate">
            <P>
              Funds report listed puts and calls too, but a 13F gives the value of the <strong>underlying shares</strong>, not what the
              options cost. A $1 billion put line can be a cheap hedge. So <Term term="options">options</Term> are always labelled Put or
              Call, shown in their own list, and never counted in stock weights, overlaps or the Copycat Scorecard.
            </P>
          </Section>

          <Section id="amendments" n={++n} title="Amendments">
            <P>Managers sometimes file a corrected 13F (form 13F-HR/A). There are two kinds, and we treat them differently:</P>
            <List
              items={[
                { title: "Restatement", body: "Replaces the original list of holdings entirely." },
                {
                  title: "New holdings",
                  body: "Adds positions to the original. Often these are stakes the SEC let the manager keep confidential while it was still buying, which appear months later.",
                },
              ]}
            />
            <P>
              Amendments are applied in filing order. Notices without a holdings table are ignored. The Copycat Scorecard deliberately
              uses only the original filing, because that is all anyone could see on the day.
            </P>
          </Section>

          <Section id="units" n={++n} title="Thousands, then dollars">
            <P>
              Until the start of 2023, values on Form 13F were reported in <strong>thousands of dollars</strong>. Filings made from
              January 3, 2023 onwards report <strong>whole dollars</strong>. We convert by filing date, and check each filing&apos;s
              implied share price to catch the managers who used the wrong unit.
            </P>
          </Section>

          <Section id="tickers" n={++n} title="From CUSIP to ticker">
            <P>
              A 13F identifies each security by its nine-character CUSIP, not by ticker. We look every CUSIP up in{" "}
              <strong>OpenFIGI</strong>, the open identifier service, to find its ticker. A listed company is shown under a short name without its legal form
              (&ldquo;Microsoft&rdquo;, not &ldquo;Microsoft Corp&rdquo;), since the ticker beside it already identifies the security. When
              there is no match yet, the holding is shown under the full issuer name the fund filed, only re-capitalised for reading.
            </P>
            <P>Rows for the same security that a fund splits across sub-managers or voting authority are added together.</P>
          </Section>

          <Section id="splits" n={++n} title="Stock splits">
            <P>
              When a company splits its stock, a fund&apos;s share count jumps without any buying. We adjust share counts between quarters
              using split events from the price feed, or, for securities without one, a split detected from the filings themselves. A
              split never shows up as a big Add. Changes of less than 0.5% of shares count as Hold.
            </P>
          </Section>

          <Section id="sectors" n={++n} title="Sectors and the benchmark">
            <P>
              Each company&apos;s sector comes from its <strong>SEC SIC code</strong>, the industry code on its own SEC filings, grouped
              into familiar sectors. Holdings without a code on record yet are shown as &ldquo;Unclassified&rdquo;.
            </P>
            <P>
              The S&amp;P 500 sector mix used for comparison is built the same way from the holdings of the <Term term="SPY">SPY</Term>{" "}
              ETF, taken from its N-PORT filing to the SEC{spx ? <> (holdings as of {date(spx.period)})</> : null}. Same
              method on both sides, so the comparison is like for like.
            </P>
          </Section>

          <Section id="copycat" n={++n} title="How the Copycat Scorecard works">
            <P>
              The <Link href="/scorecard/" className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">Copycat Scorecard</Link> asks a
              simple question: if you had copied a fund the day its 13F became public, how would you have done?
            </P>
            <Steps
              items={[
                <>Wait for each quarter&apos;s original 13F. Its <strong>filing date</strong> is when the holdings became public.</>,
                <>Buy at the <strong>close of the next trading day</strong>, so no one trades on information they could not have had.</>,
                <>
                  Take the fund&apos;s <strong>top 10</strong> stock positions (no options). Names without a price that day are skipped
                  (no smaller holding takes their place). If less than <strong>{pct(COVERAGE_MIN, 0)}</strong> of the top-10 value can be priced, the filing
                  is <strong>unscorable</strong>: the copycat sits in cash (zero return) until the next filing, and that period is left out of the hit
                  rate.
                </>,
                <>Weight them two ways: <strong>equal</strong> (10% each) or by <strong>value</strong> (as in the filing).</>,
                <>Hold until the next filing, then rebalance. Compare the result with <Term term="SPY">SPY</Term> (adjusted close).</>,
              ]}
            />
            <P>
              The scorecard reports <Term term="CAGR">CAGR</Term>, maximum <Term term="drawdown">drawdown</Term>,{" "}
              <Term term="volatility">volatility</Term> and <Term term="hit rate">hit rate</Term>, plus <strong>price coverage</strong>:
              the average share of each filing&apos;s top-10 value that had a price on the copy date. A fund is ranked only if at
              least <strong>{pct(SCORABLE_MIN, 0)}</strong> of its filings could be copied. Funds below that are listed as not scored, with the reason,
              and get no rank, chart or return figure.
            </P>
            <P>
              One known gap: companies that were later bought out, merged or went bankrupt often have no price history in our source.
              They count as unpriced on the copy date, a common reason a fund cannot be scored, and a held stock that
              stops trading is kept at its last price, so a takeover premium or a final loss can be missed.
            </P>
            <Aside>
              Results are <strong className="font-medium text-text">historical and hypothetical</strong>. They ignore trading costs and
              taxes, hold long positions only (no shorts, and no cash except in unscorable periods) and say nothing about the future.
              Not investment advice.
            </Aside>
          </Section>

          <Section id="funds" n={++n} title="The fund list">
            <P>
              The {funds.length} funds were picked by hand for being well known and widely followed. Every filer ID (CIK) was checked
              against EDGAR. Some managers moved to a new legal entity over the years; we join the old and new filers into one history.
              If both filed for the same quarter, a filing that repeats the other is counted once, and genuinely separate holdings are
              added together.
            </P>
            {succ.length > 0 && (
              <List
                items={succ.map((s) => ({
                  title: (
                    <Link href={`/fund/${s.slug}/`} className="hover:underline hover:underline-offset-4">
                      {s.name}
                    </Link>
                  ),
                  body: (
                    <>
                      {s.note}
                      <span className="mt-1 block text-[13px] text-faint">
                        <span className="whitespace-nowrap">
                          CIK <span className="num">{s.old.join(", ")}</span> → <span className="num">{s.cur}</span>
                        </span>
                        {s.since ? <> · <span className="whitespace-nowrap">new filer from {quarterLabel(s.since)}</span></> : null}
                      </span>
                    </>
                  ),
                }))}
              />
            )}
          </Section>

          <Section id="freshness" n={++n} title="How fresh this is">
            <P>The data refreshes automatically, daily during filing season. This copy was built from:</P>
            <Facts
              items={[
                { label: "Data updated", value: date(meta.generatedAt), sub: `${meta.generatedAt.slice(11, 16)} UTC` },
                { label: "Latest filing", value: date(meta.latestFilingDate), sub: "Newest 13F in the data" },
                { label: "Stock pages", value: count(meta.stocks), sub: `Across ${meta.fundsTracked} tracked funds` },
              ]}
            />
            <dl className="divide-y divide-border overflow-hidden rounded-[14px] border border-border bg-surface text-[14px]">
              {sourceRows.map(([k, v]) => (
                <div key={k} className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] items-baseline gap-x-6 px-5 py-3">
                  <dt className="text-muted">{sourceName[k] ?? k}</dt>
                  <dd className="text-right text-text">{v}</dd>
                </div>
              ))}
              {spx && (
                <div className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] items-baseline gap-x-6 px-5 py-3">
                  <dt className="text-muted">S&amp;P 500 sectors</dt>
                  <dd className="text-right text-text">
                    SPY N-PORT, <span className="whitespace-nowrap">{date(spx.period)}</span>
                    {spxAccession && <span className="num mt-0.5 block text-[12px] text-faint">{spxAccession}</span>}
                  </dd>
                </div>
              )}
            </dl>
          </Section>

          <Section id="advice" n={++n} title="Not investment advice">
            <div className="rounded-[14px] border border-border-strong bg-surface px-5 py-6 sm:px-6">
              <p className="text-[17px] font-medium leading-snug text-text">Holdings Atlas is for information and education only.</p>
              <p className="mt-3 text-[15px] leading-relaxed text-muted">
                Nothing here is a recommendation to buy or sell anything. 13F data is delayed, incomplete and can contain errors; funds
                may have changed their positions long before you read this. Past and hypothetical results do not predict future
                returns. Do your own research, and consider talking to a licensed adviser before you invest.
              </p>
            </div>
          </Section>
        </div>
      </div>
    </div>
  );
}

/** True when the deadline was moved off a weekend or holiday (it is later than quarter end + 45 days). */
function rolled(info: { periodEnd: string; deadline: string }): boolean {
  return Date.parse(info.deadline) - Date.parse(info.periodEnd) > 45 * 86_400_000;
}
