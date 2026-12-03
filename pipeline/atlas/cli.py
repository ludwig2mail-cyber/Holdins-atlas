"""python -m atlas <step> [<step> ...]   steps: ingest map sectors prices build score export all"""
from __future__ import annotations

import logging
import sys
import time

from .config import load_funds
from .db import connect

STEPS = ["ingest", "map", "sectors", "prices", "build", "score", "export"]


def run(step: str, con, funds) -> None:
    if step == "ingest":
        from .ingest import ingest
        ingest(con, funds)
    elif step == "map":
        from .figi import map_cusips
        map_cusips(con)
    elif step == "sectors":
        from .sectors import assign_sectors
        assign_sectors(con)
    elif step == "prices":
        from .prices import load_prices
        load_prices(con)
    elif step == "build":
        from .build import build
        build(con, funds)
    elif step == "score":
        from .scorecard import score_all
        score_all(con, funds)
    elif step == "export":
        from .export import export
        export(con, funds)
    else:
        raise SystemExit(f"unknown step {step}; choose from {STEPS + ['all']}")


def main(argv: list[str] | None = None) -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(message)s", datefmt="%H:%M:%S")
    steps = (argv if argv is not None else sys.argv[1:]) or ["all"]
    if steps == ["all"]:
        steps = STEPS
    funds = load_funds()
    con = connect()
    for s in steps:
        t = time.time()
        logging.info("== %s", s)
        run(s, con, funds)
        con.commit()
        logging.info("== %s done in %.0fs", s, time.time() - t)


if __name__ == "__main__":
    main()
