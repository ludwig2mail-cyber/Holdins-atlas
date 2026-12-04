"""Effective quarterly portfolios, weights and quarter-over-quarter changes."""
from __future__ import annotations

import bisect
import itertools
import logging
import math
import re
import sqlite3
import statistics
from collections import defaultdict

from .config import Fund
from .edgar import quarter_end
from .ingest import effective_portfolios

log = logging.getLogger("atlas.build")
HOLD_TOLERANCE = 0.005  # share changes under 0.5% (rounding, cash-in-lieu after splits) count as HOLD
SPLIT_RATIOS = [2, 3, 4, 5, 6, 8, 10, 15, 20, 25, 30, 40, 50]
# Plain index ETFs (not leveraged, inverse, crypto or commodity products) never halve or double in a quarter.
INDEX_FUND = re.compile(r"\bETF\b|ISHARES|SPDR|SELECT SECTOR|VANGUARD|SCHWAB STRATEGIC|EXCH(ANGE|NG)? TRADED")
NOT_INDEX = re.compile(r"PROSHARES|DIREXION|GRANITESHARES|TIDAL|T REX|TRADR|LEVERAGE|ULTRA|\b[23]X\b|INVERSE|SHORT|BEAR|BULL"
                       r"|DAILY|BITCOIN|ETHER|CRYPTO|VIX|VOLATIL|YIELDMAX|OIL|GAS|GOLD|SILVER|PALLADIUM|PLATINUM|URANIUM|RUSSIA")


def prev_quarter(q: str) -> str:
    y, n = int(q[:4]), int(q[-1])
    return f"{y - 1}Q4" if n == 1 else f"{y}Q{n - 1}"


def clean_split(r: float) -> bool:
    """Yahoo also reports spin-off price adjustments as splits (GE 1.281, DHR 1.128) though no share count changed.
    Real splits are p:q with small integers (3:2, 5:4) or n:1 / 1:n of any size (AMZN 20:1). Ratios are stored as
    numerator / denominator, so a real one is exact; MTCH 3.502 (the IAC separation) is not 7:2."""
    x = max(r, 1 / r) if r > 0 else 0
    return any(p > q and (p <= 10 or q == 1) and abs(x * q / p - 1) < 1e-9 for q in range(1, 11) for p in [round(x * q)])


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


def is_index_fund(name: str) -> bool:
    return bool(INDEX_FUND.search(name.upper())) and not NOT_INDEX.search(name.upper())


def consensus_split(holders: list[tuple[dict, dict]], price_ratio: float | None, index_fund: bool = False) -> float:
    """Split factor for one security and quarter from every fund that held it (in shares) in both quarters.

    A fund doubling down after a 50% drop looks like a 2:1 split on its own (quant books do it all the time:
    Under Armour 2022Q2, Boyd Gaming 2020Q1), so most holders must agree and the price across all holders must
    move too. A plain index fund cannot drop 50% in a quarter, so there the price move is the evidence and one
    holder that moved by k confirms the ratio, unless another holder kept its count (Schwab ETFs, Oct 2024).
    """
    cands = [k for a, b in holders if (k := inferred_split(a, b)) != 1.0]
    if not cands:
        return 1.0
    k = max(set(cands), key=cands.count)
    s = [b["shares"] / a["shares"] for a, b in holders]
    if index_fund:
        ok = (price_ratio is not None and abs(price_ratio / k - 1) < 0.05
              and not any(abs(x - 1) < 0.10 for x in s))
    elif len(holders) == 1:
        (a, b), = holders
        p = (a["value"] / a["shares"]) / (b["value"] / b["shares"])
        ok = abs(p / k - 1) < 0.02 and abs(s[0] / k - 1) < 0.02
    else:
        ok = (sum(abs(x / k - 1) < 0.10 for x in s) >= 2 / 3 * len(s)
              and price_ratio is not None and abs(price_ratio / k - 1) < 0.05)
    return k if ok else 1.0


def infer_splits(holders: dict[tuple, list], prices: dict[tuple, list[float]],
                 index_funds: set[str] = frozenset()) -> dict[tuple, float]:
    """(sec_key, quarter) -> split factor, for securities without a price feed."""
    out = {}
    for (k, q), hs in holders.items():
        pa, pb = prices.get((k, prev_quarter(q))), prices.get((k, q))
        ratio = statistics.median(pa) / statistics.median(pb) if pa and pb else None
        if (f := consensus_split(hs, ratio, k in index_funds)) != 1.0:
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
                    "class": ref.get("class"), "basis": basis, "shares": sum(r["shares"] for r in brows), "bvalue": sum(r["value"] for r in brows),
                    "value": sum(r["value"] for r in rows), "weight": sum(r["weight"] or 0 for r in rows)}
    return out


def other_lines(a: dict | None, b: dict | None) -> float:
    """Value change of a security's lines outside its share basis (a PRN line next to SH lines)."""
    return (b["value"] - b["bvalue"]) - (a["value"] - a["bvalue"]) if a and b else 0.0


def compare(a: dict | None, b: dict | None, factor: float = 1.0) -> tuple[str, float, float, float] | None:
    """(change_type, shares_before split-adjusted, shares_after, value_delta) for one security, or None."""
    other = other_lines(a, b)
    if a and b and a["basis"] != b["basis"]:
        # Filers relabel one holding SH one quarter and PRN the next. Mostly the same unit (DEXCOM notes 97.4M ->
        # 107.3M); some count bonds by the $1,000 piece (52,000 SH, then $100.8M PRN). Put the old count in the new
        # unit: whichever of 1 or the power of ten between the implied prices leaves the smaller trade.
        if not (a["shares"] and b["shares"] and a["bvalue"] and b["bvalue"]):
            rel = (b["value"] - a["value"]) / a["value"] if a["value"] else 1.0
            ctype = "HOLD" if abs(rel) < HOLD_TOLERANCE else "ADD" if rel > 0 else "TRIM"
            return ctype, a["shares"], b["shares"], b["value"] - a["value"]
        p = (a["bvalue"] / a["shares"]) / (b["bvalue"] / b["shares"])
        unit = min((1.0, 10.0 ** round(math.log10(p))), key=lambda u: abs(math.log(b["shares"] / (a["shares"] * u))))
        sb, sa = a["shares"] * unit, b["shares"]
        return classify(sb, sa), sb, sa, (sa - sb) * b["bvalue"] / b["shares"] + other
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
        vd = (sa - sb) * b["bvalue"] / b["shares"] + other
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


def swapped(shares: float, value: float, ref: float | None, mult: float = 1.0) -> bool:
    """A filer typed the share count in the value column and the value in the share column (Oaktree's 2025Q3 Indivior
    line: 257.8M "shares" worth $10.7M, $0.04 a share, while every other fund filed about $24). True when the row's
    price is over 50x away from the other filers' median and swapping the two columns AS FILED (value in thousands
    before 2023, so `mult` = 1000) puts it within 2x of it."""
    if not ref or shares <= 0 or value <= 0:
        return False
    off = (value / shares) / ref
    return (off < 1 / 50 or off > 50) and 0.5 <= (shares * mult * mult / value) / ref <= 2


def reference_prices(con: sqlite3.Connection) -> dict[tuple[str, str], float]:
    """Median filed price per (CUSIP, quarter) over every filer's SH line, where at least three lines set it."""
    seen: dict[tuple[str, str], list[float]] = defaultdict(list)
    for cusip, q, sh, v in con.execute("""
            SELECT h.cusip, f.quarter, h.shares, h.value_usd FROM holdings h JOIN filings f USING (accession_no)
            WHERE h.share_type = 'SH' AND h.put_call IS NULL AND h.shares > 0 AND h.value_usd > 0"""):
        seen[(cusip, q)].append(v / sh)
    return {k: sorted(v)[len(v) // 2] for k, v in seen.items() if len(v) >= 3}


def build(con: sqlite3.Connection, funds: list[Fund]) -> None:
    secs = {r["cusip"]: dict(r) for r in con.execute("SELECT * FROM securities")}
    splits = Splits(con)
    for t in ("positions", "fund_quarters", "quarter_changes"):
        con.execute(f"DELETE FROM {t}")
    books: dict[str, list[tuple]] = {}  # fund -> [(quarter, fund_quarters row without turnover, by_key(stock))]
    prices: dict[tuple, list[float]] = defaultdict(list)  # (sec_key, quarter) -> each holder's implied SH price
    ref = reference_prices(con)
    mult = {a: m or 1.0 for a, m in con.execute("SELECT accession_no, value_multiplier FROM filings")}
    for fund in funds:
        ports = effective_portfolios(con, fund.slug)
        books[fund.slug] = []
        for q in sorted(ports):
            p = ports[q]
            # Combine rows that resolve to the same security (e.g. an old and a new CUSIP of one ticker).
            agg: dict[tuple, dict] = {}
            for r in p["rows"]:
                m = mult.get(r.get("accession_no") or p["accessions"][0], 1.0)
                if (r["share_type"] == "SH" and not r["put_call"]
                        and swapped(r["shares"], r["value"], ref.get((r["cusip"], q)), m)):
                    log.warning("swapped shares/value: %s %s %s (%.0f sh, $%.0f as filed)", fund.slug, q, r["cusip"],
                                r["shares"], r["value"])
                    r = {**r, "shares": r["value"] / m, "value": r["shares"] * m}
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
    index_funds: set[str] = set()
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
                    if is_index_fund(f"{b['issuer'] or ''} {b['class'] or ''}"):
                        index_funds.add(k)
    inferred = infer_splits(holders, prices, index_funds)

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
                    # an SH line and a PRN line of one security (BMY and its CVR) can move in opposite directions
                    other = other_lines(a, b) if ctype in ("ADD", "TRIM", "HOLD") else 0.0
                    if ctype != "HOLD":
                        buys += max(vd - other, 0)
                        sells += max(other - vd, 0)
                    buys += max(other, 0)
                    sells += max(-other, 0)
                    changes.append((fq[3], fund.slug, q, ref["cusip"], k, ref["ticker"], ref["issuer"],
                                    ctype, sb, sa, sa - sb, factor, a["value"] if a else 0.0, b["value"] if b else 0.0,
                                    vd, a["weight"] if a else 0.0, b["weight"] if b else 0.0))
                con.executemany("INSERT INTO quarter_changes VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", changes)
                avg = (fq[8] + prev_stock_value) / 2
                turnover = min(buys, sells) / avg if avg else None
            con.execute("INSERT INTO fund_quarters VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)", (*fq, turnover))
            prev = (q, cur, fq[8])
    con.commit()
