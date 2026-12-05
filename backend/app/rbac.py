"""Authentication and role-based access control dependencies.

Every protected endpoint resolves the caller through ``get_current_user`` or one of the
``require_*`` dependencies below. Authorization is always decided on the server from the
database row (never from token claims, hidden buttons or request bodies).

Roles
-----
admin   Full access, including user management and system configuration.
staff   Inward/outward operations and UID records at their assigned facilities only.
        ``operator`` is an alias of ``staff`` kept for existing accounts.
viewer  Read-only access to every module. No create, modify, delete, receive or dispatch.
"""
from typing import Optional

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import false as sa_false
from sqlalchemy.orm import Session, Query

from app.auth import decode_access_token
from app.database import get_db
from app.models import RevokedToken, User, UserRole
from app.security.ids import is_safe_id
from app.security.logging import EVENT_ACCESS_DENIED, EVENT_UNAUTHORIZED, log_security_event

SESSION_COOKIE = "tracker_session"

# Role names -------------------------------------------------------------------
ADMIN = UserRole.ADMIN.value
STAFF = UserRole.STAFF.value
OPERATOR = UserRole.OPERATOR.value
VIEWER = UserRole.VIEWER.value
ALL_ROLES = (ADMIN, STAFF, OPERATOR, VIEWER)
# Roles allowed to perform operational mutations (inward, outward, dispatch, receive, inspect).
OPERATIONAL_ROLES = (ADMIN, STAFF, OPERATOR)

# Endpoints usable while a mandatory password change is outstanding.
PASSWORD_CHANGE_ALLOWLIST = {"/api/auth/me", "/api/auth/change-password", "/api/auth/logout"}

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)


def _unauthorized(detail: str = "Not authenticated"):
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def extract_token(request: Request) -> Optional[str]:
    """Session token from the Authorization header (API clients) or the HttpOnly cookie (browsers)."""
    header = request.headers.get("authorization", "")
    if header.lower().startswith("bearer "):
        return header[7:].strip() or None
    return request.cookies.get(SESSION_COOKIE) or None


def validate_path_params(request: Request) -> None:
    """Reject identifiers in the URL path that are not plain, bounded identifiers.

    Every path parameter in this API is an identifier, so a single format rule applies: no
    slashes, spaces, quotes, control characters, ``..`` sequences or overlong values.
    """
    for name, value in (request.scope.get("path_params") or {}).items():
        if name == "path":  # /api/files/{path:path} is validated by its own handler
            continue
        if not is_safe_id(value):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"Invalid value for path parameter '{name}'.")


def _is_token_revoked(db: Session, payload: dict) -> bool:
    return db.query(RevokedToken.jti).filter(RevokedToken.jti == payload["jti"]).first() is not None


def log_unauthorized(request: Request):
    """Called by the HTTP middleware for unauthenticated access to protected endpoints.

    The session probe and file requests are excluded, and the log is rate limited per client
    so an unauthenticated scanner cannot flood it.
    """
    path = request.url.path
    if path in ("/api/auth/me",) or path.startswith("/api/files"):
        return
    from app.security.rate_limit import client_ip, limiter

    allowed, _ = limiter.hit(f"unauth-log:{client_ip(request)}", 20, 60)
    if allowed:
        log_security_event(EVENT_UNAUTHORIZED, "denied", request=request)


def resolve_user_from_token(db: Session, token) -> User:
    """Authenticate a raw session token (used by HTTP requests and the WebSocket handshake)."""
    if not token:
        raise _unauthorized()
    payload = decode_access_token(token)
    if payload is None:
        raise _unauthorized("Session is invalid or has expired.")
    if _is_token_revoked(db, payload):
        raise _unauthorized("Session has been revoked.")
    user = db.query(User).filter(User.username == payload["sub"]).first()
    if user is None or not user.active or getattr(user, "account_status", "active") != "active":
        raise _unauthorized()
    try:
        issued_version = int(payload.get("ver"))
    except (TypeError, ValueError):
        raise _unauthorized("Session is invalid or has expired.")
    if issued_version != int(user.token_version or 0):
        # Password changed, role changed, account deactivated or all sessions revoked.
        raise _unauthorized("Session has been invalidated. Please sign in again.")
    return payload, user


def authenticate_request(request: Request, db: Session):
    """Resolve the active user for a request or raise 401. Does not apply the password-change gate."""
    payload, user = resolve_user_from_token(db, extract_token(request))
    request.state.token_payload = payload
    return user


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    """Any authenticated, active account (all roles, read access)."""
    validate_path_params(request)
    user = authenticate_request(request, db)
    if getattr(user, "must_change_password", False) and request.url.path not in PASSWORD_CHANGE_ALLOWLIST:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            detail="PASSWORD_CHANGE_REQUIRED",
        )
    return user


def deny(request: Request, user: User, requirement: str):
    """Record a denied access attempt in the security log, then return HTTP 403."""
    log_security_event(
        EVENT_ACCESS_DENIED,
        "denied",
        user=user,
        request=request,
        detail=f"requires={requirement} role={user.role}",
    )
    return HTTPException(status.HTTP_403_FORBIDDEN, detail="You do not have permission to perform this action.")


def require_admin(request: Request, current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != ADMIN:
        raise deny(request, current_user, "admin")
    return current_user


def require_operational(request: Request, current_user: User = Depends(get_current_user)) -> User:
    """Staff (and operator) or admin: every inward/outward/dispatch/receive mutation."""
    if current_user.role not in OPERATIONAL_ROLES:
        raise deny(request, current_user, "staff-or-admin")
    return current_user


def require_staff_or_admin(request: Request, current_user: User = Depends(get_current_user)) -> User:
    return require_operational(request, current_user)


def require_operator_or_admin(request: Request, current_user: User = Depends(get_current_user)) -> User:
    """Alias of ``require_operational`` kept for existing routes."""
    return require_operational(request, current_user)


def require_admin_or_viewer(request: Request, current_user: User = Depends(get_current_user)) -> User:
    """Kept for backward compatibility: admin portal reads (admin or viewer)."""
    if current_user.role not in (ADMIN, VIEWER):
        raise deny(request, current_user, "admin-or-viewer")
    return current_user


# ── Facility scoping for Staff ────────────────────────────────────────
def staff_location_ids(user: User) -> Optional[list]:
    """Facilities a staff member may see; ``None`` means unrestricted (admin, viewer)."""
    if user.role not in (STAFF, OPERATOR):
        return None
    return [loc for loc in (user.assigned_locations or []) if loc]


def scope_to_user_locations(query: Query, user: User, *location_columns) -> Query:
    """Restrict a query to records at the caller's assigned facilities.

    Staff see only their assigned facilities (a staff member with no assignment sees nothing).
    Admin and viewer are not restricted by this function.
    """
    locations = staff_location_ids(user)
    if locations is None:
        return query
    if not locations:
        return query.filter(sa_false())
    from sqlalchemy import or_

    return query.filter(or_(*[column.in_(locations) for column in location_columns]))


def can_read_record(user: User, *location_ids) -> bool:
    """Read check for a single record: admin/viewer always; staff only at assigned facilities."""
    locations = staff_location_ids(user)
    if locations is None:
        return True
    return any(loc in locations for loc in location_ids if loc)


def check_location_permission(user: User, location_id: str) -> bool:
    """Mutation check: admin may operate everywhere, staff only at their assigned facilities."""
    if user.role == ADMIN:
        return True
    if not user.assigned_locations:
        return False
    return location_id in user.assigned_locations


__all__ = [
    "ADMIN", "STAFF", "OPERATOR", "VIEWER", "ALL_ROLES", "OPERATIONAL_ROLES",
    "get_current_user", "require_admin", "require_operational", "require_staff_or_admin",
    "require_operator_or_admin", "require_admin_or_viewer", "check_location_permission",
    "scope_to_user_locations", "can_read_record", "staff_location_ids", "deny",
    "authenticate_request", "resolve_user_from_token", "extract_token", "validate_path_params",
    "log_unauthorized",
]
