"""CUSIP -> ticker via the free OpenFIGI mapping API (batched, cached, rate-limited).

Unmapped CUSIPs are kept with the issuer name from the filing, so nothing fails
for want of a ticker. Set OPENFIGI_API_KEY for a 10x higher rate limit.
"""
from __future__ import annotations

import json
import logging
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


def pick(data: list[dict]) -> dict | None:
    """Prefer the US composite listing of an equity; fall back to any listing with a ticker."""
    if not data:
        return None
    ranked = sorted(data, key=lambda d: (d.get("exchCode") != "US", d.get("marketSector") != "Equity",
                                         not d.get("ticker")))
    best = ranked[0]
    return best if best.get("ticker") else None


def display_ticker(t: str) -> str:
    return t.replace("/", ".").replace(" ", "").upper()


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


def _write_securities(con: sqlite3.Connection, cache: dict) -> None:
    issuers = {r[0]: r[1] for r in con.execute(
        "SELECT cusip, issuer FROM holdings GROUP BY cusip")}
    existing = {r["cusip"]: dict(r) for r in con.execute("SELECT * FROM securities")}
    rows = []
    for cusip, issuer in issuers.items():
        m = cache.get(cusip)
        old = existing.get(cusip, {})
        rows.append((cusip, display_ticker(m["ticker"]) if m else None, (m or {}).get("name") or issuer,
                     old.get("sector"), old.get("industry"), (m or {}).get("figi"), (m or {}).get("securityType"),
                     old.get("sic"), old.get("issuer_cik")))
    con.execute("DELETE FROM securities")
    con.executemany("INSERT INTO securities VALUES (?,?,?,?,?,?,?,?,?)", rows)
    con.execute("UPDATE holdings SET ticker = (SELECT ticker FROM securities s WHERE s.cusip = holdings.cusip)")
    mapped = sum(1 for r in rows if r[1])
    log.info("securities: %d total, %d with ticker", len(rows), mapped)
