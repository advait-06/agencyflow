import threading
import time


class LoginThrottle:
    """Blocks a client after too many failed logins within a time window.

    State is held in memory, which is fine for a single API process.
    """

    def __init__(self, max_failures: int = 5, window_seconds: int = 900) -> None:
        self.max_failures = max_failures
        self.window_seconds = window_seconds
        self._failures: dict[str, list[float]] = {}
        self._lock = threading.Lock()

    def _recent(self, key: str, now: float) -> list[float]:
        recent = [t for t in self._failures.get(key, []) if now - t < self.window_seconds]
        if recent:
            self._failures[key] = recent
        else:
            self._failures.pop(key, None)
        return recent

    def is_blocked(self, key: str, now: float | None = None) -> bool:
        current = time.time() if now is None else now
        with self._lock:
            return len(self._recent(key, current)) >= self.max_failures

    def record_failure(self, key: str, now: float | None = None) -> None:
        current = time.time() if now is None else now
        with self._lock:
            recent = self._recent(key, current)
            recent.append(current)
            self._failures[key] = recent

    def reset(self, key: str) -> None:
        with self._lock:
            self._failures.pop(key, None)

    def clear(self) -> None:
        with self._lock:
            self._failures.clear()


login_throttle = LoginThrottle()


class RequestLimiter:
    """Allows at most `limit` requests per client in a rolling window."""

    def __init__(self, limit: int, window_seconds: int) -> None:
        self.limit = limit
        self.window_seconds = window_seconds
        self._hits: dict[str, list[float]] = {}
        self._lock = threading.Lock()

    def allow(self, key: str, now: float | None = None) -> bool:
        current = time.time() if now is None else now
        with self._lock:
            hits = [t for t in self._hits.get(key, []) if current - t < self.window_seconds]
            if len(hits) >= self.limit:
                self._hits[key] = hits
                return False
            hits.append(current)
            self._hits[key] = hits
            return True

    def clear(self) -> None:
        with self._lock:
            self._hits.clear()


order_submit_limiter = RequestLimiter(limit=60, window_seconds=600)
