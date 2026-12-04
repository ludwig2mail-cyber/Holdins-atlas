"""Polite, cached HTTP for SEC and other free data sources.

* Every response is cached on disk (gzip) so a file is never downloaded twice.
* Immutable documents (filing archives) never expire; listings use a TTL.
* SEC requests are throttled under 10 req/s and carry a User-Agent read from
  the SEC_USER_AGENT env variable ("Name email@example.com").
* If a refresh fails and a cached copy exists, the stale copy is returned so a
  flaky upstream never breaks the build ("keep the last good data").
"""
from __future__ import annotations

import gzip
import hashlib
import os
import threading
import time
from pathlib import Path

import httpx

from .config import CACHE_DIR


class RateLimiter:
    def __init__(self, per_second: float):
        self.interval = 1.0 / per_second
        self.lock = threading.Lock()
        self.next_at = 0.0

    def wait(self) -> None:
        with self.lock:
            now = time.monotonic()
            if now < self.next_at:
                time.sleep(self.next_at - now)
            self.next_at = max(now, self.next_at) + self.interval


class FetchError(RuntimeError):
    pass


class CachedClient:
    def __init__(self, name: str, per_second: float, headers: dict[str, str] | None = None):
        self.dir = CACHE_DIR / name
        self.dir.mkdir(parents=True, exist_ok=True)
        self.limiter = RateLimiter(per_second)
        self.client = httpx.Client(headers=headers or {}, timeout=60, follow_redirects=True)
        self.stale_hits = 0

    def _path(self, key: str) -> Path:
        h = hashlib.sha1(key.encode()).hexdigest()
        return self.dir / h[:2] / f"{h}.gz"

    def cached(self, key: str) -> bytes | None:
        p = self._path(key)
        return gzip.decompress(p.read_bytes()) if p.exists() else None

    def _store(self, key: str, body: bytes) -> None:
        p = self._path(key)
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_suffix(".tmp")
        tmp.write_bytes(gzip.compress(body, 6))
        tmp.replace(p)

    def request(self, method: str, url: str, *, ttl: float | None = None, cache_key: str | None = None,
                retries: int = 4, **kw) -> bytes:
        """Return the response body. ttl=None means cache forever."""
        key = cache_key or f"{method} {url}"
        p = self._path(key)
        fresh = lambda f: f.exists() and (ttl is None or time.time() - f.stat().st_mtime < ttl)
        if fresh(p):
            return gzip.decompress(p.read_bytes())
        # a 404 is remembered for the same TTL, so a missing ticker is not asked for again on every run
        gone = p.with_suffix(".404")
        if fresh(gone):
            raise FetchError(f"404 {url} (cached)")
        last: Exception | None = None
        for attempt in range(retries):
            self.limiter.wait()
            try:
                r = self.client.request(method, url, **kw)
                if r.status_code == 404:
                    gone.parent.mkdir(parents=True, exist_ok=True)
                    gone.touch()
                    raise FetchError(f"404 {url}")
                if r.status_code in (403, 429) or r.status_code >= 500:
                    raise httpx.HTTPStatusError(f"{r.status_code}", request=r.request, response=r)
                r.raise_for_status()
                self._store(key, r.content)
                return r.content
            except FetchError:
                raise
            except (httpx.HTTPError, OSError) as e:
                last = e
                time.sleep(min(30, 2 ** attempt + (5 if "429" in str(e) else 0)))
        if p.exists():  # keep the last good copy rather than failing the build
            self.stale_hits += 1
            return gzip.decompress(p.read_bytes())
        raise FetchError(f"failed {url}: {last}")

    def get(self, url: str, **kw) -> bytes:
        return self.request("GET", url, **kw)


_sec: CachedClient | None = None


def sec() -> CachedClient:
    global _sec
    if _sec is None:
        ua = os.environ.get("SEC_USER_AGENT", "").strip().strip("\"'")
        if "@" not in ua:
            raise SystemExit(
                "Set SEC_USER_AGENT to your name and email, e.g. "
                "export SEC_USER_AGENT='Jane Doe jane@example.com' (required by SEC fair-access rules)."
            )
        _sec = CachedClient("sec", per_second=8, headers={"User-Agent": ua, "Accept-Encoding": "gzip, deflate"})
    return _sec
