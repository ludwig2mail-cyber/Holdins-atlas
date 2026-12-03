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


def test_ingest_new_holdings_refiling_is_a_restatement():
    """A NEW HOLDINGS amendment repeating the whole report (akre 2024Q1 pattern) replaces it instead of doubling."""
    orig = [row(cusip=c, shares=s, value=s * 10) for c, s in zip("ABCDE", (100, 200, 300, 400, 500))]
    tables = {"orig": orig, "refile": orig + [row(cusip="F", shares=60, value=600)],
              "dup": [row(cusip="A", shares=100, value=1000), row(cusip="G", shares=7, value=70)]}
    f = lambda acc, d, amend, t=None: {"accession_no": acc, "filed_at": d, "is_amendment": amend, "amendment_type": t, "report_type": "13F HOLDINGS REPORT"}
    rows, used, first = apply_amendments([f("orig", "2024-05-15", 0), f("refile", "2024-05-20", 1, "NEW HOLDINGS")], tables.get)
    assert used == ["refile"] and first == "2024-05-15"
    assert sum(r["value"] for r in rows) == 15600 and next(r for r in rows if r["cusip"] == "A")["shares"] == 100
    # a small NEW HOLDINGS amendment: an exact repeat of a held row is skipped, the new key is added
    rows, used, _ = apply_amendments([f("orig", "2024-05-15", 0), f("dup", "2024-08-14", 1, "NEW HOLDINGS")], tables.get)
    assert used == ["orig", "dup"] and len(rows) == 6
    assert next(r for r in rows if r["cusip"] == "A")["shares"] == 100 and sum(r["value"] for r in rows) == 15070


def test_ingest_chain_ciks_same_quarter():
    """Two chain CIKs filing one quarter: disjoint books merge (pershing-square 2025Q2), placeholders and repeats don't."""
    from atlas.db import SCHEMA
    from atlas.ingest import effective_portfolios
    con = sqlite3.connect(":memory:")
    con.row_factory = sqlite3.Row
    con.executescript(SCHEMA)

    def filing(acc, cik, q, rows):
        con.execute("INSERT INTO filings VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    (acc, cik, "f", None, q, "2025-08-14", "13F-HR", 0, None, "13F HOLDINGS REPORT",
                     sum(r["value"] for r in rows), None, len(rows), 1, len(rows)))
        con.executemany("INSERT INTO holdings VALUES (?,?,?,?,?,?,?,?,?)",
                        [(acc, r["cusip"], None, "X", "COM", r["shares"], "SH", r["value"], None) for r in rows])

    big = [row(cusip="HHH", shares=18_852_064, value=1_300), row(cusip="B", shares=10, value=8_700)]
    filing("a1", 1, "2025Q2", big)
    filing("a2", 2, "2025Q2", [row(cusip="HHH", shares=9_000_000, value=600)])
    filing("b1", 1, "2020Q1", big)
    filing("b2", 2, "2020Q1", [row(cusip="Z", shares=1, value=0)])  # placeholder book
    filing("c1", 1, "2020Q2", big)
    filing("c2", 2, "2020Q2", big[:1])  # repeats the larger book
    p = effective_portfolios(con, "f")
    m = p["2025Q2"]
    assert m["cik"] == 1 and sorted(m["ciks"]) == [1, 2] and sorted(m["accessions"]) == ["a1", "a2"]
    assert next(r for r in m["rows"] if r["cusip"] == "HHH")["shares"] == 27_852_064 and m["total"] == 10_600
    for q, acc in (("2020Q1", "b1"), ("2020Q2", "c1")):
        assert p[q]["cik"] == 1 and p[q]["ciks"] == [1] and p[q]["accessions"] == [acc] and p[q]["total"] == 10_000


# ---------------- build: splits, SH/PRN flips ----------------

def _entry(shares, value, basis="SH", ticker=None):
    return {"sec_key": "K", "cusip": "C", "ticker": ticker, "issuer": "X", "basis": basis,
            "shares": shares, "value": value, "bvalue": value, "weight": 0.0}


def test_build_spinoff_adjustments_are_not_splits():
    from atlas.build import clean_split
    for r in (2, 3, 4, 0.5, 1 / 3, 1.5, 1.25, 2 / 3, 1.333, 20, 50, 0.125, 0.2):
        assert clean_split(r), r
    for r in (1.281, 1.253, 1.196, 1.128, 1.054, 1.048, 1.324, 1.323, 0.947, 1.973, 1.0):
        assert not clean_split(r), r


def test_build_inferred_split_needs_consensus():
    from atlas.build import consensus_split
    pos = lambda s, px: {"shares": s, "value": s * px}
    # Greenlight CAPRI 2024Q4: doubled the position after a 50% drop; 7 other holders unchanged -> no split
    capri = [(pos(1_086_645, 42.44), pos(2_103_717, 21.06))] + [(pos(1000 * i, 42.44), pos(1000 * i, 21.06)) for i in range(1, 8)]
    assert consensus_split(capri, 42.44 / 21.06) == 1.0
    # Citadel TMDX 2024Q2: cut by 54.5% while the price doubled; another holder unchanged -> no split
    tmdx = [(pos(171_834, 73.9), pos(78_134, 150.6)), (pos(5000, 73.9), pos(5000, 150.6))]
    assert consensus_split(tmdx, 73.9 / 150.6) == 1.0
    # a real 2:1 split moves every holder (one also bought a little)
    real = [(pos(100, 50), pos(200, 25.5)), (pos(300, 50), pos(600, 25.5)), (pos(40, 50), pos(90, 25.5))]
    assert consensus_split(real, 50 / 25.5) == 2
    assert consensus_split(real, 1.0) == 1.0  # holders agree but the security's price did not move
    # a single holder needs both ratios within 2%
    assert consensus_split([(pos(100, 400), pos(400, 101))], 400 / 101) == 4
    assert consensus_split([(pos(1_086_645, 42.44), pos(2_103_717, 21.06))], 42.44 / 21.06) == 1.0


def test_build_principal_amount_never_splits():
    from atlas.build import diff
    # Citadel INSMED 0.75% note 2024Q2: principal $30.675M -> $15.755M is a TRIM, whatever split is on offer
    prev = {"K": _entry(30_675_000, 32_981_716, "PRN")}
    cur = {"K": _entry(15_755_000, 33_320_498, "PRN")}
    ctype, sb, sa, vd, factor = diff(prev, cur, {"K": 0.5})["K"]
    assert (ctype, factor, sb, sa) == ("TRIM", 1.0, 30_675_000, 15_755_000) and vd < 0


def test_build_sh_prn_flip_is_one_change_by_value():
    from atlas.build import by_key, diff
    r = lambda st, sh, v: {"sec_key": "CUSIP:252131AH0", "cusip": "252131AH0", "ticker": None, "issuer": "DEXCOM",
                           "share_type": st, "shares": sh, "value": v, "weight": 0.1}
    # de-shaw DEXCOM note: 2023Q1 PRN 97.4M ($275.6M), 2023Q2 labelled SH 107.3M ($334.6M), 2023Q3 PRN 10M ($23.4M)
    q1, q2, q3 = (by_key([r("PRN", 97_404_000, 275_584_148)]), by_key([r("SH", 107_304_000, 334_555_845)]),
                  by_key([r("PRN", 10_000_000, 23_351_070)]))
    for a, b, want, vd in ((q1, q2, "ADD", 58_971_697), (q2, q3, "TRIM", -311_204_775)):
        out = diff(a, b, {})
        assert list(out) == ["CUSIP:252131AH0"]
        assert out["CUSIP:252131AH0"][0] == want and out["CUSIP:252131AH0"][3] == vd
    assert diff(q1, by_key([r("SH", 107_304_000, 275_584_148 * 1.001)]), {})["CUSIP:252131AH0"][0] == "HOLD"
    # SH and PRN rows of one security in one quarter (tudor BMY + CVR) are one entry, priced from the SH rows only
    both = by_key([r("SH", 14_868, 1_145_000), r("PRN", 2_264_818, 3_737_000)])
    (e,) = both.values()
    assert e["basis"] == "SH" and e["shares"] == 14_868 and e["value"] == 4_882_000 and e["bvalue"] == 1_145_000
    out = diff(both, by_key([r("SH", 10_718, 762_000)]), {})
    assert len(out) == 1 and out["CUSIP:252131AH0"][0] == "TRIM"
    assert abs(out["CUSIP:252131AH0"][3] - (10_718 - 14_868) * 762_000 / 10_718) < 1


def test_build_one_change_per_security(con):
    dup = con.execute("""SELECT COUNT(*) FROM (SELECT fund_slug, quarter, sec_key FROM quarter_changes
                         GROUP BY 1, 2, 3 HAVING COUNT(*) > 1)""").fetchone()[0]
    assert dup == 0
    # no split factor on a principal amount
    prn = con.execute("""SELECT COUNT(*) FROM quarter_changes c WHERE split_factor != 1 AND EXISTS (SELECT 1 FROM positions p
                         WHERE p.fund_slug = c.fund_slug AND p.quarter = c.quarter AND p.sec_key = c.sec_key
                         AND p.put_call IS NULL AND p.share_type = 'PRN')""").fetchone()[0]
    assert prn == 0


# ---------------- scorecard coverage and export aggregation (synthetic) ----------------

def _score_book(series: dict[str, dict[str, float]]):
    from atlas.scorecard import PriceBook
    con = sqlite3.connect(":memory:")
    con.execute("CREATE TABLE prices (ticker TEXT, date TEXT, adj_close REAL)")
    con.executemany("INSERT INTO prices VALUES (?,?,?)", [(t, d, p) for t, s in series.items() for d, p in s.items()])
    return PriceBook(con)


DAYS = [f"2020-01-{d:02d}" for d in range(1, 31)]


def test_score_export_unscorable_period_holds_cash_and_curve_starts_at_first_copy():
    from atlas.scorecard import coverage_status, plan_events, simulate
    spy = {d: 100 + i for i, d in enumerate(DAYS)}
    a = {d: 10 * (1.01 ** i) for i, d in enumerate(DAYS)}  # A rises 1% a day
    book = _score_book({"SPY": spy, "A": a})
    events = [("2020-01-02", "2019Q3", [("CUSIP:X", 100.0)]),   # nothing priced: leading cash, curve must not start here
              ("2020-01-05", "2019Q4", [("A", 100.0)]),
              ("2020-01-10", "2020Q1", [("CUSIP:Y", 90.0), ("A", 10.0)]),  # 10% priced: unscorable, A must NOT be kept
              ("2020-01-20", "2020Q2", [("A", 50.0)])]
    plans = plan_events(book, DAYS, events)
    assert [round(p[2], 2) for p in plans] == [0.0, 1.0, 0.1, 1.0] and [bool(p[3]) for p in plans] == [False, True, False, True]
    sim = simulate(book, DAYS, plans, "equal")
    assert sim["curve"][0][0] == "2020-01-06" and sim["bench"][0][1] == 1.0
    v = dict(sim["curve"])
    assert v["2020-01-11"] == v["2020-01-15"] == v["2020-01-21"]  # cash between the 2020Q1 and 2020Q2 filings
    assert v["2020-01-25"] > v["2020-01-21"]
    assert len(sim["periods"]) == 2  # the cash period is not a hit-rate period
    st = coverage_status(plans)
    assert st["scorable_periods"] == 2 and st["total_periods"] == 4 and not st["scored"] and "2 of 4" in st["reason"]
    assert coverage_status(plans[1:2] * 3 + plans[2:3] * 2)["scored"]  # 3 of 5 = 60%


def test_score_export_unpriced_top10_lowers_coverage_without_promoting_smaller_names():
    from atlas.scorecard import plan_events, simulate
    spy = {d: 100.0 for d in DAYS}
    flat = {d: 5.0 for d in DAYS}
    gone = {d: 20.0 for d in DAYS[:12]}  # stops trading on day 12: held at its last close afterwards
    book = _score_book({"SPY": spy, "GONE": gone, **{f"S{i}": flat for i in range(1, 12)}})
    top = [("DELISTED", 15.0)] + [(f"S{i}", 10.0 - i * 0.1) for i in range(1, 10)] + [("S11", 1.0)]
    (p,) = plan_events(book, DAYS, [("2020-01-02", "2020Q1", top)])
    names = [t for t, _ in p[3]]
    assert "S11" not in names and "DELISTED" not in names and len(names) == 9
    assert abs(p[2] - (sum(v for _, v in top[1:10]) / sum(v for _, v in top[:10]))) < 1e-12
    (p,) = plan_events(book, DAYS, [("2020-01-02", "2020Q1", [("GONE", 50.0), ("S1", 50.0)])])
    sim = simulate(book, DAYS, [p], "value")
    assert dict(sim["curve"])["2020-01-30"] == 1.0  # GONE's last price carries; no crash, no drop to zero
    (p,) = plan_events(book, DAYS, [("2020-01-14", "2020Q2", [("GONE", 50.0), ("S1", 50.0)])])
    assert p[2] == 0.5 and p[3] == []  # a name that already stopped trading cannot be bought


def _chg(fund, key, ct, sb, sa, vd, q="2022Q2"):
    return {"fund_slug": fund, "quarter": q, "sec_key": key, "change_type": ct, "shares_before": sb, "shares_after": sa,
            "shares_delta": sa - sb, "value_before": 0.0, "value_after": 0.0, "value_delta": vd,
            "weight_before": 0.0, "weight_after": 0.0}


def test_score_export_one_change_and_holder_per_fund_and_security():
    from atlas.export import merge_changes, merge_positions
    rows = [_chg("tudor", "BMY", "NEW", 0, 14868, 1_145_000), _chg("tudor", "BMY", "NEW", 0, 2_264_818, 3_737_000),
            _chg("tudor", "BMY", "ADD", 10718, 277869, 19_221_827, "2022Q4"), _chg("tudor", "BMY", "EXIT", 2_264_818, 0, -4_190_000, "2022Q4"),
            _chg("de-shaw", "CUSIP:252131AH0", "NEW", 0, 107_304_000, 334_555_845, "2023Q2"),
            _chg("de-shaw", "CUSIP:252131AH0", "EXIT", 97_404_000, 0, -275_584_148, "2023Q2"),
            _chg("aqr", "BMY", "HOLD", 10, 10, 0), _chg("aqr", "BMY", "HOLD", 5, 5, 0)]
    m = merge_changes(rows)
    assert len(m) == 4
    assert m[("tudor", "2022Q2", "BMY")]["change_type"] == "NEW" and m[("tudor", "2022Q2", "BMY")]["value_delta"] == 4_882_000
    assert m[("tudor", "2022Q4", "BMY")]["change_type"] == "ADD" and m[("tudor", "2022Q4", "BMY")]["value_delta"] == 15_031_827
    assert m[("de-shaw", "2023Q2", "CUSIP:252131AH0")]["change_type"] == "ADD"  # an SH/PRN switch is not NEW + EXIT
    assert m[("aqr", "2022Q2", "BMY")]["change_type"] == "HOLD"
    pos = lambda f, st, sh, v: {"fund_slug": f, "quarter": "2022Q2", "sec_key": "BMY", "share_type": st, "shares": sh,
                                "value_usd": v, "weight": v / 1e9}
    out = merge_positions([pos("tudor", "PRN", 2_264_818, 3_737_000), pos("tudor", "SH", 14868, 1_145_000), pos("aqr", "SH", 10, 900)])
    assert [p["fund_slug"] for p in out] == ["tudor", "aqr"]
    assert out[0]["shares"] == 14868 and out[0]["value_usd"] == 4_882_000  # principal is not added to the share count


def test_score_export_consensus_keeps_every_row_with_two_buyers():
    from atlas.export import consensus_board
    by = lambda n: [{"f": f"f{i}", "c": "NEW", "vd": 100 - i, "wa": 0.01} for i in range(n)]
    rows = [{"k": f"K{i}", "buyers": b, "by": by(b), "sb": [{"f": "x", "c": "EXIT", "vd": -1}], "sellers": 1}
            for i, b in enumerate([9, 5, 3, 2, 2, 1])]
    out = consensus_board(rows, full=2)
    assert [r["k"] for r in out] == ["K0", "K1", "K2", "K3", "K4"]  # nothing with 2+ buyers is cut
    assert out[0]["sb"] and out[0]["by"][0]["wa"] == 0.01
    assert out[3]["sb"] == [] and out[3]["sellers"] == 1 and out[3]["by"] == [{"f": "f0", "c": "NEW", "vd": 100}, {"f": "f1", "c": "NEW", "vd": 99}]


def test_score_export_figi_marker_stripped_from_keys():
    from atlas.export import clean_ticker, merge_changes, norm_key, slugify_ticker
    assert clean_ticker("QRVO*") == "QRVO" and clean_ticker(" LLYVK* ") == "LLYVK" and clean_ticker("BRK.B") == "BRK.B"
    assert clean_ticker(None) is None and clean_ticker("*") is None
    assert norm_key("ROKU*") == "ROKU" and norm_key("CUSIP:74736K101") == "CUSIP:74736K101"
    assert slugify_ticker(norm_key("WBD*")) == "wbd"
    m = merge_changes([_chg("starboard", "QRVO*", "ADD", 10, 20, 5), _chg("starboard", "QRVO", "ADD", 1, 2, 1)])
    assert list(m) == [("starboard", "2022Q2", "QRVO")] and m[("starboard", "2022Q2", "QRVO")]["value_delta"] == 6


# ---------------- integration ----------------

def test_integ_scorecard_reads_every_merged_chain_cik():
    """Copy events use each merged CIK's original filing (pershing-square 2025Q2 HHH 18.85M + 9M), not dropped books."""
    from atlas.db import SCHEMA
    from atlas.scorecard import rebalance_events
    con = sqlite3.connect(":memory:")
    con.row_factory = sqlite3.Row
    con.executescript(SCHEMA)
    for acc, cik, day, amend, rows in (("a1", 1, "2025-08-14", 0, [("HHH", 1_300), ("B", 8_700)]),
                                       ("a1A", 1, "2025-09-01", 1, [("C", 50)]),
                                       ("a2", 2, "2025-08-15", 0, [("HHH", 600)]),
                                       ("a3", 3, "2025-08-14", 0, [("B", 8_700)])):  # a dropped repeat book
        con.execute("INSERT INTO filings VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    (acc, cik, "f", None, "2025Q2", day, "13F-HR", amend, None, "13F HOLDINGS REPORT",
                     0, None, 0, 1, len(rows)))
        con.executemany("INSERT INTO holdings VALUES (?,?,?,?,?,?,?,?,?)",
                        [(acc, c, None, "X", "COM", 1, "SH", v, None) for c, v in rows])
    con.execute("INSERT INTO fund_quarters VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
                ("f", "2025Q2", "2025-06-30", 1, "a1,a1A,a2", None, None, 0, 0, 0, 0, 0, 0))
    (filed, q, top), = rebalance_events(con, "f")
    assert (filed, q) == ("2025-08-15", "2025Q2") and top == [("CUSIP:B", 8_700), ("CUSIP:HHH", 1_900)]
