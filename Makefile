# Holdings Atlas
#   make dev      start the site on http://localhost:3000 (or the next free port), installing what's missing first
#   make update   refresh everything (download → parse → map → sectors → prices → compute → export JSON → build site)
#
# Settings come from .env (copy .env.example): SEC_USER_AGENT="Your Name you@example.com" is required by the SEC.
-include .env
export

SHELL := /bin/bash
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
	@test -d web/node_modules || (cd web && npm ci)
	@test -f web/public/data/meta.json || $(MAKE) data
	@port=3000; while (echo > /dev/tcp/127.0.0.1/$$port) 2>/dev/null; do port=$$((port+1)); done; \
	  echo "Holdings Atlas: http://localhost:$$port"; cd web && npx next dev -p $$port

clean-cache:
	rm -rf data/cache
