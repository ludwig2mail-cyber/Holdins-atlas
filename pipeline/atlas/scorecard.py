"""Copycat scorecard: copy a fund's top 10 on the day each 13F became public.

Honest-by-construction rules:
* Uses each quarter's ORIGINAL 13F-HR as filed, on its filing date. Amendments
  filed later (e.g. positions first kept confidential) were not public then.
* Rebalances at the close of the first trading day AFTER the filing date.
* Top 10 = the 10 largest share positions (no options, no PRN debt), mapped to a
  ticker or not, ETFs included. Coverage = share of that top-10 value with a price
  on the entry day. Below COVERAGE_MIN the period is unscorable: the copycat holds
  cash and the period is left out of the hit rate. Otherwise the priced names are
  bought (no lower-ranked name is promoted). A name that stops trading is held at
  its last price. Funds with too few scorable periods get no score.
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
from .export import clean_ticker
from .prices import BENCHMARK

log = logging.getLogger("atlas.scorecard")
COVERAGE_MIN = 0.8  # share of a filing's top-10 value that must be priced to copy it
SCORABLE_MIN = 0.6  # share of periods that must be scorable for a fund to be ranked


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

    def tradable(self, t: str, day: str) -> bool:
        """Priced on or before `day` and still trading then (a delisted name's last close is not a buy price)."""
        ds, _ = self.get(t)
        return bool(ds) and ds[0] <= day <= ds[-1] and bool(self.at(t, day))


def rebalance_events(con: sqlite3.Connection, slug: str) -> list[tuple[str, str, list[tuple[str, float]]]]:
    """[(filed_at, quarter, [(ticker or "CUSIP:...", value)...] largest first)] using each quarter's original filing
    of every CIK merged into that quarter's book (a chain can report one quarter under several CIKs)."""
    fq = {r["quarter"]: r["accessions"].split(",")
          for r in con.execute("SELECT quarter, accessions FROM fund_quarters WHERE fund_slug=?", (slug,))}
    events = []
    for q, accs in sorted(fq.items()):
        ciks = dict.fromkeys(r[0] for a in accs for r in con.execute("SELECT cik FROM filings WHERE accession_no=?", (a,)))
        files = []
        for cik in ciks:
            f = con.execute("""SELECT accession_no, filed_at FROM filings WHERE fund_slug=? AND quarter=? AND cik=?
                               AND is_amendment=0 AND n_rows>0 ORDER BY filed_at, accession_no LIMIT 1""",
                            (slug, q, cik)).fetchone()
            if not f:  # only amendments exist: fall back to the earliest one
                f = con.execute("""SELECT accession_no, filed_at FROM filings WHERE fund_slug=? AND quarter=? AND cik=?
                                   AND n_rows>0 ORDER BY filed_at LIMIT 1""", (slug, q, cik)).fetchone()
            if f:
                files.append(f)
        if not files:
            continue
        vals: dict[str, float] = defaultdict(float)
        for f in files:
            for r in con.execute("""SELECT h.cusip, s.ticker, h.value_usd FROM holdings h LEFT JOIN securities s USING (cusip)
                                    WHERE h.accession_no=? AND h.put_call IS NULL AND h.share_type='SH'""", (f["accession_no"],)):
                vals[clean_ticker(r[1]) or f"CUSIP:{r[0]}"] += r[2]
        # The copy is only complete once the last of the merged filings is public.
        events.append((max(f["filed_at"] for f in files), q, sorted(vals.items(), key=lambda kv: -kv[1])))
    events.sort()
    # A late filing for an older quarter is stale by the time it appears: skip it.
    out, last_q = [], ""
    for e in events:
        if e[1] > last_q:
            out.append(e)
            last_q = e[1]
    return out


def plan_events(book: PriceBook, days: list[str], events) -> list[tuple[int, str, float, list[tuple[str, float]]]]:
    """[(entry day index, quarter, coverage, priced top-10 names or [] if unscorable)] for events inside the price history."""
    plans = []
    for filed, q, pos in events:
        i = bisect.bisect_right(days, filed)  # first trading day strictly after the filing date
        if i >= len(days):
            continue
        top = pos[:10]
        tot = sum(v for _, v in top)
        priced = [(t, v) for t, v in top if v > 0 and book.tradable(t, days[i])]
        cov = sum(v for _, v in priced) / tot if tot > 0 else 0.0
        p = (i, q, cov, priced if cov >= COVERAGE_MIN else [])
        if plans and plans[-1][0] == i:  # two filings public by the same entry day: the later one wins
            plans[-1] = p
        else:
            plans.append(p)
    return plans


def simulate(book: PriceBook, days: list[str], plans, weighting: str) -> dict | None:
    first = next((k for k, p in enumerate(plans) if p[3]), None)
    if first is None:
        return None
    start = plans[first][0]  # curve and benchmark both start at the first copyable filing
    curve: list[tuple[str, float]] = []
    period_rets: list[tuple[float, float]] = []
    value, base = 1.0, 1.0
    holdings: list[tuple[str, float, float]] = []  # ticker, weight, entry price
    pv = pb = None  # portfolio and SPY at the start of the current scorable period
    p_i = first
    for i in range(start, len(days)):
        d = days[i]
        if holdings:  # mark to market; a name that stopped trading stays at its last close
            value = sum(w * (book.at(t, d) or p0) / p0 for t, w, p0 in holdings) * base
        while p_i < len(plans) and plans[p_i][0] <= i:
            b = book.at(BENCHMARK, d)
            if holdings:
                period_rets.append((value / pv - 1, b / pb - 1))
            names = plans[p_i][3]
            tot = sum(v for _, v in names)
            # unscorable filing: sell everything and sit in cash until the next one
            holdings = [(t, v / tot if weighting == "value" else 1 / len(names), book.at(t, d)) for t, v in names]
            base, pv, pb = value, value, b
            p_i += 1
        curve.append((d, value))
    if holdings:
        period_rets.append((value / pv - 1, book.at(BENCHMARK, days[-1]) / pb - 1))
    bench0 = book.at(BENCHMARK, days[start])
    bench_curve = [(d, book.at(BENCHMARK, d) / bench0) for d, _ in curve]
    return {"curve": curve, "bench": bench_curve, "periods": period_rets}


def coverage_status(plans) -> dict:
    n = len(plans)
    ok = sum(1 for p in plans if p[3])
    scored = n > 0 and ok / n >= SCORABLE_MIN
    reason = None if scored else (
        "no filings to copy yet" if not n else
        f"only {ok} of {n} filings had at least {COVERAGE_MIN:.0%} of their top-10 value priced on the copy date")
    return {"coverage": sum(p[2] for p in plans) / n if n else None, "scorable_periods": ok, "total_periods": n,
            "scored": scored, "reason": reason}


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
    con.execute("CREATE TABLE IF NOT EXISTS score_status (fund_slug TEXT PRIMARY KEY, info TEXT)")
    con.execute("DELETE FROM scores")
    con.execute("DELETE FROM score_status")
    book = PriceBook(con)
    days = book.get(BENCHMARK)[0]
    if not days:
        log.warning("no %s prices; skipping scorecard", BENCHMARK)
        return
    for f in funds:
        plans = plan_events(book, days, rebalance_events(con, f.slug))
        status = coverage_status(plans)
        sims = {m: simulate(book, days, plans, m) for m in ("equal", "value")}
        if status["scored"] and len((sims["equal"] or {}).get("curve", ())) < 30:
            status.update(scored=False, reason="less than 30 trading days since the first copyable filing")
        con.execute("INSERT INTO score_status VALUES (?,?)", (f.slug, json.dumps(status)))
        for method, sim in sims.items():
            if not sim or len(sim["curve"]) < 30:
                continue
            m = metrics(sim["curve"], sim["periods"])
            bm = metrics(sim["bench"], [])
            m.update({"spy_cagr": bm["cagr"], "spy_total_return": bm["total_return"],
                      "spy_max_drawdown": bm["max_drawdown"], "spy_volatility": bm["volatility"],
                      "start": sim["curve"][0][0], "end": sim["curve"][-1][0], **status})
            con.execute("INSERT INTO scores VALUES (?,?,?,?)",
                        (f.slug, method, json.dumps(m), json.dumps(_weekly(sim["curve"], sim["bench"]))))
        log.info("scored %-20s coverage %s, %d/%d periods scorable%s", f.slug,
                 f"{status['coverage']:.0%}" if status["coverage"] is not None else "-",
                 status["scorable_periods"], status["total_periods"], "" if status["scored"] else " (unscored)")
    con.commit()
