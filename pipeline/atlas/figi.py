"""CUSIP -> ticker via the free OpenFIGI mapping API (batched, cached, rate-limited).

Unmapped CUSIPs are kept with the issuer name from the filing, so nothing fails
for want of a ticker. Set OPENFIGI_API_KEY for a 10x higher rate limit.
"""
from __future__ import annotations

import json
import logging
import re
import os
import sqlite3
import time

import httpx

from .config import CACHE_DIR

log = logging.getLogger("atlas.figi")
URL = "https://api.openfigi.com/v3/mapping"
CACHE = CACHE_DIR / "figi.json"


def _load_cache() -> dict:
    return json.loads(CACHE.read_text()) if CACHE.exists() else {}


def _save_cache(c: dict) -> None:
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    tmp = CACHE.with_suffix(".tmp")
    tmp.write_text(json.dumps(c))
    tmp.replace(CACHE)


US_EXCH = {"US", "UN", "UW", "UQ", "UR", "UA", "UP", "UF", "UV", "PQ", "UD", "UT", "UB", "UM", "UC"}


def is_us(entry: dict | None) -> bool:
    return bool(entry and entry.get("ticker") and entry.get("exchCode") in US_EXCH)


def pick(data: list[dict]) -> dict | None:
    """Prefer the US composite listing of an equity, then any US exchange, then anything with a ticker
    (non-US picks are kept in the cache but not used as tickers; see _write_securities)."""
    if not data:
        return None
    ranked = sorted(data, key=lambda d: (d.get("exchCode") != "US", d.get("exchCode") not in US_EXCH,
                                         d.get("marketSector") != "Equity", not d.get("ticker")))
    best = ranked[0]
    return best if best.get("ticker") else None


_SUFFIX = re.compile(r"\b(INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|LTD|LIMITED|PLC|NV|N V|SA|S A|AG|SE|LP|L P|LLC|"
                     r"HLDGS?|HOLDINGS?|GROUP|THE|CL A|CL B|CLASS A|CLASS B|COM|NEW|DEL|ORD|SHS|ADR|SPONSORED|SPON)\b")


_ABBR = {"INDS": "INDUSTRIES", "INTL": "INTERNATIONAL", "TECHNOLOGIES": "TECHNOLOGY", "TECH": "TECHNOLOGY",
         "SVCS": "SERVICES", "PHARMACEUTICALS": "PHARMACEUTICAL", "MFG": "MANUFACTURING", "FINL": "FINANCIAL",
         "COMMUNICATIONS": "COMMUNICATION", "ENTMT": "ENTERTAINMENT", "SYS": "SYSTEMS", "BANCORPORATION": "BANCORP"}


def norm_name(n: str) -> str:
    n = re.sub(r"\s+-\s+[A-Z]{1,3}$", "", (n or "").upper())  # filer suffixes like "ROKU INC - US" or "- A"
    n = re.sub(r"/[A-Z]{2,4}/?", " ", n)  # SEC state suffixes like /DE/ or /ON/
    n = re.sub(r"[^A-Z0-9 ]", " ", n)
    n = " ".join(_ABBR.get(w, w) for w in n.split())
    return " ".join(_SUFFIX.sub(" ", n).split())


def display_ticker(t: str) -> str:
    """'BRK/B' -> 'BRK.B'; drops OpenFIGI's marker '*' ('QRVO*') so the ticker matches prices and SEC's list."""
    return re.sub(r"[\s*]+", "", t.replace("/", ".")).upper()


def relevant_cusips(con: sqlite3.Connection) -> list[str]:
    """CUSIPs that matter for the site: >=0.1% of any filing, or held by 3+ funds. Ordered by importance."""
    rows = con.execute("""
        WITH w AS (
          SELECT h.cusip, f.fund_slug, h.value_usd / NULLIF(f.total_value, 0) AS wt
          FROM holdings h JOIN filings f USING (accession_no))
        SELECT cusip, MAX(wt) AS mw, COUNT(DISTINCT fund_slug) AS nf FROM w GROUP BY cusip
        HAVING mw >= 0.001 OR nf >= 3 ORDER BY nf DESC, mw DESC""").fetchall()
    return [r[0] for r in rows]


def lookup(cusips: list[str], cache: dict | None = None) -> dict:
    """Map CUSIPs through OpenFIGI, reusing and updating the on-disk cache. Returns the cache."""
    cache = _load_cache() if cache is None else cache
    key = os.environ.get("OPENFIGI_API_KEY")
    batch, pause = (100, 0.26) if key else (10, 2.45)
    headers = {"Content-Type": "application/json", **({"X-OPENFIGI-APIKEY": key} if key else {})}
    todo = [c for c in dict.fromkeys(cusips) if c not in cache]
    log.info("%d CUSIPs to map (%d cached)", len(todo), len(cache))
    client = httpx.Client(timeout=60)
    for i in range(0, len(todo), batch):
        chunk = todo[i:i + batch]
        for attempt in range(6):
            try:
                r = client.post(URL, headers=headers, json=[{"idType": "ID_CUSIP", "idValue": c} for c in chunk])
                if r.status_code == 429:
                    time.sleep(int(r.headers.get("ratelimit-reset", 60)) + 1)
                    continue
                r.raise_for_status()
                for c, res in zip(chunk, r.json()):
                    p = pick(res.get("data", []))
                    cache[c] = p and {k: p.get(k) for k in ("ticker", "name", "figi", "securityType", "exchCode", "marketSector")}
                break
            except httpx.HTTPError as e:
                log.warning("openfigi error %s; retrying", e)
                time.sleep(10 * (attempt + 1))
        if (i // batch) % 20 == 0:
            _save_cache(cache)
            log.info("  mapped %d/%d", min(i + batch, len(todo)), len(todo))
        time.sleep(pause)
    _save_cache(cache)
    return cache


def map_cusips(con: sqlite3.Connection) -> None:
    _write_securities(con, lookup(relevant_cusips(con)))


_NOT_STOCK = re.compile(r"NOTE|BOND|DEB|CONV|WARR|\bWTS?\b|\*W|RIGHT|\bRTS?\b|PFD|PREF|\bUNITS?\b")
_COMPOSITE = {"XS", "X9", "X2", "EO", "ER", "EU", "B1"}


def composite_ticker(m: dict | None) -> str | None:
    """Bloomberg multi-currency composites (e.g. TWTRUSD on XS) carry the delisted US ticker plus a currency;
    Mexico's exchange lists US stocks as the US ticker plus '*' (ROKU*)."""
    if m and m.get("exchCode") in ("MM", "MF", "MU"):
        t = re.fullmatch(r"([A-Z]{1,5})\*", m.get("ticker") or "")
        return t and t.group(1)
    if not m or m.get("exchCode") not in _COMPOSITE:
        return None
    t = re.fullmatch(r"([A-Z]{1,5})(USD|EUR|GBP|CHF)", m.get("ticker") or "")
    return t and t.group(1)


def _name_index() -> dict[str, str]:
    """Normalised SEC company title -> that company's primary ticker, where the name points to one company.

    SEC's company_tickers.json lists each company's primary ticker first (BN before its preferreds BNH, BAMGF...).
    """
    from .sectors import ticker_index
    primary: dict[int, str] = {}
    ciks: dict[str, set[int]] = {}
    for t, (cik, title) in ticker_index().items():
        primary.setdefault(cik, t)
        ciks.setdefault(norm_name(title), set()).add(cik)
    return {n: primary[next(iter(cs))] for n, cs in ciks.items() if n and len(cs) == 1}


def _write_securities(con: sqlite3.Connection, cache: dict) -> None:
    # The most common spelling across filers (one filer's typo or "- US" suffix shouldn't name a company).
    issuers: dict[str, tuple[str, str]] = {}
    for cusip, issuer, cls, _ in con.execute("""
            SELECT cusip, issuer, MAX(UPPER(class)) OVER (PARTITION BY cusip), COUNT(*) n
            FROM holdings GROUP BY cusip, issuer ORDER BY cusip, n DESC"""):
        issuers.setdefault(cusip, (issuer, cls or ""))
    existing = {r["cusip"]: dict(r) for r in con.execute("SELECT * FROM securities")}
    names = _name_index()
    rows = []
    by_name = 0
    for cusip, (issuer, cls) in issuers.items():
        m = cache.get(cusip)
        old = existing.get(cusip, {})
        if not is_us(m) and (_NOT_STOCK.search(cls) or (m or {}).get("marketSector") not in (None, "Equity")):
            m = None  # a bond, warrant, right or preferred: never borrow the common stock's ticker
        elif not is_us(m):
            # No US listing on OpenFIGI: fall back to an exact, unambiguous match with SEC's ticker list.
            t = (names.get(norm_name(issuer)) or composite_ticker(m)) if cusip in cache else None
            m = {"ticker": t, "name": issuer, "figi": (m or {}).get("figi"), "securityType": (m or {}).get("securityType")} if t else None
            by_name += bool(t)
        rows.append((cusip, display_ticker(m["ticker"]) if m else None, (m or {}).get("name") or issuer,
                     old.get("sector"), old.get("industry"), (m or {}).get("figi"), (m or {}).get("securityType"),
                     old.get("sic"), old.get("issuer_cik")))
    con.execute("DELETE FROM securities")
    con.executemany("INSERT INTO securities VALUES (?,?,?,?,?,?,?,?,?)", rows)
    recycled = unrecycle_tickers(con, {c: i for c, (i, _) in issuers.items()})
    con.execute("UPDATE holdings SET ticker = (SELECT ticker FROM securities s WHERE s.cusip = holdings.cusip)")
    mapped = sum(1 for r in rows if r[1])
    log.info("securities: %d total, %d with ticker (%d without a US OpenFIGI listing, %d recycled tickers taken off "
             "an older company)", len(rows), mapped - recycled, by_name, recycled)


_GENERIC = {"INC", "CORP", "CO", "LTD", "PLC", "HOLDINGS", "GROUP", "CLASS", "CL", "COM", "THE", "NEW", "TR", "SA", "NV",
            "AG", "LP", "LLC", "TECHNOLOGIES", "INTERNATIONAL", "THERAPEUTICS"}


def _qi(q: str) -> int:
    return int(q[:4]) * 4 + int(q[-1])


def recycled_cusips(spans: list[tuple[str, str, str, str]]) -> set[str]:
    """CUSIPs that only borrowed a ticker later reused by another company.

    spans: (cusip, first quarter held, last quarter held, issuer name) for every CUSIP OpenFIGI gave one ticker. An
    older CUSIP loses the ticker when the next one starts after a gap of at least a full quarter and the two issuer
    names share no distinctive word ('L BRANDS' 2018-21, then 'LANDBRIDGE' 2024-). A rename keeps it: it runs on
    without a gap (K12 -> Stride) or keeps a word (Seattle Genetics -> Seagen is contiguous anyway).
    """
    out: set[str] = set()
    spans = sorted(spans, key=lambda x: x[1])
    for (c0, _, b0, n0), (_, a1, _, n1) in zip(spans, spans[1:]):
        words = lambda n: set(norm_name(n).split()) - _GENERIC
        if _qi(a1) - _qi(b0) >= 2 and not (words(n0) & words(n1)):
            out.add(c0)
    return out


def unrecycle_tickers(con: sqlite3.Connection, issuers: dict[str, str]) -> int:
    """issuers: the most common filer spelling per CUSIP."""
    spans: dict[str, list] = {}
    for t, cusip, a, b in con.execute("""
            SELECT s.ticker, h.cusip, MIN(f.quarter), MAX(f.quarter)
            FROM holdings h JOIN filings f USING (accession_no) JOIN securities s ON s.cusip = h.cusip
            WHERE s.ticker IS NOT NULL GROUP BY s.ticker, h.cusip"""):
        spans.setdefault(t, []).append((cusip, a, b, issuers.get(cusip) or ""))
    gone = set().union(*(recycled_cusips(v) for v in spans.values() if len(v) > 1))
    con.executemany("""UPDATE securities SET ticker = NULL, name = ?, sector = NULL, industry = NULL, sic = NULL,
                       issuer_cik = NULL WHERE cusip = ?""", [(issuers.get(c), c) for c in gone])
    return len(gone)
