from __future__ import annotations

import sqlite3
from pathlib import Path

from .config import DB_PATH

SCHEMA = """
CREATE TABLE IF NOT EXISTS funds (
  slug TEXT PRIMARY KEY, cik INTEGER NOT NULL, predecessor_ciks TEXT,
  name TEXT, manager TEXT, style TEXT, description TEXT
);
-- One row per EDGAR 13F-HR / 13F-HR/A filing.
CREATE TABLE IF NOT EXISTS filings (
  accession_no TEXT PRIMARY KEY, cik INTEGER, fund_slug TEXT,
  period_of_report TEXT, quarter TEXT, filed_at TEXT, form_type TEXT,
  is_amendment INTEGER, amendment_type TEXT, report_type TEXT,
  total_value REAL,            -- USD, normalised (sum of parsed rows incl. options)
  cover_total_value REAL,      -- USD, cover page tableValueTotal after unit normalisation
  entry_total INTEGER, value_multiplier INTEGER, n_rows INTEGER
);
-- Holdings exactly as filed, combined per filing (duplicate CUSIP rows summed).
CREATE TABLE IF NOT EXISTS holdings (
  accession_no TEXT, cusip TEXT, ticker TEXT, issuer TEXT, class TEXT,
  shares REAL, share_type TEXT, value_usd REAL, put_call TEXT
);
CREATE INDEX IF NOT EXISTS holdings_acc ON holdings(accession_no);
CREATE TABLE IF NOT EXISTS securities (
  cusip TEXT PRIMARY KEY, ticker TEXT, name TEXT, sector TEXT, industry TEXT,
  figi TEXT, security_type TEXT, sic INTEGER, issuer_cik INTEGER
);
CREATE TABLE IF NOT EXISTS prices (ticker TEXT, date TEXT, adj_close REAL, close REAL, PRIMARY KEY (ticker, date));
CREATE TABLE IF NOT EXISTS splits (ticker TEXT, date TEXT, ratio REAL, PRIMARY KEY (ticker, date));
-- Effective quarter-end portfolio per fund after applying amendments.
CREATE TABLE IF NOT EXISTS positions (
  fund_slug TEXT, quarter TEXT, sec_key TEXT, cusip TEXT, ticker TEXT, issuer TEXT, class TEXT,
  shares REAL, share_type TEXT, value_usd REAL, put_call TEXT, weight REAL
);
CREATE INDEX IF NOT EXISTS positions_fq ON positions(fund_slug, quarter);
CREATE INDEX IF NOT EXISTS positions_key ON positions(sec_key, quarter);
CREATE TABLE IF NOT EXISTS fund_quarters (
  fund_slug TEXT, quarter TEXT, period TEXT, cik INTEGER, accessions TEXT,
  first_filed_at TEXT, last_filed_at TEXT, total_value REAL, stock_value REAL,
  n_positions INTEGER, n_options INTEGER, top10_weight REAL, turnover REAL,
  PRIMARY KEY (fund_slug, quarter)
);
CREATE TABLE IF NOT EXISTS quarter_changes (
  cik INTEGER, fund_slug TEXT, quarter TEXT, cusip TEXT, sec_key TEXT, ticker TEXT, issuer TEXT,
  change_type TEXT,            -- NEW / ADD / TRIM / EXIT / HOLD
  shares_before REAL,          -- split-adjusted to this quarter's share basis
  shares_after REAL, shares_delta REAL, split_factor REAL,
  value_before REAL, value_after REAL, value_delta REAL,
  weight_before REAL, weight_after REAL
);
CREATE INDEX IF NOT EXISTS qc_q ON quarter_changes(quarter);
CREATE INDEX IF NOT EXISTS qc_f ON quarter_changes(fund_slug, quarter);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
"""


def connect(path: Path = DB_PATH) -> sqlite3.Connection:
    path.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(path)
    con.row_factory = sqlite3.Row
    con.executescript(SCHEMA)
    # Tickers mapped before figi.display_ticker dropped OpenFIGI's '*' marker ('QRVO*')
    for t in ("securities", "holdings"):
        con.execute(f"UPDATE {t} SET ticker = NULLIF(REPLACE(REPLACE(ticker, '*', ''), ' ', ''), '') WHERE ticker GLOB '*[* ]*'")
    con.commit()
    return con
