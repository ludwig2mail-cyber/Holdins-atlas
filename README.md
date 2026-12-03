# Holdings Atlas

What the world's top hedge funds and investors own, what they bought and sold each quarter, and where many of them agree.
Every figure comes from SEC Form 13F filings on EDGAR. Tickers come from OpenFIGI, sectors from SEC SIC codes, and prices from Yahoo Finance.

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
export SEC_USER_AGENT="Your Name you@example.com"   # required by SEC fair-access rules
make install
make update        # download → parse → map → sectors → prices → compute → export JSON → test → build site
make dev           # http://localhost:3000
```

`make update` is incremental. Every HTTP response is cached in `data/cache/` and already-stored filings are skipped,
so later runs download only new filings. A first run takes about 10 minutes for SEC filings plus about 50 minutes of
CUSIP mapping. To make the mapping about 100× faster, set a free OpenFIGI key: `export OPENFIGI_API_KEY=...`
(get one at openfigi.com/api).

Individual steps: `make ingest map sectors prices build score export`. Tests: `make test`.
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
- **Copycat Scorecard**: buys a fund's top 10 stocks at the close of the first trading day after each original 13F filing date,
  rebalances at every new filing, and compares the result with SPY (adjusted close). It is hypothetical and historical,
  ignores costs and taxes, and is not investment advice.

See the site's "About the data" page for the plain-English version.
