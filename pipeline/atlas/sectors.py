"""Sectors from SEC data only.

ticker -> issuer CIK via sec.gov/files/company_tickers.json, then the issuer's SIC
code from its EDGAR submissions record, mapped to 11 broad sectors. The same
mapping is applied to the S&P 500 benchmark, which comes from the SPDR S&P 500
ETF Trust's latest N-PORT filing, so fund-vs-index comparisons are like for like.
"""
from __future__ import annotations

import json
import logging
import sqlite3
from concurrent.futures import ThreadPoolExecutor

from .edgar import _find_text, _local, _xml
from .net import FetchError, sec

log = logging.getLogger("atlas.sectors")
MONTH = 30 * 24 * 3600
SPY_CIK = 884394

# (low, high, sector): first match wins, so specific ranges come first.
SIC_SECTORS: list[tuple[int, int, str]] = [
    (6324, 6324, "Health Care"), (5122, 5122, "Health Care"), (8731, 8731, "Health Care"),
    (2830, 2836, "Health Care"), (3841, 3851, "Health Care"), (8000, 8099, "Health Care"),
    (6798, 6798, "Real Estate"), (6500, 6599, "Real Estate"),
    (6000, 6799, "Financials"),
    (4950, 4959, "Industrials"), (4900, 4999, "Utilities"),
    (4800, 4899, "Communication Services"), (2710, 2799, "Communication Services"),
    (7810, 7841, "Communication Services"), (7370, 7370, "Communication Services"),  # GOOGL, META
    (7320, 7320, "Financials"),  # credit bureaus / ratings
    (3570, 3579, "Technology"), (3660, 3679, "Technology"), (3820, 3829, "Technology"),
    (7370, 7379, "Technology"),
    (1300, 1399, "Energy"), (2900, 2999, "Energy"), (1200, 1299, "Energy"), (4610, 4619, "Energy"),
    (2840, 2844, "Consumer Staples"), (5140, 5149, "Consumer Staples"), (5400, 5499, "Consumer Staples"),
    (5912, 5912, "Consumer Staples"), (5331, 5331, "Consumer Staples"), (5399, 5399, "Consumer Staples"),
    (100, 999, "Consumer Staples"), (2000, 2199, "Consumer Staples"),
    (1000, 1099, "Materials"), (1400, 1499, "Materials"), (2400, 2499, "Materials"), (2600, 2699, "Materials"),
    (2800, 2899, "Materials"), (3200, 3399, "Materials"), (3410, 3412, "Materials"),
    (3711, 3716, "Consumer Discretionary"), (3751, 3751, "Consumer Discretionary"),
    (2300, 2399, "Consumer Discretionary"), (2500, 2599, "Consumer Discretionary"),
    (3100, 3199, "Consumer Discretionary"), (3630, 3652, "Consumer Discretionary"),
    (3940, 3949, "Consumer Discretionary"), (5200, 5999, "Consumer Discretionary"),
    (7000, 7099, "Consumer Discretionary"), (7200, 7299, "Consumer Discretionary"),
    (7900, 7999, "Consumer Discretionary"), (8200, 8299, "Consumer Discretionary"),
    (1500, 1799, "Industrials"), (3400, 3599, "Industrials"), (3600, 3699, "Industrials"),
    (3700, 3799, "Industrials"), (3800, 3899, "Industrials"), (4000, 4799, "Industrials"),
    (5000, 5199, "Industrials"), (7300, 7399, "Industrials"), (8700, 8799, "Industrials"),
]
ETF = "ETFs & Funds"


def sic_sector(sic: int | None) -> str | None:
    if not sic:
        return None
    for lo, hi, name in SIC_SECTORS:
        if lo <= sic <= hi:
            return name
    return "Other"


def ticker_index() -> dict[str, tuple[int, str]]:
    raw = json.loads(sec().get("https://www.sec.gov/files/company_tickers.json", ttl=7 * 24 * 3600))
    return {v["ticker"].upper().replace("-", "."): (int(v["cik_str"]), v["title"]) for v in raw.values()}


def issuer_profile(cik: int) -> dict | None:
    try:
        d = json.loads(sec().get(f"https://data.sec.gov/submissions/CIK{cik:010d}.json", ttl=6 * MONTH))
    except FetchError:
        return None
    return {"sic": int(d["sic"]) if d.get("sic") else None, "industry": d.get("sicDescription") or None,
            "name": d.get("name")}


def _sector_for(sec_type: str | None, sic: int | None) -> str | None:
    if sec_type in ("ETP", "Closed-End Fund", "Open-End Fund", "Mutual Fund", "Unit"):
        return ETF
    return sic_sector(sic)


def assign_sectors(con: sqlite3.Connection) -> None:
    idx = ticker_index()
    secs = [dict(r) for r in con.execute("SELECT * FROM securities WHERE ticker IS NOT NULL")]
    ciks = sorted({idx[s["ticker"]][0] for s in secs if s["ticker"] in idx})
    log.info("%d mapped securities, %d issuer CIKs to profile", len(secs), len(ciks))
    with ThreadPoolExecutor(6) as pool:
        profiles = dict(zip(ciks, pool.map(issuer_profile, ciks)))
    for s in secs:
        cik, title = idx.get(s["ticker"], (None, None))
        p = profiles.get(cik) if cik else None
        sic = p["sic"] if p else None
        sector = _sector_for(s["security_type"], sic)
        con.execute("UPDATE securities SET sector=?, industry=?, sic=?, issuer_cik=?, name=? WHERE cusip=?",
                    (sector, p["industry"] if p else None, sic, cik, title or s["name"], s["cusip"]))
    con.commit()
    benchmark_sectors(con, idx)


def benchmark_sectors(con: sqlite3.Connection, idx: dict) -> None:
    """S&P 500 sector weights from SPY's most recent N-PORT-P holdings report."""
    try:
        d = json.loads(sec().get(f"https://data.sec.gov/submissions/CIK{SPY_CIK:010d}.json", ttl=7 * 24 * 3600))
        r = d["filings"]["recent"]
        i = next(i for i, f in enumerate(r["form"]) if f == "NPORT-P")
        acc, period = r["accessionNumber"][i], r["reportDate"][i]
        body = sec().get(f"https://www.sec.gov/Archives/edgar/data/{SPY_CIK}/{acc.replace('-', '')}/primary_doc.xml")
    except (FetchError, StopIteration, KeyError) as e:
        log.warning("S&P 500 benchmark unavailable, keeping previous: %s", e)
        return
    root = _xml(body)
    by_cusip = {r["cusip"]: r["sector"] for r in con.execute("SELECT cusip, sector FROM securities")}
    weights: dict[str, float] = {}
    todo: list[tuple[float, int]] = []
    pending: list[tuple[float, str, str | None]] = []
    for inv in root.iter():
        if _local(inv.tag) != "invstOrSec":
            continue
        val = float(_find_text(inv, "valUSD") or 0)
        cusip = (_find_text(inv, "cusip") or "").upper()
        tick = None
        for el in inv.iter():
            if _local(el.tag) == "ticker":
                tick = (el.get("value") or "").upper().replace("-", ".")
        sector = by_cusip.get(cusip)
        if sector:
            weights[sector] = weights.get(sector, 0) + val
        else:
            pending.append((val, cusip, tick))
    # Constituents not in our securities table: ticker from the filing, else from OpenFIGI.
    from .figi import display_ticker, lookup
    figi = lookup([c for _, c, t in pending if c and t not in idx and len(c) == 9])
    for val, cusip, tick in pending:
        if tick not in idx and figi.get(cusip):
            tick = display_ticker(figi[cusip]["ticker"])
        if tick in idx:
            todo.append((val, idx[tick][0]))
        else:
            weights["Other"] = weights.get("Other", 0) + val
    with ThreadPoolExecutor(6) as pool:
        profs = list(pool.map(lambda t: issuer_profile(t[1]), todo))
    for (val, _), p in zip(todo, profs):
        s = sic_sector(p["sic"]) if p else None
        weights[s or "Other"] = weights.get(s or "Other", 0) + val
    total = sum(weights.values()) or 1
    out = {"source": f"SPDR S&P 500 ETF Trust N-PORT-P {acc}", "period": period,
           "weights": {k: v / total for k, v in sorted(weights.items(), key=lambda kv: -kv[1])}}
    con.execute("INSERT OR REPLACE INTO meta VALUES ('sp500_sectors', ?)", (json.dumps(out),))
    log.info("S&P 500 sectors from %s: %s", acc, {k: round(v, 3) for k, v in out["weights"].items()})
