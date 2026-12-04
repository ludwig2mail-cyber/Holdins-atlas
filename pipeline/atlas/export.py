"""Precompute everything the website needs into small JSON files (web/public/data).

Files are written to a temp dir and swapped in at the end, so a failed run
leaves the previous good export in place. Shapes mirror web/lib/types.ts.
"""
from __future__ import annotations

import json
import logging
import re
import shutil
import sqlite3
from collections import defaultdict
from datetime import date, datetime, timezone

from .config import WEB_DATA, Fund
from .edgar import filing_deadline, quarter_end

log = logging.getLogger("atlas.export")

KEEP_UPPER = {"LLC", "LP", "ETF", "PLC", "NV", "SA", "AG", "ADR", "REIT", "II", "III", "IV", "USA", "US", "SE",
              "AB", "ASA", "N.V.", "S.A.", "L.P.", "AI", "IT", "CL", "SPDR", "TR", "BHD", "SPA", "AS", "NA",
              # short company acronyms that read wrong title-cased ('Sk Hynix', 'Asml')
              "SK", "LG", "ASML", "NXP", "AMC", "UK",
              "BP", "CRH", "HP", "IBM", "AMD", "CVS", "UBS", "HSBC", "BHP", "KKR", "TPG", "CSX", "PPG", "NRG", "ADT", "ABB"}


# An EDGAR filer suffix after the name ('CORP /DE/', 'LTD/CN', 'INC /NEW'): a state or disambiguator, not part of the name.
# A single letter before the slash is a legal form instead ('A/S') and stays.
_FILER_SUFFIX = re.compile(r"\s*/[A-Za-z]{0,5}/?\s*$")
# Brand spellings that title-casing would get wrong ('Ishares' -> 'iShares').
BRAND = {"ISHARES": "iShares", "JPMORGAN": "JPMorgan", "VANECK": "VanEck", "MSCI": "MSCI", "QQQ": "QQQ", "FTSE": "FTSE",
         "MBS": "MBS", "USD": "USD", "EAFE": "EAFE", "MCCORMICK": "McCormick", "MERCADOLIBRE": "MercadoLibre",
         "GLOBALFOUNDRIES": "GlobalFoundries", "BLACKBERRY": "BlackBerry", "SITIME": "SiTime"}
# Small words that stay lower case inside a name ('Bank of America', 'Jack in the Box').
SMALL = {"OF", "AND", "THE", "IN", "FOR", "DE"}
# Trailing legal forms a source sometimes appends in mixed case to an all-caps name ('PROCTER & GAMBLE Co').
_TAIL_FORMS = re.compile(r"(,?\s+(Inc|Corp|Co|Ltd|plc|SA|NV|AG|LP)\.?)+$", re.I)
# The same marker without a slash, after a company form ('DUKE ENERGY CORP NEW', 'RAMBUS INC DEL').
_FORM_SUFFIX = re.compile(r"\b(INC|CORP|CO|LTD|PLC|HLDGS|HOLDINGS|GROUP|TR|LP|LLC)(\.?)\s+(NEW|DEL)$")


def pretty(name: str | None) -> str:
    """Title-case an all-caps issuer name for display ('SK HYNIX INC' -> 'SK Hynix Inc'). A name that already has
    mixed case is the issuer's own spelling and stays as written, unless only a legal form after an all-caps name is
    mixed ('ELI LILLY & Co' -> 'Eli Lilly & Co'). Tokens with '&' or digits ('S&P', '3M'), initials ('E.W.'), short
    acronyms in KEEP_UPPER and brand spellings in BRAND ('iShares') keep their form; 'of', 'and', 'the' inside a name
    are lower case. Words are capitalised part by part across '-' and '/' ('COCA-COLA' -> 'Coca-Cola'), and a
    trailing EDGAR filer suffix ('/DE/', '/tx', 'INC NEW') is dropped."""
    if not name:
        return ""
    name = name.strip()
    for _ in range(2):
        m = _FILER_SUFFIX.search(name)
        if not m or re.search(r"(^|\s)[A-Za-z]$", name[:m.start()]) or not name[:m.start()].strip():
            break
        name = name[:m.start()]
    tail, acronyms = "", False
    if name != name.upper():
        # an all-caps name with only a mixed-case legal form after it ('ELI LILLY & Co') is still all caps
        t = _TAIL_FORMS.search(name)
        head = name[:t.start()] if t else name
        if not t or head != head.upper() or not re.search(r"[A-Z]{2}", head):
            return name
        # these sources keep a short ticker-like name in capitals ('APA Corp', 'BW LPG Ltd'): leave those as they are
        name, tail, acronyms = head, name[t.start():], True
    name = _FORM_SUFFIX.sub(r"\1\2", name)

    def cap(part: str) -> str:
        # first letter up, the rest down, skipping leading punctuation ('(THE)' -> '(The)', "DICK'S" -> "Dick's")
        return re.sub(r"[A-Za-z]", lambda m: m.group(0).upper(), part.lower(), count=1)

    single = len(name.split()) == 1

    def word(w: str, inner: bool) -> str:
        if w in BRAND:
            return BRAND[w]
        if inner and w in SMALL:
            return w.lower()
        if acronyms and w.isalpha() and len(w) <= 4 and w != "ST" and (single or not re.search(r"[AEIOU]", w)):
            return w
        if re.fullmatch(r"([A-Z]\.)+,?", w):  # initials ('E.W.', 'U.S.')
            return w
        if "&" in w or any(c.isdigit() for c in w) or w in KEEP_UPPER or w.strip(",.;:()'\"") in KEEP_UPPER:
            return w
        return "/".join("-".join(cap(p) for p in seg.split("-")) for seg in w.split("/"))

    words = name.split()
    return " ".join(word(w, 0 < i < len(words) - 1) for i, w in enumerate(words)) + tail


# Legal forms dropped from a listed company's display name ('Microsoft Corp' -> 'Microsoft'); the ticker beside it
# already identifies the security. Names without a ticker keep the full legal name.
_LEGAL = re.compile(r"(,?\s+(Inc|Corp|Corporation|Co|Ltd|Limited|Plc|S\.?A|N\.?\s?V|S\.?A\.?B\.?\s+de\s+C\.?V|AG|L\.?P|"
                    r"Company|\(The\))\.?)+$", re.I)


# Listed names whose only source is an abbreviated feed title ('St Sr Utl Sl SE SPDR Etf-Usd'). Checked by hand.
NAME_BY_TICKER = {
    "XLU": "Utilities Select Sector SPDR Fund", "HYG": "iShares iBoxx $ High Yield Corporate Bond ETF",
    "LQD": "iShares iBoxx $ Investment Grade Corporate Bond ETF", "VTI": "Vanguard Total Stock Market ETF",
    "VUG": "Vanguard Growth ETF", "LHX": "L3Harris Technologies", "NSRGY": "Nestlé ADR",
    "OXY.WS": "Occidental Petroleum Warrants", "AAWW": "Atlas Air Worldwide Holdings",
}


def short_name(name: str) -> str:
    """'Amazon Com Inc' -> 'Amazon.com', 'Walt Disney Co' -> 'Walt Disney', 'Tesla, Inc.' -> 'Tesla'."""
    out = _LEGAL.sub("", name).rstrip(" ,")
    out = re.sub(r"\s*&$", "", out).rstrip(" ,")  # 'Eli Lilly & Co' -> 'Eli Lilly', not 'Eli Lilly &'
    out = re.sub(r"(\w) Com$", r"\1.com", out)
    out = re.sub(r"\bHldgs?\b", lambda m: "Holdings" if m.group(0).endswith("s") else "Holding", out)
    return out if len(out) >= 2 else name


def slugify_ticker(t: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", t.lower()).strip("-")


def clean_ticker(t: str | None) -> str | None:
    """Drop OpenFIGI marker characters ('QRVO*') and spaces so a ticker matches its prices and pages."""
    return re.sub(r"[\s*]+", "", t) or None if t else None


def norm_key(key: str) -> str:
    return key if key.startswith("CUSIP:") else clean_ticker(key) or key


CHANGE_SUMS = ("shares_before", "shares_after", "shares_delta", "value_before", "value_after", "value_delta",
               "weight_before", "weight_after")


def merge_changes(rows) -> dict[tuple[str, str, str], dict]:
    """One change per (fund, quarter, sec_key). Build keys changes by share type as well, so one security can have
    several rows (SH and PRN lines, an SH/PRN switch); a fund must count once and their deltas add up."""
    out: dict[tuple[str, str, str], dict] = {}
    types: dict[tuple[str, str, str], set] = defaultdict(set)
    for r in rows:
        k = (r["fund_slug"], r["quarter"], norm_key(r["sec_key"]))
        types[k].add(r["change_type"])
        if k not in out:
            out[k] = {**dict(r), "sec_key": k[2]}
            continue
        m = out[k]
        for f in CHANGE_SUMS:
            m[f] = (m[f] or 0) + (r[f] or 0)
        vd = m["value_delta"]
        m["change_type"] = ("NEW" if not m["shares_before"] else "EXIT" if not m["shares_after"]
                            else "HOLD" if types[k] == {"HOLD"} or not vd else "ADD" if vd > 0 else "TRIM")
    return out


def merge_positions(rows) -> list[dict]:
    """Stock positions summed per (fund, quarter, sec_key), largest first. Values and weights add up; the share
    count comes from the SH lines when there are any (a PRN line's principal amount is not a share count)."""
    out: dict[tuple[str, str, str], dict] = {}
    for r in rows:
        k = (r["fund_slug"], r["quarter"], norm_key(r["sec_key"]))
        sh = r["shares"] or 0
        if k in out:
            m = out[k]
            if r["share_type"] == m["share_type"]:
                m["shares"] += sh
            elif r["share_type"] == "SH":
                m["shares"], m["share_type"] = sh, "SH"
            m["value_usd"] += r["value_usd"] or 0
            m["weight"] = (m["weight"] or 0) + (r["weight"] or 0)
        else:
            out[k] = {**dict(r), "sec_key": k[2], "shares": sh, "value_usd": r["value_usd"] or 0}
    return sorted(out.values(), key=lambda p: -p["value_usd"])


def consensus_board(consensus: list[dict]) -> list[dict]:
    """Every row with 2+ buyers (ranked), with every buyer and seller in full: the board's style / sector /
    new-only filters re-rank the whole set and count a style's sellers from `sb`, and shows each buyer's weight."""
    return [c for c in consensus if c["buyers"] >= 2]


def initials(name: str) -> str:
    words = [w for w in re.split(r"[\s&,.]+", name) if w and w[0].isalpha() and w.lower() not in ("and", "the", "of")]
    return "".join(w[0] for w in words[:2]).upper()


def r4(x):
    return None if x is None else round(x, 4)


def r0(x):
    return None if x is None else round(x)


def money(v: float) -> str:
    a = abs(v)
    for div, suf in ((1e12, "T"), (1e9, "B"), (1e6, "M"), (1e3, "K")):
        if a >= div:
            s = f"{a / div:.1f}".rstrip("0").rstrip(".")
            return f"${s}{suf}"
    return f"${a:.0f}"


class Writer:
    def __init__(self):
        self.tmp = WEB_DATA.with_name("data.tmp")
        shutil.rmtree(self.tmp, ignore_errors=True)
        self.tmp.mkdir(parents=True)
        self.bytes = 0

    def write(self, rel: str, obj) -> None:
        p = self.tmp / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        s = json.dumps(obj, separators=(",", ":"), ensure_ascii=False)
        p.write_text(s)
        self.bytes += len(s)

    def commit(self) -> None:
        old = WEB_DATA.with_name("data.old")
        shutil.rmtree(old, ignore_errors=True)
        if WEB_DATA.exists():
            WEB_DATA.rename(old)
        self.tmp.rename(WEB_DATA)
        shutil.rmtree(old, ignore_errors=True)


def export(con: sqlite3.Connection, funds: list[Fund]) -> None:
    w = Writer()
    fmap = {f.slug: f for f in funds}
    secs = {r["cusip"]: dict(r) for r in con.execute("SELECT * FROM securities")}
    con.create_function("norm_key", 1, norm_key, deterministic=True)
    by_ticker: dict[str, dict] = {}
    for s in secs.values():
        t = clean_ticker(s["ticker"])
        if t and t not in by_ticker:
            by_ticker[t] = s

    etf_re = re.compile(r"\b(ETF|ISHARES|SPDR|PROSHARES|SELECT SECTOR|INVESCO QQQ|VANGUARD \w+ (FDS|FD|TR)|DIREXION)\b", re.I)

    def is_etf(key: str) -> bool:
        s = secs.get(key[6:], {}) if key.startswith("CUSIP:") else by_ticker.get(key, {})
        return (s.get("sector") == "ETFs & Funds" or s.get("security_type") in ("ETP", "Closed-End Fund", "Open-End Fund")
                or bool(etf_re.search(s.get("name") or "")))

    def sec_info(key: str, issuer: str | None = None) -> tuple[str | None, str, str | None]:
        """(ticker, display name, sector) for a sec_key."""
        if key.startswith("CUSIP:"):
            s = secs.get(key[6:], {})
            return None, pretty(s.get("name") or issuer), s.get("sector")
        s = by_ticker.get(key, {})
        return key, NAME_BY_TICKER.get(key) or short_name(pretty(s.get("name") or issuer)), s.get("sector")

    fq_rows = [dict(r) for r in con.execute("SELECT * FROM fund_quarters ORDER BY quarter")]
    all_quarters = sorted({r["quarter"] for r in fq_rows})
    # The latest quarter counts once at least half the funds have filed it.
    counts = defaultdict(int)
    for r in fq_rows:
        counts[r["quarter"]] += 1
    quarters = [q for q in all_quarters if counts[q] >= max(3, len(funds) // 2)] or all_quarters
    latest = quarters[-1]
    fq = defaultdict(dict)
    for r in fq_rows:
        fq[r["fund_slug"]][r["quarter"]] = r

    # ---------- stock universe ----------
    # A stock gets a page when it matters to someone: >= 0.1% of the book at 3+ funds in one of the last 8 quarters,
    # or a top-10 holding of any fund in any quarter. (Quant books hold thousands of names at tiny weights.)
    pos_latest8 = con.execute(f"""
        SELECT k, MAX(n) FROM (SELECT norm_key(sec_key) k, quarter, COUNT(DISTINCT fund_slug) n FROM positions
        WHERE put_call IS NULL AND ticker IS NOT NULL AND quarter >= ? AND weight >= 0.001 GROUP BY 1, 2) GROUP BY 1""",
                              (quarters[max(0, len(quarters) - 8)],)).fetchall()
    universe = {r[0] for r in pos_latest8 if r[1] >= 3}
    for r in con.execute("""SELECT fund_slug, quarter, sec_key FROM (
            SELECT fund_slug, quarter, norm_key(sec_key) sec_key, ROW_NUMBER() OVER (PARTITION BY fund_slug, quarter ORDER BY value_usd DESC) rk
            FROM positions WHERE put_call IS NULL AND ticker IS NOT NULL) WHERE rk <= 10"""):
        universe.add(r[2])
    stock_slug = {k: slugify_ticker(k) for k in universe}

    # ---------- per-fund files ----------
    sp = con.execute("SELECT value FROM meta WHERE key='sp500_sectors'").fetchone()
    sp500 = json.loads(sp[0]) if sp else None
    scores = defaultdict(dict)
    if con.execute("SELECT name FROM sqlite_master WHERE name='scores'").fetchone():
        for r in con.execute("SELECT * FROM scores"):
            scores[r["fund_slug"]][r["method"]] = {"metrics": json.loads(r["metrics"]), "curve": json.loads(r["curve"])}
    score_status = {}
    if con.execute("SELECT name FROM sqlite_master WHERE name='score_status'").fetchone():
        for r in con.execute("SELECT fund_slug, info FROM score_status"):
            i = json.loads(r[1])
            score_status[r[0]] = {"scored": i["scored"], "reason": i["reason"], "coverage": r4(i["coverage"]),
                                  "scorablePeriods": i["scorable_periods"], "periods": i["total_periods"]}

    funds_index = []
    game = []
    for f in funds:
        qs = fq.get(f.slug, {})
        if not qs:
            log.warning("no data for %s", f.slug)
            continue
        fund_qs = sorted(qs)
        positions_by_q = defaultdict(list)
        for r in con.execute("SELECT * FROM positions WHERE fund_slug=?", (f.slug,)):
            positions_by_q[r["quarter"]].append({**dict(r), "sec_key": norm_key(r["sec_key"])})
        changes_by_q = defaultdict(dict)
        for (_, q, k), c in merge_changes(con.execute("SELECT * FROM quarter_changes WHERE fund_slug=?", (f.slug,))).items():
            changes_by_q[q][k] = c

        treemaps, sectors = {}, {}
        for q in fund_qs:
            stock = sorted([p for p in positions_by_q[q] if not p["put_call"]], key=lambda p: -p["value_usd"])
            merged = merge_positions(stock)  # one tile per security even if it was filed as SH and PRN lines
            ch = changes_by_q.get(q, {})
            tiles = []
            for p in merged[:30]:
                t, n, _ = sec_info(p["sec_key"], p["issuer"])
                c = ch.get(p["sec_key"], {}).get("change_type") if ch else None
                tiles.append({"k": p["sec_key"], "t": t, "s": stock_slug.get(p["sec_key"]), "n": n, "w": r4(p["weight"]), "v": r0(p["value_usd"]), "c": c})
            treemaps[q] = tiles
            sec_w = defaultdict(float)
            for p in stock:
                sec_w[sec_info(p["sec_key"])[2] or "Unclassified"] += p["weight"] or 0
            sectors[q] = {k: r4(v) for k, v in sorted(sec_w.items(), key=lambda kv: -kv[1])}

            # per-quarter detail file
            holdings = []
            for p in stock[:250]:
                t, n, sector = sec_info(p["sec_key"], p["issuer"])
                c = ch.get(p["sec_key"]) if ch else None
                holdings.append({
                    "k": p["sec_key"], "t": t, "s": stock_slug.get(p["sec_key"]), "n": n, "cl": p["class"],
                    "sec": sector, "sh": r0(p["shares"]), "st": p["share_type"], "v": r0(p["value_usd"]),
                    "w": r4(p["weight"]), "c": c and c["change_type"], "dsh": c and r0(c["shares_delta"]),
                    "pct": c and (r4(c["shares_delta"] / c["shares_before"]) if c["shares_before"] else None),
                })
            options = []
            for p in sorted([p for p in positions_by_q[q] if p["put_call"]], key=lambda p: -p["value_usd"])[:50]:
                t, n, _ = sec_info(p["sec_key"], p["issuer"])
                options.append({"k": p["sec_key"], "t": t, "s": stock_slug.get(p["sec_key"]), "n": n,
                                "pc": p["put_call"], "sh": r0(p["shares"]), "v": r0(p["value_usd"])})
            moves = {}
            for ct in ("NEW", "ADD", "TRIM", "EXIT"):
                lst = sorted([c for c in ch.values() if c["change_type"] == ct], key=lambda c: -abs(c["value_delta"]))
                moves[ct] = [{
                    "k": c["sec_key"], "t": sec_info(c["sec_key"])[0], "s": stock_slug.get(c["sec_key"]),
                    "n": sec_info(c["sec_key"], c["issuer"])[1], "sb": r0(c["shares_before"]), "sa": r0(c["shares_after"]),
                    "dsh": r0(c["shares_delta"]), "pct": r4(c["shares_delta"] / c["shares_before"]) if c["shares_before"] else None,
                    "vd": r0(c["value_delta"]), "wb": r4(c["weight_before"]), "wa": r4(c["weight_after"]),
                    "split": c["split_factor"] if c["split_factor"] and c["split_factor"] != 1 else None,
                } for c in lst[:50]]
            moves_count = {ct: sum(1 for c in ch.values() if c["change_type"] == ct) for ct in ("NEW", "ADD", "TRIM", "EXIT", "HOLD")}
            w.write(f"fund/{f.slug}/{q}.json", {"q": q, "holdings": holdings, "holdingsTotal": len(stock),
                                                 "options": options, "optionsTotal": len(positions_by_q[q]) - len(stock),
                                                 "moves": moves, "moveCounts": moves_count if ch else None})

        # stacked area: latest top-10 weights across all quarters
        last_q = fund_qs[-1]
        top_keys = [t["k"] for t in treemaps[last_q][:10]]
        weights_by_q = {q: {p["sec_key"]: p["weight"] or 0 for p in merge_positions(x for x in positions_by_q[q] if not x["put_call"])}
                        for q in fund_qs}
        history = {
            "keys": top_keys,
            "labels": [sec_info(k)[0] or sec_info(k)[1][:14] for k in top_keys],
            "rows": [{"q": q, "w": [r4(weights_by_q[q].get(k, 0)) for k in top_keys],
                      "other": r4(max(0, 1 - sum(weights_by_q[q].get(k, 0) for k in top_keys)))} for q in fund_qs],
        }
        quarters_out = [{
            "q": q, "period": qs[q]["period"], "filedAt": qs[q]["first_filed_at"], "lastFiledAt": qs[q]["last_filed_at"],
            "value": r0(qs[q]["total_value"]), "stockValue": r0(qs[q]["stock_value"]), "n": qs[q]["n_positions"],
            "nOptions": qs[q]["n_options"], "top10": r4(qs[q]["top10_weight"]), "turnover": r4(qs[q]["turnover"]),
            "cik": qs[q]["cik"], "accessions": qs[q]["accessions"].split(","),
        } for q in fund_qs]
        status = score_status.get(f.slug)
        # a fund with too few copyable filings gets no curve or metrics, only its coverage and the reason
        sc = scores.get(f.slug, {}) if not status or status["scored"] else {}
        fund_obj = {
            "slug": f.slug, "name": f.name, "manager": f.manager, "style": f.style, "description": f.description,
            "cik": f.cik, "ciks": f.all_ciks, "initials": initials(f.name),
            "quarters": quarters_out, "treemaps": treemaps, "history": history, "sectors": sectors,
            "score": {m: {"metrics": v["metrics"], "curve": v["curve"]} for m, v in sc.items()} or None,
            "scoreStatus": status,
        }
        w.write(f"fund/{f.slug}.json", fund_obj)
        lq = quarters_out[-1]
        funds_index.append({
            "slug": f.slug, "name": f.name, "manager": f.manager, "style": f.style, "description": f.description,
            "cik": f.cik, "initials": initials(f.name), "latestQuarter": last_q,
            "q": {x["q"]: {"v": x["value"], "n": x["n"], "f": x["filedAt"], "t10": x["top10"], "to": x["turnover"]}
                  for x in quarters_out},
            "top": [t["t"] or t["n"] for t in treemaps[last_q][:3]],
            "score": {m: v["metrics"] for m, v in sc.items()} or None, "scoreStatus": status,
        })
        for q in fund_qs[-12::3]:
            game.append({"slug": f.slug, "q": q, "tiles": [{"t": t["t"], "n": t["n"], "w": t["w"]} for t in treemaps[q][:10]]})
    w.write("funds.json", funds_index)
    w.write("game.json", game)

    # ---------- per-quarter files ----------
    fund_names = {f.slug: f.name for f in funds}
    for q in quarters:
        ch = list(merge_changes(con.execute("SELECT * FROM quarter_changes WHERE quarter=?", (q,))).values())
        holders = defaultdict(set)
        for r in con.execute("""SELECT norm_key(sec_key), fund_slug FROM positions WHERE quarter=? AND put_call IS NULL
                                AND (shares > 0 OR value_usd > 0)""", (q,)):
            holders[r[0]].add(r[1])
        per_key = defaultdict(lambda: {"buyers": [], "sellers": [], "added": 0.0, "sold": 0.0, "new": 0})
        for c in ch:
            if c["change_type"] in ("NEW", "ADD"):
                pk = per_key[c["sec_key"]]
                pk["buyers"].append({"f": c["fund_slug"], "c": c["change_type"], "vd": r0(c["value_delta"]), "wa": r4(c["weight_after"])})
                pk["added"] += c["value_delta"]
                pk["new"] += c["change_type"] == "NEW"
            elif c["change_type"] in ("TRIM", "EXIT"):
                pk = per_key[c["sec_key"]]
                pk["sellers"].append({"f": c["fund_slug"], "c": c["change_type"], "vd": r0(c["value_delta"])})
                pk["sold"] += -c["value_delta"]
        consensus = []
        for k, v in per_key.items():
            t, n, sector = sec_info(k)
            consensus.append({"k": k, "t": t, "s": stock_slug.get(k), "n": n, "sec": sector or "Unclassified", "etf": is_etf(k),
                              "buyers": len(v["buyers"]), "newBuyers": v["new"], "sellers": len(v["sellers"]),
                              "holders": len(holders.get(k, ())), "added": r0(v["added"]), "sold": r0(v["sold"]),
                              "by": sorted(v["buyers"], key=lambda b: -(b["vd"] or 0)),
                              "sb": sorted(v["sellers"], key=lambda b: (b["vd"] or 0))})
        consensus.sort(key=lambda c: (-c["buyers"], -(c["added"] or 0)))
        net = sorted([c for c in consensus if not c["etf"]], key=lambda c: -((c["added"] or 0) - (c["sold"] or 0)))

        def move_list(ct: tuple[str, ...], reverse_sign: bool, n: int = 40):
            lst = [c for c in ch if c["change_type"] in ct]
            lst.sort(key=lambda c: (c["value_delta"] if reverse_sign else -c["value_delta"]))
            out = []
            for c in lst[:n]:
                t, name, _ = sec_info(c["sec_key"], c["issuer"])
                out.append({"f": c["fund_slug"], "k": c["sec_key"], "t": t, "s": stock_slug.get(c["sec_key"]), "n": name, "etf": is_etf(c["sec_key"]),
                            "c": c["change_type"], "vd": r0(c["value_delta"]), "va": r0(c["value_after"]),
                            "wb": r4(c["weight_before"]), "wa": r4(c["weight_after"]),
                            "pct": r4(c["shares_delta"] / c["shares_before"]) if c["shares_before"] else None,
                            "text": describe(fund_names[c["fund_slug"]], c, t or name)})
            return out
        filed = [s for s in fq if q in fq[s]]
        board = consensus_board(consensus)
        # The full board (~2 MB raw) lives in its own file so pages that only need headlines stay light.
        w.write(f"consensus/{q}.json", board)
        w.write(f"quarter/{q}.json", {
            "q": q, "periodEnd": quarter_end(q), "deadline": filing_deadline(q).isoformat(),
            "filed": len(filed), "totalValue": r0(sum(fq[s][q]["total_value"] for s in filed)),
            "consensusTop": [c for c in board if not c["etf"]][:12],
            "mostBought": net[0] if net else None,
            "mostSold": net[-1] if net else None,
            "moves": {"new": move_list(("NEW",), False), "exits": move_list(("EXIT",), True),
                      "adds": move_list(("ADD",), False), "cuts": move_list(("TRIM",), True)},
        })

    # ---------- per-stock files ----------
    pos_rows = defaultdict(lambda: defaultdict(list))
    for r in con.execute(f"""SELECT * FROM positions WHERE put_call IS NULL
                             AND norm_key(sec_key) IN ({",".join("?" * len(universe))})""", list(universe)):
        pos_rows[norm_key(r["sec_key"])][r["quarter"]].append(r)
    # w_hold[k][q] = one merged position per fund; ch_by[k][q][fund] = one merged change per fund
    w_hold = {k: {q: [p for p in merge_positions(rows) if p["shares"]] for q, rows in by_q.items()}
              for k, by_q in pos_rows.items()}  # a zero-share line left in a filing is an exit, not a holder
    ch_by = defaultdict(lambda: defaultdict(dict))
    for (fund, q, k), c in merge_changes(con.execute(f"""SELECT * FROM quarter_changes
                             WHERE norm_key(sec_key) IN ({",".join("?" * len(universe))})""", list(universe))).items():
        ch_by[k][q][fund] = c
    search_stocks = []
    for k in sorted(universe):
        t, n, sector = sec_info(k)
        s = by_ticker.get(k, {})
        prices = con.execute("SELECT date, adj_close FROM prices WHERE ticker=? ORDER BY date", (k,)).fetchall()
        weekly = [[d, round(p, 2)] for i, (d, p) in enumerate(prices) if i % 5 == 0 or i == len(prices) - 1]
        own, hold_q = [], {}
        for q in quarters:
            rows = w_hold.get(k, {}).get(q, [])
            chq = ch_by[k].get(q, {})
            cts = [c["change_type"] for c in chq.values()]
            own.append({"q": q, "holders": len(rows), "shares": r0(sum(r["shares"] for r in rows)),
                        "value": r0(sum(r["value_usd"] for r in rows)),
                        "buyers": sum(1 for c in cts if c in ("NEW", "ADD")), "sellers": sum(1 for c in cts if c in ("TRIM", "EXIT")),
                        "new": cts.count("NEW"), "exits": cts.count("EXIT")})
            lst = [{"f": r["fund_slug"], "sh": r0(r["shares"]), "v": r0(r["value_usd"]), "w": r4(r["weight"]),
                    "c": chq[r["fund_slug"]]["change_type"] if r["fund_slug"] in chq else None,
                    "dsh": r0(chq[r["fund_slug"]]["shares_delta"]) if r["fund_slug"] in chq else None} for r in rows]
            held = {r["fund_slug"] for r in rows}
            lst += [{"f": c["fund_slug"], "sh": 0, "v": 0, "w": 0, "c": "EXIT", "dsh": r0(c["shares_delta"])}
                    for c in chq.values() if c["change_type"] == "EXIT" and c["fund_slug"] not in held]
            if lst:
                hold_q[q] = lst
        w.write(f"stock/{stock_slug[k]}.json", {
            "slug": stock_slug[k], "t": t, "n": n, "sector": sector, "industry": s.get("industry"),
            "cusips": sorted(c for c, x in secs.items() if clean_ticker(x["ticker"]) == k), "type": s.get("security_type"),
            "prices": weekly, "ownership": own, "holders": hold_q})
        search_stocks.append({"s": stock_slug[k], "t": t, "n": n, "h": own[-1]["holders"]})

    # ---------- small global files ----------
    w.write("search.json", {
        "funds": [{"slug": f["slug"], "name": f["name"], "manager": f["manager"], "style": f["style"]} for f in funds_index],
        "stocks": sorted(search_stocks, key=lambda s: -s["h"])})
    latest_filings = []
    for r in con.execute("""SELECT accession_no, cik, fund_slug, quarter, filed_at, form_type, amendment_type, total_value
                            FROM filings ORDER BY filed_at DESC, accession_no DESC LIMIT 40"""):
        latest_filings.append({"f": r["fund_slug"], "name": fmap[r["fund_slug"]].name, "q": r["quarter"],
                               "filedAt": r["filed_at"], "form": r["form_type"], "amend": r["amendment_type"],
                               "v": r0(r["total_value"]),
                               "url": f"https://www.sec.gov/Archives/edgar/data/{r['cik']}/{r['accession_no'].replace('-', '')}/"})
    w.write("latest-filings.json", latest_filings)
    w.write("scorecard.json", [{"slug": f["slug"], "name": f["name"], "style": f["style"], "initials": f["initials"],
                                "equal": (f["score"] or {}).get("equal"), "value": (f["score"] or {}).get("value"),
                                **(f["scoreStatus"] or {"scored": True})}
                               for f in funds_index if f["score"] or f["scoreStatus"]])
    lat = [fq[s][latest] for s in fq if latest in fq[s]]
    w.write("meta.json", {
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "latestQuarter": latest, "quarters": quarters,
        "quarterInfo": {q: {"periodEnd": quarter_end(q), "deadline": filing_deadline(q).isoformat(), "filed": counts[q]} for q in quarters},
        "fundsTracked": len(funds_index), "totalValueLatest": r0(sum(r["total_value"] for r in lat)),
        "filedLatest": len(lat), "latestFilingDate": latest_filings[0]["filedAt"] if latest_filings else None,
        "sp500Sectors": sp500, "stocks": len(universe),
        "sources": {"holdings": "SEC EDGAR Form 13F-HR", "tickers": "OpenFIGI", "sectors": "SEC SIC codes",
                    "prices": "Yahoo Finance (adjusted close)"},
    })
    w.commit()
    log.info("exported %d funds, %d quarters, %d stocks, %.1f MB", len(funds_index), len(quarters), len(universe), w.bytes / 1e6)


def portfolio_share(w: float | None) -> str:
    """'4.2% of the portfolio'; a weight that rounds to 0.0% reads 'under 0.1% of the portfolio', not '0%'."""
    w = (w or 0) * 100
    if w < 0.05:
        return "under 0.1% of the portfolio"
    return f"{w:.1f}%".replace(".0%", "%") + " of the portfolio"


def describe(fund: str, c: dict, sec: str) -> str:
    """One plain-English sentence for a fund's move. A cut that leaves no shares is an exit, whatever its label."""
    v = money(abs(c["value_delta"]))
    ct = c["change_type"]
    if ct == "EXIT" or (ct == "TRIM" and c.get("shares_after") == 0):
        return f"{fund} sold its entire {v} position in {sec}."
    now = f", now {portfolio_share(c['weight_after'])}" if c.get("weight_after") is not None else ""
    if ct == "NEW":
        return f"{fund} opened a new {v} position in {sec}{now}."
    pct = abs(c["shares_delta"] / c["shares_before"]) * 100 if c["shares_before"] else 0
    # whole percents, but never '+0%' for a sliver or '−100%' for a cut that still leaves shares
    share = f"{min(pct, 99.4) if ct == 'TRIM' else pct:.0f}%"
    if ct == "ADD":
        shares = "under 1% more shares" if pct < 0.5 else f"+{share} shares"
        return f"{fund} added {v} to {sec} ({shares}){now}."
    shares = "under 1% fewer shares" if pct < 0.5 else f"−{share} shares"
    return f"{fund} cut {sec} by {v} ({shares}){now}."
