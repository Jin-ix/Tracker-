"""Session transport (cookies + CSRF), login lockout and request-trust helpers."""
import datetime
import hashlib
import hmac
import secrets
from urllib.parse import urlparse

from fastapi import HTTPException, Request, Response, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.config import settings
from app.models import SecurityLog
from app.security.logging import (
    EVENT_LOGIN_FAILED,
    EVENT_LOGIN_LOCKED,
    EVENT_LOCKOUT_CLEARED,
    log_security_event,
)

SESSION_COOKIE = "tracker_session"
CSRF_COOKIE = "tracker_csrf"
CSRF_HEADER = "x-csrf-token"
UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
MAX_LOCKOUT_MINUTES = 60
PRIOR_LOCK_LOOKBACK_HOURS = 24


# ── Cookies ──────────────────────────────────────────────────────────
def request_is_https(request: Request) -> bool:
    if settings.TRUST_PROXY_HEADERS:
        proto = request.headers.get("x-forwarded-proto", "")
        if proto:
            return proto.split(",")[0].strip().lower() == "https"
    return request.url.scheme == "https"


def cookie_should_be_secure(request: Request) -> bool:
    """The Secure flag follows the transport actually in use.

    Automatic mode (default) sets it whenever the request arrived over HTTPS, so HTTPS
    deployments get Secure cookies while an explicit plain-HTTP deployment keeps working.
    Set COOKIE_SECURE=true to refuse issuing sessions over plain HTTP.
    """
    if settings.COOKIE_SECURE is True:
        return True
    if settings.COOKIE_SECURE is False:
        return False
    return request_is_https(request)


def new_csrf_token() -> str:
    return secrets.token_urlsafe(32)


def set_session_cookies(response: Response, request: Request, token: str, csrf_token: str, max_age: int) -> bool:
    secure = cookie_should_be_secure(request)
    response.set_cookie(SESSION_COOKIE, token, max_age=max_age, httponly=True, secure=secure, samesite="lax", path="/")
    response.set_cookie(CSRF_COOKIE, csrf_token, max_age=max_age, httponly=False, secure=secure, samesite="lax", path="/")
    return secure


def clear_session_cookies(response: Response, request: Request) -> None:
    secure = cookie_should_be_secure(request)
    response.delete_cookie(SESSION_COOKIE, path="/", secure=secure, httponly=True, samesite="lax")
    response.delete_cookie(CSRF_COOKIE, path="/", secure=secure, httponly=False, samesite="lax")


def session_cookie_present(request: Request) -> bool:
    return SESSION_COOKIE in request.cookies


def csrf_token_valid(request: Request) -> bool:
    """Double-submit check: the request header must match the browser-readable cookie."""
    header = request.headers.get(CSRF_HEADER, "")
    cookie = request.cookies.get(CSRF_COOKIE, "")
    return bool(header) and bool(cookie) and hmac.compare_digest(header, cookie)


# ── Origin checks ────────────────────────────────────────────────────
def request_host(request: Request) -> str:
    if settings.TRUST_PROXY_HEADERS:
        forwarded = request.headers.get("x-forwarded-host", "")
        if forwarded:
            return forwarded.split(",")[-1].strip().lower()
    return (request.headers.get("host") or "").strip().lower()


def origin_host_is_trusted(origin: str, host: str) -> bool:
    """A browser Origin is trusted when it is same-host with the request or explicitly allowlisted."""
    try:
        origin_host = urlparse(origin).netloc.strip().lower()
    except ValueError:
        return False
    if not origin_host:
        return False
    if origin_host == (host or "").strip().lower():
        return True
    return origin.rstrip("/") in {o.rstrip("/") for o in settings.cors_origins}


def origin_is_trusted(request: Request) -> bool:
    """Requests without an Origin header (non-browser clients) are not CSRF candidates."""
    origin = request.headers.get("origin")
    if not origin:
        return True
    return origin_host_is_trusted(origin, request_host(request))


# ── One-time password reset tokens ────────────────────────────────────
def new_reset_token() -> str:
    return "RST-" + secrets.token_urlsafe(32)


def hash_reset_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


# ── Login lockout (database-backed, so it holds across workers and restarts) ──
def _utcnow() -> datetime.datetime:
    return datetime.datetime.utcnow()


def _clear_marker(db: Session, username: str):
    """Time of the most recent admin unlock; only failures after it are counted."""
    return (
        db.query(func.max(SecurityLog.timestamp))
        .filter(SecurityLog.event_type == EVENT_LOCKOUT_CLEARED, SecurityLog.username == username)
        .scalar()
    )


def recent_login_failures(db: Session, username: str):
    since = _utcnow() - datetime.timedelta(minutes=settings.LOGIN_FAILURE_WINDOW_MINUTES)
    cleared_at = _clear_marker(db, username)
    query = (
        db.query(SecurityLog.timestamp)
        .filter(
            SecurityLog.event_type == EVENT_LOGIN_FAILED,
            SecurityLog.username == username,
            SecurityLog.timestamp >= since,
        )
    )
    if cleared_at:
        query = query.filter(SecurityLog.timestamp > cleared_at)
    return [row[0] for row in query.order_by(SecurityLog.timestamp.asc()).all()]


def lockout_state(db: Session, username: str):
    """Return ``(locked, seconds_remaining)`` for a username.

    Reaching ``LOGIN_MAX_FAILURES`` failures inside the window locks the account for
    ``LOGIN_LOCKOUT_MINUTES``. Each later lockout within 24 hours doubles, up to one hour.
    """
    failures = recent_login_failures(db, username)
    if len(failures) < settings.LOGIN_MAX_FAILURES:
        return False, 0
    lock_started = failures[-settings.LOGIN_MAX_FAILURES]
    since = _utcnow() - datetime.timedelta(hours=PRIOR_LOCK_LOOKBACK_HOURS)
    prior_locks = (
        db.query(func.count(SecurityLog.id))
        .filter(
            SecurityLog.event_type == EVENT_LOGIN_LOCKED,
            SecurityLog.username == username,
            SecurityLog.timestamp >= since,
        )
        .scalar()
        or 0
    )
    lock_minutes = min(settings.LOGIN_LOCKOUT_MINUTES * (2 ** min(prior_locks, 6)), MAX_LOCKOUT_MINUTES)
    locked_until = lock_started + datetime.timedelta(minutes=lock_minutes)
    remaining = (locked_until - _utcnow()).total_seconds()
    return (remaining > 0), max(0, int(remaining))


def ip_login_failures(db: Session, ip: str) -> int:
    since = _utcnow() - datetime.timedelta(minutes=10)
    return (
        db.query(func.count(SecurityLog.id))
        .filter(SecurityLog.event_type == EVENT_LOGIN_FAILED, SecurityLog.ip_address == ip, SecurityLog.timestamp >= since)
        .scalar()
        or 0
    )


def record_login_failure(db: Session, request: Request, username: str, ip: str, user_id=None, detail=None) -> None:
    log_security_event(
        EVENT_LOGIN_FAILED,
        "failure",
        user_id=user_id,
        username=username,
        ip=ip,
        request=request,
        detail=detail,
    )


def reject_locked(db: Session, request: Request, username: str, ip: str, user_id=None):
    locked, remaining = lockout_state(db, username)
    if not locked:
        return None
    log_security_event(EVENT_LOGIN_LOCKED, "denied", user_id=user_id, username=username, ip=ip, request=request,
                        detail=f"locked for {remaining}s more")
    raise HTTPException(
        status.HTTP_429_TOO_MANY_REQUESTS,
        detail="Too many failed sign-in attempts. Try again later or reset your password.",
        headers={"Retry-After": str(remaining)},
    )
