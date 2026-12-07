"""Application settings.

There are deliberately no default signing secrets. All custom checks run after the settings
object is built and raise plain ``RuntimeError`` messages that never include configuration
values, so a startup failure can never print a secret.
"""
import logging
import os
import secrets
from typing import List, Optional

from pydantic_settings import BaseSettings

logger = logging.getLogger("tracker.config")

# Values that were once shipped as defaults in this repository. They are public knowledge and
# must never sign a production session or QR code again.
WELL_KNOWN_INSECURE_SECRETS = frozenset(
    {
        "mechanical_tracking_secret_key_change_in_production_jwt_2026",
        "super_secret_hmac_key_for_qr_signing_8_chars_2026",
        "production_secret_key_jwt_tracker_2026",
    }
)

VALID_ENVIRONMENTS = ("development", "production", "test")
DEV_ORIGINS = (
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:8001",
    "http://127.0.0.1:8001",
)
MIN_SECRET_LENGTH = 32


class Settings(BaseSettings):
    APP_NAME: str = "Mechanical Parts Tracking System"
    # development | production | test. Production enables HSTS, the hardened CSP, hides the
    # API documentation routes and enforces strong secrets.
    ENVIRONMENT: str = "development"

    # Signing secrets. No defaults on purpose: see enforce_configuration().
    SECRET_KEY: str = ""
    QR_HMAC_SECRET: str = ""
    # Optional comma-separated list of retired QR secrets, used ONLY to verify the signatures
    # on labels printed before a rotation. New labels always use QR_HMAC_SECRET.
    QR_HMAC_SECRET_PREVIOUS: str = ""
    ALGORITHM: str = "HS256"

    # Sessions
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 480
    MAX_SESSION_MINUTES: int = 720  # absolute upper bound even if the value above is larger
    PASSWORD_HASH_ROUNDS: int = 12

    # Database and storage
    DATABASE_URL: str = "sqlite:///./tracker.db"
    STORAGE_TYPE: str = "local"
    STORAGE_DIR: str = "./storage_data"

    # Browser / proxy
    CORS_ALLOWED_ORIGINS: str = ""  # comma-separated explicit allowlist for cross-origin deployments
    TRUST_PROXY_HEADERS: bool = False  # enable only behind a trusted reverse proxy
    # None = automatic (set the Secure flag whenever the request arrived over HTTPS),
    # True = always require HTTPS, False = never (plain-HTTP deployments only).
    COOKIE_SECURE: Optional[bool] = None

    # Request limits
    MAX_UPLOAD_BYTES: int = 15 * 1024 * 1024
    MAX_JSON_BODY_BYTES: int = 1024 * 1024
    REQUEST_TIMEOUT_SECONDS: int = 60

    # Brute-force and password-reset protection
    LOGIN_RATE_LIMIT_PER_MINUTE: int = 30  # login attempts per client IP
    REGISTER_RATE_LIMIT_PER_15MIN: int = 10  # self-registrations per client IP per 15 min window
    LOGIN_MAX_FAILURES: int = 5
    LOGIN_FAILURE_WINDOW_MINUTES: int = 15
    LOGIN_LOCKOUT_MINUTES: int = 15
    LOGIN_IP_MAX_FAILURES: int = 30
    PASSWORD_RESET_TOKEN_MINUTES: int = 30

    # SMTP & Notifications
    SMTP_HOST: str = "localhost"
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    NOTIFICATION_FROM: str = "no-reply@tracker.internal"
    TELEGRAM_BOT_TOKEN: Optional[str] = None
    TELEGRAM_CHAT_ID: Optional[str] = None
    WHATSAPP_API_URL: Optional[str] = None

    class Config:
        env_file = (
            os.path.join(os.path.dirname(__file__), "..", ".env"),
            os.path.join(os.path.dirname(__file__), "..", "..", ".env"),
            ".env",
        )
        extra = "ignore"

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT == "production"

    @property
    def session_minutes(self) -> int:
        try:
            return max(1, min(int(self.ACCESS_TOKEN_EXPIRE_MINUTES), int(self.MAX_SESSION_MINUTES)))
        except (TypeError, ValueError):
            return 480

    @property
    def previous_qr_secrets(self) -> List[str]:
        return [s.strip() for s in (self.QR_HMAC_SECRET_PREVIOUS or "").split(",") if s.strip()]

    @property
    def cors_origins(self) -> List[str]:
        origins = [o.strip().rstrip("/") for o in self.CORS_ALLOWED_ORIGINS.split(",") if o.strip()]
        if "*" in origins:
            # A wildcard combined with credentials lets any site make authenticated requests.
            raise RuntimeError("CORS_ALLOWED_ORIGINS must be an explicit allowlist; '*' is not allowed.")
        if not self.is_production:
            origins = origins + [o for o in DEV_ORIGINS if o not in origins]
        return origins


def _secure_database_url(url: str) -> str:
    """Require TLS for remote PostgreSQL connections (local databases are left untouched)."""
    if url.startswith("postgresql") and "sslmode=" not in url:
        host = url.split("@")[-1].split("/")[0].split(":")[0].lower()
        if host not in ("localhost", "127.0.0.1", "db"):
            separator = "&" if "?" in url else "?"
            return f"{url}{separator}sslmode=require"
    return url


def enforce_configuration(s: "Settings") -> None:
    """Validate configuration after construction.

    Messages name the setting and the remedy only; they never include configuration values.
    Production fails closed. Development and test stay usable with an ephemeral secret and a
    clearly logged warning.
    """
    if s.ENVIRONMENT not in VALID_ENVIRONMENTS:
        raise RuntimeError(f"ENVIRONMENT must be one of {', '.join(VALID_ENVIRONMENTS)}.")
    if s.ALGORITHM != "HS256":
        raise RuntimeError("ALGORITHM must be HS256.")
    if s.PASSWORD_HASH_ROUNDS < 4 or (s.is_production and s.PASSWORD_HASH_ROUNDS < 12):
        raise RuntimeError("PASSWORD_HASH_ROUNDS must be at least 4 (12 in production).")
    if s.MAX_UPLOAD_BYTES < 1024 or s.MAX_JSON_BODY_BYTES < 1024:
        raise RuntimeError("Request body limits are too small.")

    for field_name in ("SECRET_KEY", "QR_HMAC_SECRET"):
        value = getattr(s, field_name) or ""
        if value in WELL_KNOWN_INSECURE_SECRETS:
            if s.is_production:
                raise RuntimeError(f"{field_name} uses a publicly known value. Set a new random secret.")
            logger.warning(
                "%s uses a publicly known default; QR codes and sessions signed with it are not trustworthy.",
                field_name,
            )
        if len(value) < MIN_SECRET_LENGTH:
            if s.is_production:
                raise RuntimeError(f"{field_name} must be set to a random value of at least {MIN_SECRET_LENGTH} characters.")
            if not value:
                setattr(s, field_name, secrets.token_urlsafe(48))
                logger.warning(
                    "%s is not set; generated an ephemeral development secret. Sessions and printed QR codes "
                    "will not survive a restart.",
                    field_name,
                )
            else:
                logger.warning("%s is shorter than %d characters; use a longer random value.", field_name, MIN_SECRET_LENGTH)
    if s.SECRET_KEY and s.SECRET_KEY == s.QR_HMAC_SECRET and s.is_production:
        raise RuntimeError("SECRET_KEY and QR_HMAC_SECRET must be different values.")

    is_vercel = bool(os.environ.get("VERCEL") or os.environ.get("VERCEL_ENV"))
    if is_vercel:
        # Vercel terminates TLS at the edge and forwards host/proto headers to the FastAPI function.
        if "TRUST_PROXY_HEADERS" not in os.environ:
            s.TRUST_PROXY_HEADERS = True
        # The deployment bundle directory (/var/task) is read-only on Vercel serverless functions.
        # Even when STORAGE_DIR is copied from .env as ./storage_data or a non-/tmp path, fall back
        # to /tmp/tracker_storage_data when ./storage_data is configured or the target is not writable.
        fallback_storage = "/tmp/tracker_storage_data"
        normalized_storage = (s.STORAGE_DIR or "").strip().replace("\\", "/")
        abs_storage = os.path.abspath(s.STORAGE_DIR or fallback_storage)
        if normalized_storage in ("", ".", "./storage_data", "storage_data", "/app/storage_data"):
            s.STORAGE_DIR = fallback_storage
            logger.warning("Running on Vercel with %s; using ephemeral %s.", normalized_storage or "unset STORAGE_DIR", fallback_storage)
        elif not abs_storage.startswith("/tmp"):
            try:
                os.makedirs(abs_storage, exist_ok=True)
            except OSError:
                s.STORAGE_DIR = fallback_storage
                logger.warning(
                    "STORAGE_DIR %s is on a read-only filesystem on Vercel; using ephemeral %s.",
                    abs_storage,
                    fallback_storage,
                )
        if s.DATABASE_URL == "sqlite:///./tracker.db":
            s.DATABASE_URL = "sqlite:////tmp/tracker.db"
            logger.warning("Running on Vercel with local SQLite; falling back to ephemeral /tmp/tracker.db.")

    s.DATABASE_URL = _secure_database_url(s.DATABASE_URL)

    # Fail fast on an invalid CORS allowlist rather than at the first request.
    s.cors_origins


settings = Settings()
enforce_configuration(settings)
