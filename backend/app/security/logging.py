"""Append-only security event log.

Every entry carries a timestamp, the acting user where known, an event type, the resource
where relevant and an outcome. Passwords, tokens and secrets must never be passed to this
module; ``log_security_event`` additionally refuses a small denylist of sensitive field names
inside free-form ``detail`` payloads as a safety net.
"""
import datetime
import logging
import re

from app.database import SessionLocal
from app.models import SecurityLog

logger = logging.getLogger("tracker.security")

# Event types ------------------------------------------------------------------
EVENT_LOGIN_SUCCESS = "login_success"
EVENT_LOGIN_FAILED = "login_failed"
EVENT_LOGIN_LOCKED = "login_locked"
EVENT_LOCKOUT_CLEARED = "lockout_cleared"
EVENT_LOGOUT = "logout"
EVENT_PASSWORD_CHANGED = "password_changed"
EVENT_PASSWORD_RESET_REQUESTED = "password_reset_requested"
EVENT_PASSWORD_RESET_ISSUED = "password_reset_issued"
EVENT_PASSWORD_RESET_COMPLETED = "password_reset_completed"
EVENT_ACCOUNT_DEACTIVATED = "account_deactivated"
EVENT_ACCOUNT_REACTIVATED = "account_reactivated"
EVENT_ACCOUNT_SUSPENDED = "account_suspended"
EVENT_REGISTRATION_SUBMITTED = "registration_submitted"
EVENT_USER_CREATED = "user_created"
EVENT_ROLE_CHANGED = "role_changed"
EVENT_PERMISSION_CHANGED = "permission_changed"
EVENT_ACCESS_DENIED = "access_denied"
EVENT_UNAUTHORIZED = "unauthorized"
EVENT_RATE_LIMITED = "rate_limited"
EVENT_QR_LOOKUP_FAILED = "qr_lookup_failed"
EVENT_QR_INVALID = "qr_invalid"
EVENT_UPLOAD_REJECTED = "upload_rejected"
EVENT_SCAN_RECORDED = "scan_recorded"
EVENT_INWARD_CREATED = "inward_created"
EVENT_OUTWARD_CREATED = "outward_created"
EVENT_DISPATCH = "dispatch"
EVENT_RETURN = "return"
EVENT_SETTING_CHANGED = "settings_changed"
EVENT_SESSION_REVOKED = "session_revoked"

EVENT_TYPES = frozenset(
    v
    for k, v in list(globals().items())
    if k.startswith("EVENT_") and isinstance(v, str)
)

SUCCESS = "success"
FAILURE = "failure"
DENIED = "denied"

_DETAIL_MAX = 500
_SENSITIVE_KEY = re.compile(r"pass|token|secret|authorization|cookie|hash|api[_-]?key", re.I)


def _clean_detail(detail) -> str | None:
    """Redact values whose keys look sensitive, then truncate. Never raises."""
    if detail is None:
        return None
    try:
        if isinstance(detail, dict):
            safe = {}
            for k, v in detail.items():
                if _SENSITIVE_KEY.search(str(k)):
                    safe[k] = "<redacted>"
                else:
                    safe[k] = v
            text = ", ".join(f"{k}={v}" for k, v in safe.items())
        else:
            text = str(detail)
    except Exception:
        text = "<unprintable>"
    text = text.replace("\n", " ").replace("\r", " ")
    return text[:_DETAIL_MAX]


def log_security_event(
    event_type: str,
    outcome: str,
    *,
    user=None,
    user_id: str | None = None,
    username: str | None = None,
    ip: str | None = None,
    request=None,
    resource_type: str | None = None,
    resource_id: str | None = None,
    detail=None,
) -> None:
    """Persist one security event using an independent database session.

    A separate session is used deliberately so the entry survives even when the caller's
    transaction is rolled back (for example when a login attempt fails and raises).
    This function never raises: logging problems are reported to the application log only.
    """
    try:
        if request is not None:
            if ip is None:
                ip = request.client.host if request.client else None
            if resource_type is None:
                resource_type = request.method
            if resource_id is None:
                resource_id = request.url.path[:200]
        if user is not None:
            user_id = user.id
            if username is None:
                username = user.username
        row = SecurityLog(
            event_type=str(event_type)[:50],
            outcome=str(outcome)[:20],
            user_id=(str(user_id)[:50] if user_id else None),
            username=(str(username)[:100] if username else None),
            ip_address=(str(ip)[:64] if ip else None),
            resource_type=(str(resource_type)[:50] if resource_type else None),
            resource_id=(str(resource_id)[:200] if resource_id else None),
            detail=_clean_detail(detail),
            timestamp=datetime.datetime.utcnow(),
        )
        db = SessionLocal()
        try:
            db.add(row)
            db.commit()
        finally:
            db.close()
    except Exception as exc:  # pragma: no cover - defensive: logging must never break a request
        logger.error("Failed to write security event %s (%s)", event_type, type(exc).__name__)
