"""Download every 13F-HR(/A) for the tracked funds and store them as filed (normalised to USD)."""
from __future__ import annotations

import json
import logging
import sqlite3
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed

from .config import START_PERIOD, Fund
from .edgar import (FetchError, FilingRef, filing_documents, list_13f_filings, parse_cover,
                    parse_info_table, quarter_of, value_multiplier)

log = logging.getLogger("atlas.ingest")


def combine_rows(rows: list[dict]) -> list[dict]:
    """One row per (CUSIP, put/call, SH/PRN): sub-manager and voting-authority splits are summed."""
    agg: dict[tuple, dict] = {}
    for r in rows:
        k = (r["cusip"], r["put_call"], r["share_type"])
        if k in agg:
            agg[k]["shares"] += r["shares"]
            agg[k]["value"] += r["value"]
        else:
            agg[k] = dict(r)
    return list(agg.values())


def _process(ref: FilingRef) -> tuple[FilingRef, object, list[dict], int] | None:
    try:
        cover_xml, table_xml = filing_documents(ref)
    except FetchError as e:
        log.warning("skip %s: %s", ref.accession, e)
        return None
    cover = parse_cover(cover_xml)
    rows = parse_info_table(table_xml) if table_xml else []
    mult = value_multiplier(ref.filed_at, rows)
    for r in rows:
        r["value"] *= mult
    return ref, cover, combine_rows(rows), mult


def ingest(con: sqlite3.Connection, funds: list[Fund], workers: int = 6) -> None:
    con.execute("DELETE FROM funds")
    for f in funds:
        con.execute("INSERT INTO funds VALUES (?,?,?,?,?,?,?)",
                    (f.slug, f.cik, json.dumps(f.predecessor_ciks), f.name, f.manager, f.style, f.description))
    known = {r[0] for r in con.execute("SELECT accession_no FROM filings")}
    refs: list[tuple[Fund, FilingRef]] = []
    for f in funds:
        for cik in f.all_ciks:
            try:
                filings = list_13f_filings(cik)
            except FetchError as e:  # keep last good data for this fund
                log.warning("listing failed for %s (%s): %s", f.slug, cik, e)
                continue
            for ref in filings:
                if ref.period >= START_PERIOD and ref.accession not in known:
                    refs.append((f, ref))
    log.info("%d new filings to fetch", len(refs))
    slug_of = {ref.accession: f.slug for f, ref in refs}
    done = 0
    with ThreadPoolExecutor(workers) as pool:
        futs = [pool.submit(_process, ref) for _, ref in refs]
        for fut in as_completed(futs):
            res = fut.result()
            done += 1
            if done % 100 == 0:
                log.info("  %d/%d filings", done, len(refs))
                con.commit()
            if not res:
                continue
            ref, cover, rows, mult = res
            period = cover.period or ref.period
            total = sum(r["value"] for r in rows)
            con.execute(
                "INSERT OR REPLACE INTO filings VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (ref.accession, ref.cik, slug_of[ref.accession], period, quarter_of(period), ref.filed_at,
                 ref.form, int(ref.form.endswith("/A") or cover.is_amendment), cover.amendment_type,
                 cover.report_type, total,
                 cover.value_total * mult if cover.value_total is not None else None,
                 cover.entry_total, mult, len(rows)))
            con.execute("DELETE FROM holdings WHERE accession_no=?", (ref.accession,))
            con.executemany(
                "INSERT INTO holdings VALUES (?,?,?,?,?,?,?,?,?)",
                [(ref.accession, r["cusip"], None, r["issuer"], r["class"], r["shares"], r["share_type"],
                  r["value"], r["put_call"]) for r in rows])
    con.commit()


# --- amendments --------------------------------------------------------------

def apply_amendments(filings: list[dict], rows_of) -> tuple[list[dict], list[str], str | None]:
    """Effective holdings for one filer and one quarter.

    `filings` are that CIK's filings for the quarter. They are applied in filing order:
    an original 13F-HR or a RESTATEMENT amendment replaces the holdings; a NEW HOLDINGS
    amendment adds rows (typically positions first kept confidential). Amendments that
    do not state their type are treated as a restatement when they are at least 80% the
    size of what they amend, else as new holdings. Notices without a table are ignored.
    Returns (rows, accessions used, filed_at of the first holdings report).
    """
    state: list[dict] | None = None
    used: list[str] = []
    first_filed = None
    for f in sorted(filings, key=lambda f: (f["filed_at"], f["accession_no"])):
        rows = rows_of(f["accession_no"])
        if not rows or (f["report_type"] or "").endswith("NOTICE"):
            continue
        if not f["is_amendment"]:
            kind = "REPLACE"
        elif f["amendment_type"] == "RESTATEMENT":
            kind = "REPLACE"
        elif f["amendment_type"] == "NEW HOLDINGS":
            kind = "ADD"
        else:
            kind = "REPLACE" if state is None or len(rows) >= 0.8 * len(state) else "ADD"
        if kind == "REPLACE" or state is None:
            state = [dict(r) for r in rows]
            used = [f["accession_no"]]
        else:
            state = combine_rows(state + [dict(r) for r in rows])
            used.append(f["accession_no"])
        if first_filed is None:
            first_filed = f["filed_at"]
    return state or [], used, first_filed


def effective_portfolios(con: sqlite3.Connection, fund_slug: str) -> dict[str, dict]:
    """quarter -> {rows, cik, accessions, first_filed_at, last_filed_at} after amendments and CIK chain resolution."""
    filings = [dict(r) for r in con.execute("SELECT * FROM filings WHERE fund_slug=?", (fund_slug,))]
    by_q: dict[str, dict[int, list[dict]]] = defaultdict(lambda: defaultdict(list))
    for f in filings:
        by_q[f["quarter"]][f["cik"]].append(f)

    def rows_of(acc: str) -> list[dict]:
        return [{"cusip": r["cusip"], "issuer": r["issuer"], "class": r["class"], "shares": r["shares"],
                 "share_type": r["share_type"], "value": r["value_usd"], "put_call": r["put_call"]}
                for r in con.execute("SELECT * FROM holdings WHERE accession_no=?", (acc,))]

    out = {}
    for q, per_cik in by_q.items():
        best = None
        for cik, fs in per_cik.items():
            rows, used, first = apply_amendments(fs, rows_of)
            if not rows:
                continue
            total = sum(r["value"] for r in rows)
            if best is None or total > best["total"]:
                last = max(f["filed_at"] for f in fs if f["accession_no"] in used)
                best = {"rows": rows, "cik": cik, "accessions": used, "first_filed_at": first,
                        "last_filed_at": last, "total": total}
        if best:
            out[q] = best
    return out
