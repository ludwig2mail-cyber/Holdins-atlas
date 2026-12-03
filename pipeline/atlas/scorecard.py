"""Copycat scorecard: copy a fund's top 10 on the day each 13F became public.

Honest-by-construction rules:
* Uses each quarter's ORIGINAL 13F-HR as filed, on its filing date. Amendments
  filed later (e.g. positions first kept confidential) were not public then.
* Rebalances at the close of the first trading day AFTER the filing date.
* Top 10 = the 10 largest common-stock positions (no options) that have a price.
* Hypothetical and historical; ignores costs, taxes, shorts and cash.
"""
from __future__ import annotations

import bisect
import json
import logging
import math
import sqlite3
from collections import defaultdict

from .config import Fund
from .prices import BENCHMARK

log = logging.getLogger("atlas.scorecard")


def _series(con, ticker: str) -> tuple[list[str], list[float]]:
    rows = con.execute("SELECT date, adj_close FROM prices WHERE ticker=? ORDER BY date", (ticker,)).fetchall()
    return [r[0] for r in rows], [r[1] for r in rows]


class PriceBook:
    def __init__(self, con: sqlite3.Connection):
        self.con = con
        self.cache: dict[str, tuple[list[str], list[float]]] = {}

    def get(self, t: str):
        if t not in self.cache:
            self.cache[t] = _series(self.con, t)
        return self.cache[t]

    def at(self, t: str, day: str) -> float | None:
        """Last close on or before `day` (forward-filled), None if no data yet."""
        ds, ps = self.get(t)
        i = bisect.bisect_right(ds, day) - 1
        return ps[i] if i >= 0 else None


def rebalance_events(con: sqlite3.Connection, slug: str) -> list[tuple[str, str, list[tuple[str, float]]]]:
    """[(filed_at, quarter, [(ticker, value)...])] using each quarter's original filing."""
    fq = {r["quarter"]: r["cik"] for r in con.execute("SELECT quarter, cik FROM fund_quarters WHERE fund_slug=?", (slug,))}
    events = []
    for q, cik in sorted(fq.items()):
        f = con.execute("""SELECT accession_no, filed_at FROM filings WHERE fund_slug=? AND quarter=? AND cik=?
                           AND is_amendment=0 AND n_rows>0 ORDER BY filed_at, accession_no LIMIT 1""",
                        (slug, q, cik)).fetchone()
        if not f:  # only amendments exist: fall back to the earliest one
            f = con.execute("""SELECT accession_no, filed_at FROM filings WHERE fund_slug=? AND quarter=? AND cik=?
                               AND n_rows>0 ORDER BY filed_at LIMIT 1""", (slug, q, cik)).fetchone()
        if not f:
            continue
        vals: dict[str, float] = defaultdict(float)
        for r in con.execute("""SELECT s.ticker, h.value_usd FROM holdings h JOIN securities s USING (cusip)
                                WHERE h.accession_no=? AND h.put_call IS NULL AND h.share_type='SH'
                                AND s.ticker IS NOT NULL""", (f["accession_no"],)):
            vals[r[0]] += r[1]
        events.append((f["filed_at"], q, sorted(vals.items(), key=lambda kv: -kv[1])))
    events.sort()
    # A late filing for an older quarter is stale by the time it appears: skip it.
    out, last_q = [], ""
    for e in events:
        if e[1] > last_q:
            out.append(e)
            last_q = e[1]
    return out


def simulate(book: PriceBook, days: list[str], events, weighting: str) -> dict | None:
    if not events:
        return None
    curve: list[tuple[str, float]] = []
    period_rets: list[tuple[float, float]] = []
    value = 1.0
    holdings: list[tuple[str, float, float]] = []  # ticker, weight, entry price
    bench0 = None
    ev_i = 0
    entry_day_idx = []
    for e in events:  # first trading day strictly after the filing date
        entry_day_idx.append(bisect.bisect_right(days, e[0]))
    start = entry_day_idx[0]
    if start >= len(days):
        return None
    period_start_value, period_start_bench = 1.0, None
    for i in range(start, len(days)):
        d = days[i]
        # mark to market
        if holdings:
            value = sum(w * (book.at(t, d) or p0) / p0 for t, w, p0 in holdings) * base
        while ev_i < len(events) and entry_day_idx[ev_i] <= i:
            if holdings:
                b = book.at(BENCHMARK, d)
                period_rets.append((value / period_start_value - 1, b / period_start_bench - 1))
            top = [(t, v) for t, v in events[ev_i][2] if book.at(t, d)][:10]
            if top:
                tot = sum(v for _, v in top)
                ws = [(v / tot if weighting == "value" else 1 / len(top)) for _, v in top]
                holdings = [(t, w, book.at(t, d)) for (t, _), w in zip(top, ws)]
                base = value
            period_start_value, period_start_bench = value, book.at(BENCHMARK, d)
            ev_i += 1
        if bench0 is None:
            bench0 = book.at(BENCHMARK, d)
        curve.append((d, value))
    b_end = book.at(BENCHMARK, days[-1])
    if holdings and period_start_bench:
        period_rets.append((value / period_start_value - 1, b_end / period_start_bench - 1))
    bench_curve = [(d, book.at(BENCHMARK, d) / bench0) for d, _ in curve]
    return {"curve": curve, "bench": bench_curve, "periods": period_rets}


def metrics(curve: list[tuple[str, float]], periods) -> dict:
    vals = [v for _, v in curve]
    from datetime import date
    yrs = (date.fromisoformat(curve[-1][0]) - date.fromisoformat(curve[0][0])).days / 365.25
    rets = [vals[i] / vals[i - 1] - 1 for i in range(1, len(vals))]
    mean = sum(rets) / len(rets) if rets else 0
    vol = math.sqrt(sum((r - mean) ** 2 for r in rets) / max(1, len(rets) - 1)) * math.sqrt(252) if rets else 0
    peak, mdd = vals[0], 0.0
    for v in vals:
        peak = max(peak, v)
        mdd = min(mdd, v / peak - 1)
    return {
        "total_return": vals[-1] / vals[0] - 1,
        "cagr": (vals[-1] / vals[0]) ** (1 / yrs) - 1 if yrs > 0.25 else None,
        "max_drawdown": mdd,
        "volatility": vol,
        "hit_rate": (sum(1 for p, b in periods if p > b) / len(periods)) if periods else None,
        "periods": len(periods),
        "years": yrs,
    }


def _weekly(curve, bench):
    keep = [i for i in range(len(curve)) if i % 5 == 0 or i == len(curve) - 1]
    return [[curve[i][0], round(curve[i][1], 4), round(bench[i][1], 4)] for i in keep]


def score_all(con: sqlite3.Connection, funds: list[Fund]) -> None:
    con.execute("CREATE TABLE IF NOT EXISTS scores (fund_slug TEXT, method TEXT, metrics TEXT, curve TEXT, "
                "PRIMARY KEY (fund_slug, method))")
    con.execute("DELETE FROM scores")
    book = PriceBook(con)
    days = book.get(BENCHMARK)[0]
    if not days:
        log.warning("no %s prices; skipping scorecard", BENCHMARK)
        return
    for f in funds:
        events = rebalance_events(con, f.slug)
        for method in ("equal", "value"):
            sim = simulate(book, days, events, method)
            if not sim or len(sim["curve"]) < 30:
                continue
            m = metrics(sim["curve"], sim["periods"])
            bm = metrics(sim["bench"], [])
            m.update({"spy_cagr": bm["cagr"], "spy_total_return": bm["total_return"],
                      "spy_max_drawdown": bm["max_drawdown"], "spy_volatility": bm["volatility"],
                      "start": sim["curve"][0][0], "end": sim["curve"][-1][0]})
            con.execute("INSERT INTO scores VALUES (?,?,?,?)",
                        (f.slug, method, json.dumps(m), json.dumps(_weekly(sim["curve"], sim["bench"]))))
        log.info("scored %s", f.slug)
    con.commit()
