"""Print sample outputs: a fund's top 10 for the latest quarter and its biggest moves.  python -m atlas.sample [slug]"""
import sys

from .db import connect


def main(slug: str = "berkshire-hathaway") -> None:
    con = connect()
    q = con.execute("SELECT MAX(quarter) FROM fund_quarters WHERE fund_slug=?", (slug,)).fetchone()[0]
    fq = con.execute("SELECT * FROM fund_quarters WHERE fund_slug=? AND quarter=?", (slug, q)).fetchone()
    print(f"\n{slug} — {q} (filed {fq['first_filed_at']}): ${fq['total_value'] / 1e9:,.1f}B total, "
          f"{fq['n_positions']} stock positions, {fq['n_options']} option rows, top-10 weight {fq['top10_weight']:.1%}\n")
    print(f"{'#':>2}  {'ticker':8} {'issuer':34} {'value':>10} {'weight':>7}  change")
    for i, r in enumerate(con.execute("""
        SELECT p.sec_key, p.ticker, p.issuer, p.value_usd, p.weight, c.change_type, c.shares_delta, c.shares_before
        FROM positions p LEFT JOIN quarter_changes c ON c.fund_slug=p.fund_slug AND c.quarter=p.quarter AND c.sec_key=p.sec_key
        WHERE p.fund_slug=? AND p.quarter=? AND p.put_call IS NULL ORDER BY p.value_usd DESC LIMIT 10""", (slug, q)), 1):
        ch = r["change_type"] or "-"
        if ch in ("ADD", "TRIM") and r["shares_before"]:
            ch += f" {r['shares_delta'] / r['shares_before']:+.1%}"
        print(f"{i:>2}  {(r['ticker'] or '—'):8} {r['issuer'][:34]:34} ${r['value_usd'] / 1e9:>8.2f}B {r['weight']:>7.2%}  {ch}")
    print("\nBiggest moves by dollar value:")
    for r in con.execute("""SELECT change_type, sec_key, issuer, value_delta FROM quarter_changes
                            WHERE fund_slug=? AND quarter=? AND change_type!='HOLD' ORDER BY ABS(value_delta) DESC LIMIT 6""", (slug, q)):
        print(f"  {r['change_type']:5} {r['sec_key'][:14]:14} {r['issuer'][:30]:30} {r['value_delta'] / 1e9:+8.2f}B")


if __name__ == "__main__":
    main(*sys.argv[1:])
