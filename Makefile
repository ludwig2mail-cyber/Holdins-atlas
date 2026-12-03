# Holdings Atlas — one command refreshes everything:
#   make update   (download → parse → map → sectors → prices → compute → export JSON → build site)
#
# Requires SEC_USER_AGENT="Your Name you@example.com" (SEC fair-access rule).
# Optional: OPENFIGI_API_KEY for faster CUSIP → ticker mapping.

PY ?= python3
PIPE = cd pipeline && $(PY) -m atlas

.PHONY: update data ingest map sectors prices build score export test site dev install sample clean-cache

update: data test site

data:
	$(PIPE) ingest map sectors prices build score export

ingest map sectors prices build score export:
	$(PIPE) $@

test:
	cd pipeline && $(PY) -m pytest -q

sample:
	cd pipeline && $(PY) -m atlas.sample

install:
	$(PY) -m pip install -r pipeline/requirements.txt
	cd web && npm ci

site:
	cd web && npm run build

dev:
	cd web && npm run dev

clean-cache:
	rm -rf data/cache
