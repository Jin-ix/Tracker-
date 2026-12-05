"""Pure-ASGI HTTP middleware enforcing request-level security controls.

For every request:
1. Mutating requests (POST/PUT/PATCH/DELETE) must originate from a trusted origin, and
   cookie-authenticated ones must carry the CSRF double-submit header. Bearer-token clients
   are exempt from the CSRF check because browsers never attach that header automatically.
2. The request body is capped while it streams in, before any handler reads it.
3. Responses carry the security headers and are not cacheable.
4. Unauthenticated access to protected endpoints is recorded in the security log.
"""
import asyncio
import logging

from starlette.concurrency import run_in_threadpool
from starlette.datastructures import MutableHeaders
from starlette.requests import Request
from starlette.responses import JSONResponse

from app.config import settings
from app.rbac import log_unauthorized
from app.security.auth_guard import (
    UNSAFE_METHODS,
    csrf_token_valid,
    origin_is_trusted,
    request_is_https,
)

logger = logging.getLogger("tracker.security.middleware")

SESSION_COOKIE = "tracker_session"
# Unauthenticated endpoints: protected by the origin check, rate limiting and their own
# validation, but not by the session-bound CSRF token.
CSRF_EXEMPT_PATHS = frozenset({
    "/api/auth/login",
    "/api/auth/register",
    "/api/auth/forgot-password",
    "/api/auth/reset-password",
})


class PayloadTooLarge(Exception):
    """Raised while reading a request body that exceeds the configured limit."""


def _has_csrf(request: Request) -> bool:
    """Double-submit check: header must match the browser-readable cookie."""
    return csrf_token_valid(request)


def _body_limit(content_type: str, method: str) -> int:
    if method in ("GET", "HEAD", "OPTIONS"):
        return settings.MAX_JSON_BODY_BYTES
    if content_type.startswith("multipart/"):
        # upload cap plus allowance for multipart boundaries and form fields
        return settings.MAX_UPLOAD_BYTES + 1024 * 1024
    return settings.MAX_JSON_BODY_BYTES


def security_headers(request: Request, content_type: str = "") -> list:
    """Headers added to every response. The strict document CSP is set where HTML is served
    (nginx in production, the dev server locally); the API only needs to protect itself."""
    headers = [
        ("X-Content-Type-Options", "nosniff"),
        ("Referrer-Policy", "strict-origin-when-cross-origin"),
        ("X-Frame-Options", "DENY"),
        ("Permissions-Policy", "camera=(self), geolocation=(self), microphone=(), payment=(), usb=()"),
        ("Cross-Origin-Resource-Policy", "same-origin"),
    ]
    if settings.is_production and request_is_https(request):
        headers.append(("Strict-Transport-Security", "max-age=31536000; includeSubDomains"))
    if request.url.path.startswith("/api"):
        headers.append(("Cache-Control", "no-store"))
        media = content_type.split(";")[0].strip().lower()
        if media and not media.startswith("image/") and media != "application/pdf":
            headers.append(("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"))
    return headers


class SecurityMiddleware:
    def __init__(self, app):
        self.app = app

    async def _reject(self, scope, receive, send, status_code: int, detail: str, request: Request) -> None:
        response = JSONResponse({"detail": detail}, status_code=status_code)
        for key, value in security_headers(request):
            response.headers[key] = value
        await response(scope, receive, send)

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        request = Request(scope, receive)
        method = scope["method"].upper()
        path = scope.get("path", "")

        # 1. CSRF and origin protection for mutating requests.
        if method in UNSAFE_METHODS and path.startswith("/api"):
            if not origin_is_trusted(request):
                await self._reject(scope, receive, send, 403, "Request rejected: untrusted origin.", request)
                return
            # Unauthenticated endpoints never rely on a session cookie, so the CSRF token does
            # not apply to them (a stale cookie from an earlier session must not block a new login).
            csrf_exempt = path in CSRF_EXEMPT_PATHS
            cookie_authenticated = SESSION_COOKIE in request.cookies
            bearer = request.headers.get("authorization", "").lower().startswith("bearer ")
            if cookie_authenticated and not bearer and not csrf_exempt and not _has_csrf(request):
                await self._reject(scope, receive, send, 403, "Request rejected: CSRF token missing or invalid. Refresh the page and try again.", request)
                return

        # 2. Body size limit enforced while the body streams in.
        limit = _body_limit(request.headers.get("content-type", "").lower(), method)
        content_length = request.headers.get("content-length")
        if content_length and content_length.isdigit() and int(content_length) > limit:
            await self._reject(scope, receive, send, 413, "Request body is too large.", request)
            return

        received = 0

        async def limited_receive():
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > limit:
                    raise PayloadTooLarge()
            return message

        state = {"started": False, "status": None}

        async def send_wrapper(message):
            if message["type"] == "http.response.start":
                state["started"] = True
                state["status"] = message["status"]
                content_type = ""
                for key, value in message.get("headers", []):
                    if key == b"content-type":
                        content_type = value.decode("latin-1")
                headers = MutableHeaders(scope=message)
                for key, value in security_headers(request, content_type):
                    # An endpoint may set a stricter, content-specific CSP (e.g. files); keep it.
                    if key.lower() == "content-security-policy" and "content-security-policy" in headers:
                        continue
                    headers[key] = value
            await send(message)

        timeout_seconds = max(5, int(settings.REQUEST_TIMEOUT_SECONDS))
        try:
            await asyncio.wait_for(self.app(scope, limited_receive, send_wrapper), timeout=timeout_seconds)
        except PayloadTooLarge:
            if not state["started"]:
                await self._reject(scope, receive, send, 413, "Request body is too large.", request)
        except asyncio.TimeoutError:
            logger.warning("Request timed out: %s %s", method, path)
            if not state["started"]:
                await self._reject(scope, receive, send, 503, "The request took too long to complete. Please try again.", request)
        except Exception:
            raise
        finally:
            if state["status"] == 401 and path.startswith("/api"):
                try:
                    await run_in_threadpool(log_unauthorized, request)
                except Exception:  # pragma: no cover - logging must never break a response
                    logger.exception("Failed to record unauthenticated access")


def build_document_csp(development: bool) -> str:
    """Content-Security-Policy for the HTML application.

    Production forbids inline scripts: the application ships no inline script (the theme
    bootstrap lives in /theme-init.js). Development has to allow Vite's HMR client, which
    injects inline scripts and styles.
    """
    if development:
        return "; ".join(
            [
                "default-src 'self'",
                "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
                "style-src 'self' 'unsafe-inline'",
                "img-src 'self' data: blob:",
                "font-src 'self' data:",
                "connect-src 'self' ws: wss: http: https:",
                "worker-src 'self' blob:",
                "frame-ancestors 'none'",
                "base-uri 'self'",
                "form-action 'self'",
                "object-src 'none'",
            ]
        )
    return "; ".join(
        [
            "default-src 'self'",
            "script-src 'self'",
            "style-src 'self' 'unsafe-inline'",
            "img-src 'self' data: blob:",
            "font-src 'self' data:",
            "connect-src 'self'",
            "worker-src 'self' blob:",
            "frame-ancestors 'none'",
            "base-uri 'self'",
            "form-action 'self'",
            "object-src 'none'",
        ]
    )
