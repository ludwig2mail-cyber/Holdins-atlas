# Holdings Atlas

**Start it:** `make dev`, then open http://localhost:3000 (the next free port if 3000 is busy; the command prints the link).
It installs the web dependencies and builds the data on first use if they are missing.

What the world's top hedge funds and investors own, what they bought and sold each quarter, and where many of them agree.
Every figure comes from SEC Form 13F filings on EDGAR. Tickers come from OpenFIGI (with SEC's own ticker list as a fallback),
sectors from SEC SIC codes, and prices from Yahoo Finance.

```
funds.yaml            the curated fund list (name, CIK, manager, style, description)
pipeline/atlas/       Python data pipeline → data/atlas.db (SQLite) + web/public/data/*.json
pipeline/tests/       correctness tests (unit + checks against real SEC data)
web/                  Next.js (App Router) static site: Tailwind, ECharts, Motion, Fuse.js
.github/workflows/    scheduled refresh (daily in filing season)
```

## Run it

Requirements: Python 3.11+, Node 20+.

```bash
cp .env.example .env   # then set SEC_USER_AGENT="Your Name you@example.com" (required by SEC fair-access rules)
make install
make update            # download → parse → map → sectors → prices → compute → export JSON → test → build site
make dev               # http://localhost:3000
```

`make` and the pipeline read `.env`; variables already set in your shell take precedence.

`make update` is incremental. Every HTTP response is cached in `data/cache/` and already-stored filings are skipped,
so later runs download only new filings. A first run takes about 10 minutes for SEC filings plus about 50 minutes of
CUSIP mapping. To make the mapping about 100× faster, set a free OpenFIGI key as `OPENFIGI_API_KEY` in `.env`
(get one at openfigi.com/api).

Individual steps: `make ingest map sectors prices build score export`. Tests: `make test`.
Environment variables: `SEC_USER_AGENT` (required), `OPENFIGI_API_KEY` (optional), `ATLAS_PRICE_SOURCE` (default `yahoo`;
add another source class in `pipeline/atlas/prices.py` to swap it), `ATLAS_DB` and `ATLAS_WEB_DATA` (to build into another
database or output folder).
Sample output (a fund's top 10 and biggest moves): `make sample` or `cd pipeline && python -m atlas.sample pershing-square`.

The site is a static export (`web/out/`). Deploy it to Vercel with root directory `web` and the default Next.js settings.

## Add a fund

1. Find the manager's CIK on EDGAR (company search, filings of type 13F-HR). Check it with
   `https://data.sec.gov/submissions/CIK##########.json`: the `name` should match and there should be 13F-HR filings.
   Never guess a CIK.
2. Add an entry to `funds.yaml`: `slug`, `name`, `cik`, `manager`, `style`
   (value / activist / macro / quant / growth / multi-strategy), and a one-line `description`.
   If the manager filed under an older entity, list it in `predecessor_ciks`.
3. Run `make update`.

## Update the data

- Locally, run `make update`.
- Automatically, `.github/workflows/update.yml` runs daily in the filing-season months (Jan–Feb, Apr–May, Jul–Aug, Oct–Nov)
  and weekly otherwise. It restores the cache, refreshes the data, runs the tests, builds the site and commits changed JSON,
  which triggers a redeploy. Set the repository variable `SEC_USER_AGENT`. `OPENFIGI_API_KEY` is an optional secret.
- If the SEC or a price source fails, the last good copy is reused, and the export is swapped in only after it succeeds.
  The site always shows its "data updated" date.

## How the data is handled

- **Units**: before 2023-01-03, 13F values were reported in thousands of dollars; after that, in dollars. Values are normalised
  by filing date, with a check on each filing's implied share price for filers that used the wrong unit.
- **Amendments**: amendments are applied in filing order. A `RESTATEMENT` replaces the holdings; `NEW HOLDINGS` adds rows
  (for example positions first filed confidentially). Notices without a holdings table are ignored.
- **Duplicates**: rows for the same CUSIP / put-call / share type (from sub-managers or voting authority) are summed within each filing.
- **Options**: put and call rows are kept separate, labelled, and never counted in stock weights.
- **Splits**: share counts are split-adjusted between quarters, using price-feed split events or, for securities without a feed,
  a split detected from the filings themselves. A split never shows up as a big ADD.
- **Filer typos**: a row whose shares and value were typed in each other's columns is swapped back, but only when its
  price is over 50x away from at least three other filers' median for that security and quarter, and the swap (in the
  units it was filed in) lands within 2x of it. Each repair is logged; today it is one row (Oaktree, Indivior, Q3 2025).
- **Tickers**: each CUSIP is mapped with OpenFIGI, and only a US listing is accepted as its ticker. Companies OpenFIGI has
  no US listing for (many non-US-domiciled firms, and delisted ones) fall back to an exact, unambiguous name match against
  SEC's ticker list, then to the US ticker carried by OpenFIGI's composite or Mexican listings. Bonds, warrants and
  preferreds never borrow a common stock's ticker. Unmapped securities show the issuer name. A ticker later reused by an
  unrelated company (a gap of a quarter or more, and no name in common: L Brands' `LB`, now LandBridge) stays with the
  current company; the older CUSIP shows its issuer name. Listed companies are shown without the legal form
  ("Microsoft", "Amazon.com"); unlisted ones keep their full filed name.
- **Prices**: adjusted closes for SPY and every ticker that is in a fund's top 25 or held by 3+ funds in a quarter. A ticker's
  prices are dropped when they disagree with the prices implied by the filings (catches tickers reused by another company).
- **Multiple filing entities**: when two CIKs of one manager both file holdings for a quarter, their books are merged unless
  one duplicates the other or is a placeholder.
- **Stock pages**: one per stock that is at least 0.1% of 3+ funds' portfolios in the last two years, or in any fund's top 10.
- **Copycat Scorecard**: buys a fund's top 10 stocks at the close of the first trading day after each original 13F filing date,
  rebalances at every new filing, and compares the result with SPY (adjusted close). If less than 80% of a filing's top-10
  value has a price on the copy date (often because a company has since been delisted), the copy holds cash until the next
  filing and that period is left out of the hit rate. Funds with fewer than 60% copyable filings are listed as not scored.
  It is hypothetical and historical, ignores costs and taxes, and is not investment advice.
- **Sectors** come from SEC SIC codes mapped to GICS-like groups, so they are close to, but not the same as, official GICS sectors.
  The S&P 500 comparison uses SPY's latest N-PORT filing.

See the site's "About the data" page for the plain-English version.
