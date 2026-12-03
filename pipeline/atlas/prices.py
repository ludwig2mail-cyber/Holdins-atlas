"""Daily prices and split history behind a swappable PriceSource interface.

The default source is Yahoo Finance's public chart endpoint (adjusted close +
split events). To swap sources, implement PriceSource.history() and set
ATLAS_PRICE_SOURCE. Everything is cached; on failure the last good data stays.
"""
from __future__ import annotations

import json
import logging
import os
import sqlite3
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Protocol

from .config import START_PERIOD
from .net import CachedClient, FetchError

log = logging.getLogger("atlas.prices")
BENCHMARK = "SPY"


@dataclass
class History:
    dates: list[str] = field(default_factory=list)
    close: list[float] = field(default_factory=list)
    adj_close: list[float] = field(default_factory=list)
    splits: list[tuple[str, float]] = field(default_factory=list)  # (date, new shares per old share)


class PriceSource(Protocol):
    name: str

    def history(self, ticker: str, start: str) -> History | None: ...


class YahooSource:
    name = "yahoo"
    URL = "https://query1.finance.yahoo.com/v8/finance/chart/{sym}?period1={p1}&period2={p2}&interval=1d&events=split&includeAdjustedClose=true"

    def __init__(self) -> None:
        self.http = CachedClient("yahoo", per_second=4, headers={"User-Agent": "Mozilla/5.0 (HoldingsAtlas)"})

    def history(self, ticker: str, start: str) -> History | None:
        sym = ticker.replace(".", "-")
        p1 = int(datetime.fromisoformat(start).replace(tzinfo=timezone.utc).timestamp())
        url = self.URL.format(sym=sym, p1=p1, p2=9999999999)
        try:
            body = self.http.get(url, ttl=20 * 3600, cache_key=f"chart {sym} {start}", retries=3)
        except FetchError:
            return None
        try:
            res = json.loads(body)["chart"]["result"][0]
            ts = res.get("timestamp") or []
            q = res["indicators"]["quote"][0]["close"]
            adj = res["indicators"].get("adjclose", [{}])[0].get("adjclose") or q
        except (KeyError, IndexError, TypeError, json.JSONDecodeError):
            return None
        h = History()
        for t, c, a in zip(ts, q, adj):
            if c is None or a is None:
                continue
            h.dates.append(datetime.fromtimestamp(t, timezone.utc).strftime("%Y-%m-%d"))
            h.close.append(float(c))
            h.adj_close.append(float(a))
        for s in (res.get("events", {}).get("splits") or {}).values():
            if s.get("denominator"):
                h.splits.append((datetime.fromtimestamp(s["date"], timezone.utc).strftime("%Y-%m-%d"),
                                 s["numerator"] / s["denominator"]))
        return h


SOURCES = {"yahoo": YahooSource}


def source() -> PriceSource:
    return SOURCES[os.environ.get("ATLAS_PRICE_SOURCE", "yahoo")]()


def tickers_needed(con: sqlite3.Connection) -> list[str]:
    """Tickers the site uses: any filing's top 25 (covers copycat top-10s and stock pages) or held by 2+ funds lately.

    shortcut: long-tail quant positions get no price feed; their splits are inferred from the
    filings themselves (build.inferred_split). Widen this query if stock pages need them.
    """
    rows = con.execute("""
        WITH r AS (
          SELECT s.ticker, f.fund_slug, f.quarter,
                 ROW_NUMBER() OVER (PARTITION BY h.accession_no ORDER BY h.value_usd DESC) rk
          FROM holdings h JOIN filings f USING (accession_no) JOIN securities s USING (cusip)
          WHERE s.ticker IS NOT NULL AND h.put_call IS NULL)
        SELECT ticker FROM r WHERE rk <= 25
        UNION
        SELECT ticker FROM (SELECT ticker, quarter, COUNT(DISTINCT fund_slug) nf FROM r GROUP BY 1, 2) WHERE nf >= 3
    """).fetchall()
    return [BENCHMARK] + sorted({r[0] for r in rows} - {BENCHMARK})


def load_prices(con: sqlite3.Connection, tickers: list[str] | None = None) -> None:
    src = source()
    tickers = tickers or tickers_needed(con)
    start = START_PERIOD[:4] + "-01-01"
    log.info("fetching %d tickers from %s", len(tickers), src.name)
    ok = 0
    with ThreadPoolExecutor(4) as pool:
        for t, h in zip(tickers, pool.map(lambda t: src.history(t, start), tickers)):
            if not h or not h.dates:
                continue  # keep whatever was stored before
            ok += 1
            con.execute("DELETE FROM prices WHERE ticker=?", (t,))
            con.executemany("INSERT INTO prices VALUES (?,?,?,?)",
                            [(t, d, a, c) for d, c, a in zip(h.dates, h.close, h.adj_close)])
            con.execute("DELETE FROM splits WHERE ticker=?", (t,))
            con.executemany("INSERT OR REPLACE INTO splits VALUES (?,?,?)", [(t, d, r) for d, r in h.splits])
    con.commit()
    log.info("prices loaded for %d/%d tickers", ok, len(tickers))
    validate_prices(con)


def validate_prices(con: sqlite3.Connection) -> list[str]:
    """Drop a ticker's prices when they disagree with what the filings imply (value / shares at quarter end).

    Catches recycled tickers (a delisted company's symbol reused by another firm) and wrong mappings.
    The feed's close is split-adjusted, so later splits are undone before comparing.
    """
    from bisect import bisect_right
    from .edgar import quarter_end
    implied: dict[str, dict[str, float]] = {}
    for t, q, px in con.execute("""
        SELECT s.ticker, f.quarter, SUM(h.value_usd) / SUM(h.shares)
        FROM holdings h JOIN filings f USING (accession_no) JOIN securities s USING (cusip)
        WHERE s.ticker IS NOT NULL AND h.put_call IS NULL AND h.share_type = 'SH' AND h.shares > 0
        GROUP BY 1, 2"""):
        implied.setdefault(t, {})[q] = px
    bad = []
    for (t,) in con.execute("SELECT DISTINCT ticker FROM prices").fetchall():
        rows = con.execute("SELECT date, close FROM prices WHERE ticker=? ORDER BY date", (t,)).fetchall()
        splits = con.execute("SELECT date, ratio FROM splits WHERE ticker=?", (t,)).fetchall()
        days = [r[0] for r in rows]
        checks = []
        for q, px in implied.get(t, {}).items():
            d = quarter_end(q)
            i = bisect_right(days, d) - 1
            if i < 0 or days[i] < d[:8] + "01" or not px:
                continue  # no price within the quarter's last month
            raw = rows[i][1]
            for sd, r in splits:
                if sd > days[i]:
                    raw *= r
            checks.append(0.75 < raw / px < 1.33)
        if len(checks) >= 2 and sum(checks) < len(checks) / 2:
            bad.append(t)
    for t in bad:
        if t == BENCHMARK:
            continue
        con.execute("DELETE FROM prices WHERE ticker=?", (t,))
        con.execute("DELETE FROM splits WHERE ticker=?", (t,))
    con.commit()
    log.info("price check: dropped %d tickers whose prices disagree with the filings: %s", len(bad), ", ".join(bad[:30]))
    return bad
