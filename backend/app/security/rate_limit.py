"""In-process sliding-window rate limiting exposed as FastAPI dependencies.

The limiter is kept in process memory, which suits the application's single-worker
deployment. The login lockout in ``app.security.auth_guard`` is additionally backed by the
database so brute-force protection holds across multiple workers or restarts.
"""
import threading
import time
from collections import defaultdict, deque

from fastapi import Depends, HTTPException, Request, status

from app.config import settings
from app.rbac import get_current_user
from app.security.logging import EVENT_RATE_LIMITED, log_security_event

_STATUS_MSG = "Too many requests. Please wait and try again."


def client_ip(request: Request) -> str:
    """Best-effort client IP.

    ``X-Forwarded-For`` is honoured only when ``TRUST_PROXY_HEADERS`` is enabled, or when the
    request arrived directly from a loopback address: the application listens on 127.0.0.1,
    so a loopback peer is necessarily the local reverse proxy. Only the final
    (proxy-appended) entry is trusted, because earlier entries are attacker-controlled.
    """
    peer = request.client.host if request.client else "unknown"
    if settings.TRUST_PROXY_HEADERS or peer in ("127.0.0.1", "::1", "localhost"):
        forwarded = request.headers.get("x-forwarded-for", "")
        if forwarded:
            return forwarded.split(",")[-1].strip()[:64]
    return peer[:64]


class SlidingWindowLimiter:
    def __init__(self) -> None:
        self._buckets = defaultdict(deque)
        self._lock = threading.Lock()
        self._last_sweep = time.monotonic()

    def _sweep(self, now: float, oldest_window: float) -> None:
        if now - self._last_sweep < 60:
            return
        self._last_sweep = now
        cutoff = now - oldest_window
        for key in [k for k, dq in self._buckets.items() if not dq or dq[-1] < cutoff]:
            del self._buckets[key]

    def hit(self, key: str, limit: int, window_seconds: float) -> tuple:
        """Record one event for ``key``; return ``(allowed, seconds_until_retry)``."""
        now = time.monotonic()
        with self._lock:
            self._sweep(now, max(window_seconds, 3600))
            dq = self._buckets[key]
            cutoff = now - window_seconds
            while dq and dq[0] <= cutoff:
                dq.popleft()
            if len(dq) >= limit:
                return False, max(1.0, dq[0] + window_seconds - now)
            dq.append(now)
            return True, 0.0


limiter = SlidingWindowLimiter()


def rate_limit(scope: str, limit: int, window_seconds: int, key: str = "ip"):
    """Build a dependency that allows ``limit`` requests per ``window_seconds``.

    ``key`` selects the bucket: ``"ip"``, ``"user"`` (requires an authenticated caller) or
    ``"ip+user"``.
    """
    def dependency(request: Request, current_user=None):
        ip = client_ip(request)
        if key == "ip":
            bucket = f"{scope}:ip:{ip}"
        elif key == "user":
            if current_user is None:
                raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
            bucket = f"{scope}:user:{current_user.id}"
        else:
            if current_user is None:
                raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
            bucket = f"{scope}:user:{current_user.id}:{ip}"

        allowed, retry_after = limiter.hit(bucket, limit, window_seconds)
        if not allowed:
            log_security_event(
                EVENT_RATE_LIMITED,
                "denied",
                user=current_user,
                ip=ip,
                request=request,
                detail=f"scope={scope}",
            )
            raise HTTPException(
                status.HTTP_429_TOO_MANY_REQUESTS,
                detail=_STATUS_MSG,
                headers={"Retry-After": str(int(retry_after) + 1)},
            )

    def dependency_with_user(request: Request, current_user=Depends(get_current_user)):
        dependency(request, current_user)

    if key == "ip":
        return dependency
    return dependency_with_user
