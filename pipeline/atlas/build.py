"""Effective quarterly portfolios, weights and quarter-over-quarter changes."""
from __future__ import annotations

import bisect
import logging
import sqlite3
from collections import defaultdict

from .config import Fund
from .edgar import quarter_end
from .ingest import effective_portfolios

log = logging.getLogger("atlas.build")
HOLD_TOLERANCE = 0.005  # share changes under 0.5% (rounding, cash-in-lieu after splits) count as HOLD
SPLIT_RATIOS = [2, 3, 4, 5, 6, 8, 10, 15, 20, 25, 30, 40, 50]


def prev_quarter(q: str) -> str:
    y, n = int(q[:4]), int(q[-1])
    return f"{y - 1}Q4" if n == 1 else f"{y}Q{n - 1}"


class Splits:
    def __init__(self, con: sqlite3.Connection):
        self.by: dict[str, list[tuple[str, float]]] = defaultdict(list)
        for r in con.execute("SELECT ticker, date, ratio FROM splits ORDER BY date"):
            self.by[r[0]].append((r[1], r[2]))
        self.have_prices = {r[0] for r in con.execute("SELECT DISTINCT ticker FROM prices")}

    def factor(self, ticker: str | None, after: str, upto: str) -> float | None:
        """Shares multiplier for splits with ex-date in (after, upto]; None if we have no data for ticker."""
        if not ticker or ticker not in self.have_prices:
            return None
        f = 1.0
        ev = self.by.get(ticker, [])
        i = bisect.bisect_right([d for d, _ in ev], after)
        for d, r in ev[i:]:
            if d > upto:
                break
            f *= r
        return f


def inferred_split(prev: dict, cur: dict) -> float:
    """Fallback for securities without a price feed: detect a split from the filings themselves.

    Requires both the implied price per share and the share count to move by the same
    standard split ratio, which a real trade almost never does.
    """
    if not (prev["shares"] and cur["shares"] and prev["value"] and cur["value"]):
        return 1.0
    p_ratio = (prev["value"] / prev["shares"]) / (cur["value"] / cur["shares"])
    s_ratio = cur["shares"] / prev["shares"]
    for k in SPLIT_RATIOS:
        for kk in (k, 1 / k):
            if abs(p_ratio / kk - 1) < 0.05 and abs(s_ratio / kk - 1) < 0.10:
                return kk
    return 1.0


def classify(shares_before: float | None, shares_after: float | None) -> str:
    if not shares_before:
        return "NEW"
    if not shares_after:
        return "EXIT"
    rel = (shares_after - shares_before) / shares_before
    if abs(rel) < HOLD_TOLERANCE:
        return "HOLD"
    return "ADD" if rel > 0 else "TRIM"


def build(con: sqlite3.Connection, funds: list[Fund]) -> None:
    secs = {r["cusip"]: dict(r) for r in con.execute("SELECT * FROM securities")}
    splits = Splits(con)
    for t in ("positions", "fund_quarters", "quarter_changes"):
        con.execute(f"DELETE FROM {t}")
    for fund in funds:
        ports = effective_portfolios(con, fund.slug)
        prev_rows: dict | None = None
        prev_q = None
        prev_stock_value = 0.0
        for q in sorted(ports):
            p = ports[q]
            # Combine rows that resolve to the same security (e.g. an old and a new CUSIP of one ticker).
            agg: dict[tuple, dict] = {}
            for r in p["rows"]:
                s = secs.get(r["cusip"], {})
                ticker = s.get("ticker")
                key = ticker or f"CUSIP:{r['cusip']}"
                k = (key, r["put_call"], r["share_type"])
                if k in agg:
                    agg[k]["shares"] += r["shares"]
                    agg[k]["value"] += r["value"]
                else:
                    agg[k] = {**r, "sec_key": key, "ticker": ticker}
            rows = list(agg.values())
            stock = [r for r in rows if not r["put_call"]]
            stock_value = sum(r["value"] for r in stock) or 0.0
            for r in rows:
                r["weight"] = r["value"] / stock_value if (stock_value and not r["put_call"]) else None
            con.executemany("INSERT INTO positions VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", [
                (fund.slug, q, r["sec_key"], r["cusip"], r["ticker"], r["issuer"], r["class"], r["shares"],
                 r["share_type"], r["value"], r["put_call"], r["weight"]) for r in rows])
            ranked = sorted(stock, key=lambda r: -r["value"])
            top10 = sum(r["weight"] or 0 for r in ranked[:10])

            turnover = None
            cur = {(r["sec_key"], r["share_type"]): r for r in stock}
            if prev_rows is not None and prev_q == prev_quarter(q):
                buys = sells = 0.0
                changes = []
                for k in set(cur) | set(prev_rows):
                    a, b = prev_rows.get(k), cur.get(k)
                    ref = b or a
                    factor = 1.0
                    if a and b:
                        f = splits.factor(ref["ticker"], quarter_end(prev_q), quarter_end(q))
                        factor = f if f is not None else inferred_split(a, b)
                    sb = a["shares"] * factor if a else 0.0
                    sa = b["shares"] if b else 0.0
                    if not sb and not sa:
                        continue  # zero-share rows on both sides: nothing to compare
                    ctype = classify(sb, sa)
                    if ctype == "NEW":
                        vd = b["value"] if b else 0.0
                    elif ctype == "EXIT":
                        vd = -a["value"] if a else 0.0
                    elif b["shares"]:
                        vd = (sa - sb) * b["value"] / b["shares"]
                    else:
                        vd = 0.0
                    if ctype != "HOLD":
                        buys += max(vd, 0)
                        sells += max(-vd, 0)
                    changes.append((p["cik"], fund.slug, q, ref["cusip"], ref["sec_key"], ref["ticker"], ref["issuer"],
                                    ctype, sb, sa, sa - sb, factor, a["value"] if a else 0.0, b["value"] if b else 0.0,
                                    vd, a["weight"] if a else 0.0, b["weight"] if b else 0.0))
                con.executemany("INSERT INTO quarter_changes VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", changes)
                avg = (stock_value + prev_stock_value) / 2
                turnover = min(buys, sells) / avg if avg else None
            con.execute("INSERT INTO fund_quarters VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)", (
                fund.slug, q, quarter_end(q), p["cik"], ",".join(p["accessions"]), p["first_filed_at"],
                p["last_filed_at"], sum(r["value"] for r in rows), stock_value, len(stock),
                len(rows) - len(stock), top10, turnover))
            prev_rows, prev_q, prev_stock_value = cur, q, stock_value
        log.info("built %-28s %d quarters", fund.slug, len(ports))
    con.commit()
