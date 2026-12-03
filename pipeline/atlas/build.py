"""Effective quarterly portfolios, weights and quarter-over-quarter changes."""
from __future__ import annotations

import bisect
import itertools
import logging
import sqlite3
import statistics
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


def clean_split(r: float) -> bool:
    """Yahoo also reports spin-off price adjustments as splits (GE 1.281, DHR 1.128) though no share count changed.
    Real splits are p:q with small integers (3:2, 5:4) or n:1 / 1:n of any size (AMZN 20:1)."""
    x = max(r, 1 / r) if r > 0 else 0
    return any(p > q and (p <= 10 or q == 1) and abs(x * q / p - 1) < 1e-3 for q in range(1, 11) for p in [round(x * q)])


class Splits:
    def __init__(self, con: sqlite3.Connection):
        self.by: dict[str, list[tuple[str, float]]] = defaultdict(list)
        for r in con.execute("SELECT ticker, date, ratio FROM splits ORDER BY date"):
            if clean_split(r[2]):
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
    """Candidate split for a security without a price feed, from one holder's filings: both the implied
    price per share and the share count move by the same standard split ratio."""
    if not (prev["shares"] and cur["shares"] and prev["value"] and cur["value"]):
        return 1.0
    p_ratio = (prev["value"] / prev["shares"]) / (cur["value"] / cur["shares"])
    s_ratio = cur["shares"] / prev["shares"]
    for k in SPLIT_RATIOS:
        for kk in (k, 1 / k):
            if abs(p_ratio / kk - 1) < 0.05 and abs(s_ratio / kk - 1) < 0.10:
                return kk
    return 1.0


def consensus_split(holders: list[tuple[dict, dict]], price_ratio: float | None) -> float:
    """Split factor for one security and quarter from every fund that held it (in shares) in both quarters.

    A fund doubling down after a 50% drop looks like a 2:1 split on its own; a real split moves every
    holder's share count, so most holders must agree and the price across all holders must move too.
    """
    cands = [k for a, b in holders if (k := inferred_split(a, b)) != 1.0]
    if not cands:
        return 1.0
    k = max(set(cands), key=cands.count)
    s = [b["shares"] / a["shares"] for a, b in holders]
    if len(holders) == 1:
        (a, b), = holders
        p = (a["value"] / a["shares"]) / (b["value"] / b["shares"])
        ok = abs(p / k - 1) < 0.02 and abs(s[0] / k - 1) < 0.02
    else:
        ok = (sum(abs(x / k - 1) < 0.10 for x in s) >= 2 / 3 * len(s)
              and price_ratio is not None and abs(price_ratio / k - 1) < 0.05)
    return k if ok else 1.0


def infer_splits(holders: dict[tuple, list], prices: dict[tuple, list[float]]) -> dict[tuple, float]:
    """(sec_key, quarter) -> split factor, for securities without a price feed."""
    out = {}
    for (k, q), hs in holders.items():
        pa, pb = prices.get((k, prev_quarter(q))), prices.get((k, q))
        ratio = statistics.median(pa) / statistics.median(pb) if pa and pb else None
        if (f := consensus_split(hs, ratio)) != 1.0:
            out[(k, q)] = f
    return out


def by_key(stock: list[dict]) -> dict[str, dict]:
    """One entry per security, whatever SH/PRN labels its rows carry (filers flip them for the same CUSIP):
    shares = the SH count if any row is SH, else the principal amount; value and weight summed over all rows;
    bvalue = the value of the rows counted in shares, so bvalue / shares is a price."""
    groups: dict[str, list[dict]] = defaultdict(list)
    for r in stock:
        groups[r["sec_key"]].append(r)
    out: dict[str, dict] = {}
    for key, rows in groups.items():
        basis = "SH" if any(r["share_type"] == "SH" for r in rows) else rows[0]["share_type"]
        brows = [r for r in rows if r["share_type"] == basis]
        ref = max(brows, key=lambda r: r["value"])
        out[key] = {"sec_key": key, "cusip": ref["cusip"], "ticker": ref["ticker"], "issuer": ref["issuer"],
                    "basis": basis, "shares": sum(r["shares"] for r in brows), "bvalue": sum(r["value"] for r in brows),
                    "value": sum(r["value"] for r in rows), "weight": sum(r["weight"] or 0 for r in rows)}
    return out


def compare(a: dict | None, b: dict | None, factor: float = 1.0) -> tuple[str, float, float, float] | None:
    """(change_type, shares_before split-adjusted, shares_after, value_delta) for one security, or None."""
    if a and b and a["basis"] != b["basis"]:
        # SH one quarter, principal amount the other: the counts are in different units, so compare value
        rel = (b["value"] - a["value"]) / a["value"] if a["value"] else 1.0
        ctype = "HOLD" if abs(rel) < HOLD_TOLERANCE else "ADD" if rel > 0 else "TRIM"
        return ctype, a["shares"], b["shares"], b["value"] - a["value"]
    sb = a["shares"] * factor if a else 0.0
    sa = b["shares"] if b else 0.0
    if not sb and not sa:
        return None  # zero-share rows on both sides: nothing to compare
    ctype = classify(sb, sa)
    if ctype == "NEW":
        vd = b["value"] if b else 0.0
    elif ctype == "EXIT":
        vd = -a["value"] if a else 0.0
    else:
        vd = (sa - sb) * b["bvalue"] / b["shares"]
    return ctype, sb, sa, vd


def classify(shares_before: float | None, shares_after: float | None) -> str:
    if not shares_before:
        return "NEW"
    if not shares_after:
        return "EXIT"
    rel = (shares_after - shares_before) / shares_before
    if abs(rel) < HOLD_TOLERANCE:
        return "HOLD"
    return "ADD" if rel > 0 else "TRIM"


def diff(prev: dict[str, dict], cur: dict[str, dict], splits: dict[str, float]) -> dict[str, tuple]:
    """sec_key -> (change_type, shares_before, shares_after, value_delta, split_factor) between two by_key() maps.
    `splits` holds share multipliers; they apply only to securities held in shares in both quarters."""
    out = {}
    for k in cur.keys() | prev.keys():
        a, b = prev.get(k), cur.get(k)
        both_sh = a and b and a["basis"] == b["basis"] == "SH"  # bond principal never splits
        factor = splits.get(k, 1.0) if both_sh else 1.0
        if (c := compare(a, b, factor)) is not None:
            out[k] = (*c, factor)
    return out


def build(con: sqlite3.Connection, funds: list[Fund]) -> None:
    secs = {r["cusip"]: dict(r) for r in con.execute("SELECT * FROM securities")}
    splits = Splits(con)
    for t in ("positions", "fund_quarters", "quarter_changes"):
        con.execute(f"DELETE FROM {t}")
    books: dict[str, list[tuple]] = {}  # fund -> [(quarter, fund_quarters row without turnover, by_key(stock))]
    prices: dict[tuple, list[float]] = defaultdict(list)  # (sec_key, quarter) -> each holder's implied SH price
    for fund in funds:
        ports = effective_portfolios(con, fund.slug)
        books[fund.slug] = []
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
            cur = by_key(stock)
            for e in cur.values():
                if e["basis"] == "SH" and e["shares"] and e["bvalue"]:
                    prices[(e["sec_key"], q)].append(e["bvalue"] / e["shares"])
            books[fund.slug].append((q, (fund.slug, q, quarter_end(q), p["cik"], ",".join(p["accessions"]),
                                         p["first_filed_at"], p["last_filed_at"], sum(r["value"] for r in rows),
                                         stock_value, len(stock), len(rows) - len(stock), top10), cur))
        log.info("built %-28s %d quarters", fund.slug, len(ports))

    # Securities without a price feed: decide splits per (security, quarter) across all funds holding it.
    holders: dict[tuple, list] = defaultdict(list)
    for fund_slug, recs in books.items():
        for (pq, _, a_map), (q, _, b_map) in itertools.pairwise(recs):
            if pq != prev_quarter(q):
                continue
            for k, b in b_map.items():
                a = a_map.get(k)
                if (a and a["basis"] == b["basis"] == "SH" and b["ticker"] not in splits.have_prices
                        and a["shares"] and b["shares"] and a["bvalue"] and b["bvalue"]):
                    holders[(k, q)].append(({"shares": a["shares"], "value": a["bvalue"], "fund": fund_slug},
                                            {"shares": b["shares"], "value": b["bvalue"]}))
    inferred = infer_splits(holders, prices)

    for fund in funds:
        prev = None
        for q, fq, cur in books[fund.slug]:
            turnover = None
            if prev is not None and prev[0] == prev_quarter(q):
                prev_q, prev_map, prev_stock_value = prev
                ends = quarter_end(prev_q), quarter_end(q)
                factors = {k: f if (f := splits.factor(b["ticker"], *ends)) is not None else inferred.get((k, q), 1.0)
                           for k, b in cur.items() if k in prev_map}

                buys = sells = 0.0
                changes = []
                for k, (ctype, sb, sa, vd, factor) in diff(prev_map, cur, factors).items():
                    a, b = prev_map.get(k), cur.get(k)
                    ref = b or a
                    if ctype != "HOLD":
                        buys += max(vd, 0)
                        sells += max(-vd, 0)
                    changes.append((fq[3], fund.slug, q, ref["cusip"], k, ref["ticker"], ref["issuer"],
                                    ctype, sb, sa, sa - sb, factor, a["value"] if a else 0.0, b["value"] if b else 0.0,
                                    vd, a["weight"] if a else 0.0, b["weight"] if b else 0.0))
                con.executemany("INSERT INTO quarter_changes VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", changes)
                avg = (fq[8] + prev_stock_value) / 2
                turnover = min(buys, sells) / avg if avg else None
            con.execute("INSERT INTO fund_quarters VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)", (*fq, turnover))
            prev = (q, cur, fq[8])
    con.commit()
