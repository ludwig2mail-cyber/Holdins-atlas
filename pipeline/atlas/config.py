from __future__ import annotations

import os
from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel, Field

ROOT = Path(__file__).resolve().parents[2]

# Values from the repo's .env (KEY=value lines); a variable already set in the environment wins.
if (ROOT / ".env").exists():
    for line in (ROOT / ".env").read_text().splitlines():
        k, sep, v = line.partition("=")
        if sep and not k.strip().startswith("#") and v.strip():
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))
DATA_DIR = Path(os.environ.get("ATLAS_DATA_DIR", ROOT / "data"))
CACHE_DIR = DATA_DIR / "cache"
DB_PATH = Path(os.environ.get("ATLAS_DB", DATA_DIR / "atlas.db"))
WEB_DATA = Path(os.environ.get("ATLAS_WEB_DATA", ROOT / "web" / "public" / "data"))
FUNDS_YAML = ROOT / "funds.yaml"

# First quarter-end loaded. 2018Q1 gives 8+ years of history.
START_PERIOD = os.environ.get("ATLAS_START_PERIOD", "2018-03-31")

Style = Literal["value", "activist", "macro", "quant", "growth", "multi-strategy"]


class Fund(BaseModel):
    slug: str
    name: str
    cik: int
    predecessor_ciks: list[int] = Field(default_factory=list)
    manager: str
    style: Style
    description: str

    @property
    def all_ciks(self) -> list[int]:
        return [self.cik, *self.predecessor_ciks]


def load_funds() -> list[Fund]:
    raw = yaml.safe_load(FUNDS_YAML.read_text())["funds"]
    funds = [Fund(**f) for f in raw]
    slugs = [f.slug for f in funds]
    assert len(slugs) == len(set(slugs)), "duplicate slug in funds.yaml"
    return funds
