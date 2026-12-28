import threading
import time
from collections import defaultdict, deque
from typing import Deque, Dict

from fastapi import HTTPException, Request, status

from app.core.config import get_settings


class SlidingWindowLimiter:
    """Thread-safe sliding window rate limiter (Redis-ready interface with in-memory default)."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._buckets: Dict[str, Deque[float]] = defaultdict(deque)

    def check(self, key: str, limit: int, window_seconds: int = 60) -> tuple[bool, int, int]:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            q = self._buckets[key]
            while q and q[0] <= cutoff:
                q.popleft()
            if len(q) >= limit:
                retry_after = max(1, int(window_seconds - (now - q[0])))
                return False, 0, retry_after
            q.append(now)
            remaining = max(0, limit - len(q))
            return True, remaining, 0

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


rate_limiter = SlidingWindowLimiter()


def enforce_rate_limit(request: Request, scope: str = "api", limit: int | None = None) -> None:
    settings = get_settings()
    if limit is None:
        limit = (
            settings.AUTH_RATE_LIMIT_PER_MINUTE
            if scope == "auth"
            else settings.RATE_LIMIT_REQUESTS_PER_MINUTE
        )
    client_ip = request.client.host if request.client else "unknown"
    key = f"{scope}:{client_ip}"
    allowed, remaining, retry_after = rate_limiter.check(key, limit=limit, window_seconds=60)
    request.state.rate_limit_limit = limit
    request.state.rate_limit_remaining = remaining
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Rate limit exceeded. Retry in {retry_after} seconds.",
            headers={"Retry-After": str(retry_after)},
        )
