"""EDGAR access: list a filer's 13F filings and fetch + parse their XML documents."""
from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import date

from lxml import etree

from .net import FetchError, sec

SUBMISSIONS = "https://data.sec.gov/submissions/{name}"
ARCHIVE = "https://www.sec.gov/Archives/edgar/data/{cik}/{acc}/{doc}"
DAY = 24 * 3600


@dataclass
class FilingRef:
    cik: int
    accession: str
    form: str
    filed_at: str
    period: str  # YYYY-MM-DD


def list_13f_filings(cik: int, ttl: float = 12 * 3600) -> list[FilingRef]:
    """All 13F-HR and 13F-HR/A filings for a CIK, including the paginated history files."""
    main = json.loads(sec().get(SUBMISSIONS.format(name=f"CIK{cik:010d}.json"), ttl=ttl))
    blocks = [main["filings"]["recent"]]
    for f in main["filings"].get("files", []):
        # Older pages are immutable once written, so cache them forever.
        blocks.append(json.loads(sec().get(SUBMISSIONS.format(name=f["name"]))))
    out = []
    for b in blocks:
        for form, acc, filed, period in zip(b["form"], b["accessionNumber"], b["filingDate"], b["reportDate"]):
            if form in ("13F-HR", "13F-HR/A") and period:
                out.append(FilingRef(cik, acc, form, filed, period))
    return out


def _local(tag) -> str:
    return etree.QName(tag).localname if isinstance(tag, str) else ""


def _xml(body: bytes) -> etree._Element:
    parser = etree.XMLParser(recover=True, huge_tree=True, remove_blank_text=True)
    return etree.fromstring(body, parser)


def _find_text(root, name: str) -> str | None:
    for el in root.iter():
        if _local(el.tag) == name:
            return (el.text or "").strip()
    return None


@dataclass
class Cover:
    period: str | None
    is_amendment: bool
    amendment_type: str | None  # RESTATEMENT | NEW HOLDINGS | None
    report_type: str | None     # 13F HOLDINGS REPORT | 13F COMBINATION REPORT | 13F NOTICE
    value_total: float | None   # raw units as filed
    entry_total: int | None
    confidential_omitted: bool


def parse_cover(body: bytes) -> Cover:
    root = _xml(body)
    p = _find_text(root, "periodOfReport") or _find_text(root, "reportCalendarOrQuarter")
    period = None
    if p:
        m, d, y = p.split("-")
        period = f"{y}-{m}-{d}"
    vt = _find_text(root, "tableValueTotal")
    et = _find_text(root, "tableEntryTotal")
    at = _find_text(root, "amendmentType")
    return Cover(
        period=period,
        is_amendment=(_find_text(root, "isAmendment") or "").lower() == "true",
        amendment_type=at.upper() if at else None,
        report_type=(_find_text(root, "reportType") or "").upper() or None,
        value_total=float(vt) if vt not in (None, "") else None,
        entry_total=int(float(et)) if et not in (None, "") else None,
        confidential_omitted=(_find_text(root, "isConfidentialOmitted") or "").lower() == "true",
    )


def parse_info_table(body: bytes) -> list[dict]:
    """Rows of a 13F information table, values in the filing's own units."""
    root = _xml(body)
    rows = []
    for it in root.iter():
        if _local(it.tag) != "infoTable":
            continue
        rec: dict = {}
        for el in it.iter():
            name = _local(el.tag)
            if name in ("nameOfIssuer", "titleOfClass", "cusip", "value", "sshPrnamt", "sshPrnamtType", "putCall"):
                rec[name] = (el.text or "").strip()
        if not rec.get("cusip"):
            continue
        pc = (rec.get("putCall") or "").strip().capitalize()
        rows.append({
            "issuer": rec.get("nameOfIssuer", ""),
            "class": rec.get("titleOfClass", ""),
            "cusip": rec["cusip"].upper().replace(" ", "")[:9].rjust(9, "0"),
            "value": float((rec.get("value") or "0").replace(",", "") or 0),
            "shares": float((rec.get("sshPrnamt") or "0").replace(",", "") or 0),
            "share_type": (rec.get("sshPrnamtType") or "SH").upper(),
            "put_call": pc if pc in ("Put", "Call") else None,
        })
    return rows


def filing_documents(ref: FilingRef) -> tuple[bytes, bytes | None]:
    """(cover xml, info table xml or None) for a filing. Archive files never change."""
    acc = ref.accession.replace("-", "")
    idx = json.loads(sec().get(ARCHIVE.format(cik=ref.cik, acc=acc, doc="index.json")))
    items = idx["directory"]["item"]
    xmls = [i for i in items if i["name"].lower().endswith(".xml")]
    cover = sec().get(ARCHIVE.format(cik=ref.cik, acc=acc, doc="primary_doc.xml"))
    others = [i for i in xmls if i["name"].lower() != "primary_doc.xml"]
    others.sort(key=lambda i: -int(i.get("size") or 0))
    for item in others:
        body = sec().get(ARCHIVE.format(cik=ref.cik, acc=acc, doc=item["name"]))
        if b"infoTable" in body[:20000] or b"informationTable" in body[:2000]:
            return cover, body
    return cover, None


# --- value units ------------------------------------------------------------
# Before 2023-01-03 the 13F `value` column was in thousands of dollars; filings
# made on or after that date report whole dollars.
DOLLAR_RULE_DATE = "2023-01-03"


def value_multiplier(filed_at: str, rows: list[dict]) -> int:
    """1000 for thousands-era filings, 1 for dollar-era, with a sanity check.

    A few filers kept reporting in thousands after the switch (or vice versa).
    The implied share price (value / shares) of common-stock rows exposes that:
    a median implied price under $0.50 in a dollar-era filing means thousands.
    """
    mult = 1 if filed_at >= DOLLAR_RULE_DATE else 1000
    prices = sorted(
        r["value"] * mult / r["shares"]
        for r in rows
        if r["shares"] > 0 and r["share_type"] == "SH" and not r["put_call"] and r["value"] > 0
    )
    if len(prices) >= 3:
        med = prices[len(prices) // 2]
        if mult == 1 and med < 0.5:
            return 1000
        if mult == 1000 and med > 50_000:
            return 1
    return mult


def quarter_of(period: str) -> str:
    y, m, _ = period.split("-")
    return f"{y}Q{(int(m) - 1) // 3 + 1}"


def quarter_end(q: str) -> str:
    y, n = q.split("Q")
    return {"1": f"{y}-03-31", "2": f"{y}-06-30", "3": f"{y}-09-30", "4": f"{y}-12-31"}[n]


def _us_federal_holidays(year: int) -> set[date]:
    """US federal holidays (observed dates) for one year: the days EDGAR does not count as business days."""
    from datetime import timedelta

    def nth(month: int, weekday: int, n: int) -> date:  # n-th weekday of a month; n=-1 for the last one
        if n > 0:
            d = date(year, month, 1)
            return d + timedelta(days=(weekday - d.weekday()) % 7 + 7 * (n - 1))
        d = date(year + month // 12, month % 12 + 1, 1) - timedelta(days=1)
        return d - timedelta(days=(d.weekday() - weekday) % 7)

    def observed(d: date) -> date:
        return d - timedelta(days=1) if d.weekday() == 5 else d + timedelta(days=1) if d.weekday() == 6 else d

    days = {observed(date(year, 1, 1)), nth(1, 0, 3), nth(2, 0, 3), nth(5, 0, -1), observed(date(year, 7, 4)),
            nth(9, 0, 1), nth(10, 0, 2), observed(date(year, 11, 11)), nth(11, 3, 4), observed(date(year, 12, 25))}
    if year >= 2021:
        days.add(observed(date(year, 6, 19)))
    return days


def filing_deadline(q: str) -> date:
    """45 days after quarter end; a deadline on a weekend or federal holiday moves to the next business day."""
    from datetime import timedelta
    d = date.fromisoformat(quarter_end(q)) + timedelta(days=45)
    while d.weekday() >= 5 or d in _us_federal_holidays(d.year):
        d += timedelta(days=1)
    return d


__all__ = ["FilingRef", "Cover", "list_13f_filings", "parse_cover", "parse_info_table",
           "filing_documents", "value_multiplier", "quarter_of", "quarter_end", "filing_deadline", "FetchError"]
