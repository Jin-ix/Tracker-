"""Password hashing and session token primitives.

The application keeps its existing mechanisms: bcrypt password hashes and HS256 signed
access tokens. What changed is what a token contains and how it is validated:

* every token carries ``jti`` (unique id, used for per-token revocation on logout), ``iat``,
  ``exp`` and ``ver`` (the issuing account's ``token_version``);
* ``ver`` is compared with the database on every request, so changing a password, changing a
  role or deactivating an account invalidates all of that account's sessions immediately;
* tokens are delivered to browsers in an HttpOnly cookie (see ``app.security.auth_guard``).
"""
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

import jwt
from jwt import InvalidTokenError

from app.config import settings
from app.security.passwords import hash_password as _hash, verify_password as _verify  # re-exported below


def hash_password(password: str) -> str:
    """Hash a password with bcrypt (cost from settings). Raises PasswordPolicyError above 72 bytes."""
    return _hash(password)


def verify_password(plain_password: str, hashed_password) -> bool:
    return _verify(plain_password, hashed_password)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def session_expiry() -> datetime:
    return _now() + timedelta(minutes=settings.session_minutes)


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    """Sign an access token. ``sub``, ``id``, ``role`` and ``ver`` come from the database row."""
    expire = _now() + expires_delta if expires_delta else session_expiry()
    to_encode = dict(data)
    to_encode.update(
        {
            "jti": secrets.token_urlsafe(16),
            "iat": _now(),
            "exp": expire,
        }
    )
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


REQUIRED_CLAIMS = ("sub", "id", "jti", "iat", "exp", "ver")


def decode_access_token(token: str) -> Optional[dict]:
    """Return the verified claims, or ``None`` for malformed, expired or mis-signed tokens."""
    if not isinstance(token, str) or len(token) > 4096 or not token:
        return None
    try:
        payload = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM],
            options={"require": list(REQUIRED_CLAIMS)},
        )
        if not isinstance(payload.get("sub"), str) or not isinstance(payload.get("jti"), str):
            return None
        int(payload.get("ver"))
        return payload
    except (InvalidTokenError, ValueError, TypeError):
        return None


def token_expiry(payload: dict) -> Optional[datetime]:
    try:
        return datetime.utcfromtimestamp(int(payload["exp"])).replace(tzinfo=timezone.utc)
    except (KeyError, ValueError, TypeError, OverflowError, OSError):
        return None
