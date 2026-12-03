"""Correctness checks. Unit tests always run; integration tests need data/atlas.db (run `make data`)."""
from __future__ import annotations

import sqlite3

import pytest

from atlas.build import classify, inferred_split
from atlas.config import DB_PATH
from atlas.edgar import parse_cover, parse_info_table, value_multiplier
from atlas.ingest import apply_amendments, combine_rows


def row(cusip="037833100", shares=100.0, value=10_000.0, pc=None, st="SH"):
    return {"cusip": cusip, "issuer": "X", "class": "COM", "shares": shares, "value": value, "put_call": pc, "share_type": st}


# ---------------- unit ----------------

def test_value_units_boundary():
    rows = [row(shares=100, value=15), row(cusip="A", shares=10, value=2), row(cusip="B", shares=1000, value=50)]
    # filed before 2023-01-03: thousands of dollars
    assert value_multiplier("2022-11-14", rows) == 1000
    assert value_multiplier("2023-01-02", rows) == 1000
    # on/after: whole dollars, unless the implied price shows the filer still used thousands
    dollars = [row(shares=100, value=15_000), row(cusip="A", shares=10, value=2_000), row(cusip="B", shares=1000, value=50_000)]
    assert value_multiplier("2023-01-03", dollars) == 1
    assert value_multiplier("2023-02-14", rows) == 1000  # $0.15/share median -> really thousands


def test_combine_duplicate_rows():
    rows = [row(shares=10, value=100), row(shares=5, value=50), row(shares=1, value=7, pc="Call")]
    out = combine_rows(rows)
    assert len(out) == 2
    stock = next(r for r in out if not r["put_call"])
    assert stock["shares"] == 15 and stock["value"] == 150


def test_amendment_rules():
    tables = {
        "orig": [row(cusip="A", shares=10, value=100), row(cusip="B", shares=20, value=200)],
        "newh": [row(cusip="C", shares=5, value=50)],
        "rest": [row(cusip="A", shares=11, value=110), row(cusip="B", shares=20, value=200), row(cusip="C", shares=5, value=50)],
    }
    f = lambda acc, d, amend, t=None: {"accession_no": acc, "filed_at": d, "is_amendment": amend, "amendment_type": t, "report_type": "13F HOLDINGS REPORT"}
    rows, used, first = apply_amendments([f("orig", "2024-02-14", 0), f("newh", "2024-05-15", 1, "NEW HOLDINGS")], tables.get)
    assert sorted(r["cusip"] for r in rows) == ["A", "B", "C"] and used == ["orig", "newh"] and first == "2024-02-14"
    rows, used, _ = apply_amendments([f("orig", "2024-02-14", 0), f("rest", "2024-03-01", 1, "RESTATEMENT")], tables.get)
    assert used == ["rest"] and next(r for r in rows if r["cusip"] == "A")["shares"] == 11
    # NEW HOLDINGS with a CUSIP already present adds to it
    tables["newa"] = [row(cusip="A", shares=1, value=10)]
    rows, _, _ = apply_amendments([f("orig", "2024-02-14", 0), f("newa", "2024-05-15", 1, "NEW HOLDINGS")], tables.get)
    assert next(r for r in rows if r["cusip"] == "A")["shares"] == 11


def test_split_inference_and_classify():
    prev = {"shares": 100, "value": 100 * 400}
    cur = {"shares": 400, "value": 400 * 105}  # 4:1 split, price +5%
    assert inferred_split(prev, cur) == 4
    real_buy = {"shares": 400, "value": 400 * 390}  # quadrupled position, price flat: not a split
    assert inferred_split(prev, real_buy) == 1
    assert classify(400, 400 * 1.002) == "HOLD"
    assert classify(None, 5) == "NEW" and classify(5, 0) == "EXIT"
    assert classify(100, 150) == "ADD" and classify(100, 50) == "TRIM"


def test_parse_xml_namespaces():
    cover = b"""<edgarSubmission xmlns="http://www.sec.gov/edgar/thirteenffiler"><headerData><filerInfo>
    <periodOfReport>03-31-2025</periodOfReport></filerInfo></headerData><formData><coverPage><isAmendment>true</isAmendment>
    <amendmentInfo><amendmentType>NEW HOLDINGS</amendmentType></amendmentInfo><reportType>13F HOLDINGS REPORT</reportType></coverPage>
    <summaryPage><tableEntryTotal>4</tableEntryTotal><tableValueTotal>1106550356</tableValueTotal></summaryPage></formData></edgarSubmission>"""
    c = parse_cover(cover)
    assert c.period == "2025-03-31" and c.is_amendment and c.amendment_type == "NEW HOLDINGS" and c.entry_total == 4
    table = b"""<ns1:informationTable xmlns:ns1="http://www.sec.gov/edgar/document/thirteenf/informationtable">
    <ns1:infoTable><ns1:nameOfIssuer>APPLE INC</ns1:nameOfIssuer><ns1:titleOfClass>COM</ns1:titleOfClass>
    <ns1:cusip>037833100</ns1:cusip><ns1:value>1000</ns1:value><ns1:shrsOrPrnAmt><ns1:sshPrnamt>5</ns1:sshPrnamt>
    <ns1:sshPrnamtType>SH</ns1:sshPrnamtType></ns1:shrsOrPrnAmt><ns1:putCall>Call</ns1:putCall></ns1:infoTable></ns1:informationTable>"""
    (r,) = parse_info_table(table)
    assert r["cusip"] == "037833100" and r["put_call"] == "Call" and r["shares"] == 5


# ---------------- integration (real SEC data) ----------------

@pytest.fixture(scope="module")
def con():
    if not DB_PATH.exists():
        pytest.skip("no database; run `make data` first")
    c = sqlite3.connect(DB_PATH)
    c.row_factory = sqlite3.Row
    return c


def test_berkshire_latest_total_matches_cover(con):
    q = con.execute("SELECT MAX(quarter) FROM fund_quarters WHERE fund_slug='berkshire-hathaway'").fetchone()[0]
    f = con.execute("""SELECT total_value, cover_total_value FROM filings WHERE fund_slug='berkshire-hathaway'
                       AND quarter=? AND is_amendment=0""", (q,)).fetchone()
    assert 150e9 < f["total_value"] < 600e9, f["total_value"]
    assert abs(f["total_value"] / f["cover_total_value"] - 1) < 0.01


def test_thousands_to_dollars_across_boundary(con):
    """Berkshire 2022Q3 (filed in thousands) and 2022Q4 (filed in dollars) must be on the same scale."""
    v = {r[0]: r[1] for r in con.execute("""SELECT quarter, total_value FROM filings WHERE fund_slug='berkshire-hathaway'
                                            AND quarter IN ('2022Q3','2022Q4') AND is_amendment=0""")}
    assert 0.7 < v["2022Q4"] / v["2022Q3"] < 1.4, v
    mults = {r[0]: r[1] for r in con.execute("""SELECT quarter, value_multiplier FROM filings
                                               WHERE fund_slug='berkshire-hathaway' AND quarter IN ('2022Q3','2022Q4') AND is_amendment=0""")}
    assert mults == {"2022Q3": 1000, "2022Q4": 1}
    # every filing's cover total agrees with its rows after normalisation
    bad = con.execute("""SELECT COUNT(*) FROM filings WHERE cover_total_value > 0 AND n_rows > 0
                         AND ABS(total_value / cover_total_value - 1) > 0.05""").fetchone()[0]
    total = con.execute("SELECT COUNT(*) FROM filings WHERE cover_total_value > 0 AND n_rows > 0").fetchone()[0]
    assert bad / total < 0.02, f"{bad}/{total} filings disagree with their cover page"


def test_new_holdings_amendment_applied(con):
    """Berkshire's 2025Q1 NEW HOLDINGS amendment (filed 2025-08-14) adds to the original filing."""
    orig = con.execute("""SELECT total_value FROM filings WHERE accession_no='0000950123-25-005701'""").fetchone()
    amend = con.execute("""SELECT total_value, amendment_type FROM filings WHERE accession_no='0000950123-25-008361'""").fetchone()
    eff = con.execute("SELECT total_value, accessions FROM fund_quarters WHERE fund_slug='berkshire-hathaway' AND quarter='2025Q1'").fetchone()
    assert amend["amendment_type"] == "NEW HOLDINGS"
    assert abs(eff["total_value"] - (orig["total_value"] + amend["total_value"])) < 1e6
    assert eff["accessions"] == "0000950123-25-005701,0000950123-25-008361"


def test_split_is_not_an_add(con):
    """Apple's 4:1 split (Aug 2020): Berkshire's 2020Q3 Apple change must not be a huge ADD."""
    c = con.execute("""SELECT change_type, split_factor, shares_before, shares_after FROM quarter_changes
                       WHERE fund_slug='berkshire-hathaway' AND quarter='2020Q3' AND sec_key='AAPL'""").fetchone()
    assert c["split_factor"] == 4
    assert c["change_type"] in ("TRIM", "HOLD"), dict(c)


def test_weights_sum_to_one(con):
    bad = con.execute("""SELECT fund_slug, quarter, SUM(weight) s FROM positions WHERE put_call IS NULL
                         GROUP BY fund_slug, quarter HAVING ABS(s - 1) > 0.001""").fetchall()
    assert not bad, [tuple(b) for b in bad[:5]]


def test_options_not_in_weights(con):
    n = con.execute("SELECT COUNT(*) FROM positions WHERE put_call IS NOT NULL AND weight IS NOT NULL").fetchone()[0]
    assert n == 0


def test_one_row_per_security_per_filing(con):
    dup = con.execute("""SELECT COUNT(*) FROM (SELECT accession_no, cusip, put_call, share_type, COUNT(*) c FROM holdings
                         GROUP BY 1,2,3,4 HAVING c > 1)""").fetchone()[0]
    assert dup == 0


def test_ticker_mapping_rules():
    from atlas.figi import composite_ticker, is_us, norm_name, pick
    listings = [{"ticker": "K7X", "exchCode": "GR", "marketSector": "Equity"},
                {"ticker": "BN", "exchCode": "UN", "marketSector": "Equity"}]
    assert pick(listings)["ticker"] == "BN"
    assert not is_us(pick(listings[:1]))  # a foreign-only listing is never used as the ticker
    assert composite_ticker({"ticker": "TWTRUSD", "exchCode": "XS"}) == "TWTR"
    assert composite_ticker({"ticker": "ZEN1EUR", "exchCode": "XS"}) is None
    assert composite_ticker({"ticker": "K7X", "exchCode": "GR"}) is None
    assert norm_name("BROOKFIELD Corp /ON/") == norm_name("BROOKFIELD CORP") == "BROOKFIELD"
    assert norm_name("TEVA PHARMACEUTICAL INDS LTD") == norm_name("TEVA PHARMACEUTICAL INDUSTRIES LTD")
