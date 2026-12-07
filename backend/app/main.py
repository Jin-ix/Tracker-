"""FastAPI application: routers, security middleware, error handling and the realtime socket."""
import logging
import os

from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError, OperationalError
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.config import settings
from app.database import Base, SessionLocal, engine, setup_db_triggers
from app.storage import storage
from app.migrations import apply_schema_migrations
from app.models import User  # noqa: F401  (ensure every model is registered before create_all)
from app.rbac import resolve_user_from_token
from app.realtime import MAX_CONNECTIONS_PER_USER, manager
from app.routers import (
    auth, parts, locations, users, scans, shipments, alerts, reports, settings as settings_router,
    search, inventory, business_parties, part_catalog, part_units, inward_dcs, outward_dcs,
    stock_movements, attachments, files, security_log
)
from app.security.auth_guard import SESSION_COOKIE, origin_host_is_trusted
from app.security.middleware import PayloadTooLarge, SecurityMiddleware

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logger = logging.getLogger("tracker")

# Create database tables, apply additive schema migrations, and set up append-only triggers.
Base.metadata.create_all(bind=engine)
apply_schema_migrations(engine)
setup_db_triggers(engine)

_show_docs = not settings.is_production
app = FastAPI(
    title=settings.APP_NAME,
    description="Mechanical Parts Tracking System API",
    version="2.0.0",
    docs_url="/docs" if _show_docs else None,
    redoc_url=None if _show_docs else None,
    openapi_url="/openapi.json" if _show_docs else None,
)

# CORS: explicit allowlist only. A wildcard is refused by configuration when combined with credentials.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-CSRF-Token"],
    max_age=600,
)
# Outermost: CSRF/origin enforcement, body limits, timeouts, security headers, access logging.
app.add_middleware(SecurityMiddleware)

# Mount routers under /api
app.include_router(auth.router, prefix="/api")
app.include_router(parts.router, prefix="/api")
app.include_router(locations.router, prefix="/api")
app.include_router(users.router, prefix="/api")
app.include_router(scans.router, prefix="/api")
app.include_router(shipments.router, prefix="/api")
app.include_router(alerts.router, prefix="/api")
app.include_router(reports.router, prefix="/api")
app.include_router(settings_router.router, prefix="/api")
app.include_router(search.router, prefix="/api")
app.include_router(inventory.router, prefix="/api")
app.include_router(business_parties.router, prefix="/api")
app.include_router(part_catalog.router, prefix="/api")
app.include_router(part_units.router, prefix="/api")
app.include_router(inward_dcs.router, prefix="/api")
app.include_router(outward_dcs.router, prefix="/api")
app.include_router(stock_movements.router, prefix="/api")
app.include_router(attachments.router, prefix="/api")
app.include_router(files.router, prefix="/api")
app.include_router(security_log.router, prefix="/api")

# Stored files are private: they are served only through the authenticated /api/files router,
# never from a public static mount. `storage.base_dir` already resolves read-only FS fallbacks.
os.makedirs(storage.base_dir, exist_ok=True)


# ── Error handling: consistent, and never leaking internals ──────────
@app.exception_handler(RequestValidationError)
async def on_validation_error(request: Request, exc: RequestValidationError):
    """422 with field locations and messages only. The submitted values are never echoed
    back (a failed login validation must not reflect the password that was sent)."""
    errors = [
        {"loc": [str(part) for part in err.get("loc", ())], "msg": err.get("msg"), "type": err.get("type")}
        for err in exc.errors()
    ]
    return JSONResponse(status_code=422, content={"detail": errors})


@app.exception_handler(PayloadTooLarge)
async def on_payload_too_large(request: Request, exc: PayloadTooLarge):
    return JSONResponse(status_code=413, content={"detail": "Request body is too large."})


@app.exception_handler(IntegrityError)
async def on_integrity_error(request: Request, exc: IntegrityError):
    logger.warning("Database integrity constraint rejected a request on %s", request.url.path)
    return JSONResponse(status_code=409, content={"detail": "The request conflicts with existing data."})


@app.exception_handler(OperationalError)
async def on_operational_error(request: Request, exc: OperationalError):
    """SQLite reports a write conflict as "database is locked"; treat it as a retryable conflict."""
    message = str(exc.orig if exc.orig else exc).lower()
    if "locked" in message or "busy" in message:
        logger.warning("Concurrent write conflict on %s", request.url.path)
        return JSONResponse(
            status_code=409,
            content={"detail": "The request conflicted with another request modifying the same record. Please retry."},
        )
    logger.exception("Database operational error on %s %s", request.method, request.url.path)
    return JSONResponse(status_code=503, content={"detail": "The database is temporarily unavailable. Please try again."})


@app.exception_handler(StarletteHTTPException)
async def on_http_exception(request: Request, exc: StarletteHTTPException):
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail}, headers=exc.headers)


@app.exception_handler(Exception)
async def on_unhandled_error(request: Request, exc: Exception):
    """Log the full detail server-side; return a generic message with no stack trace or SQL."""
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Internal server error."})


# ── Realtime WebSocket (authenticated) ────────────────────────────────
@app.websocket("/api/ws")
async def websocket_endpoint(websocket: WebSocket):
    # Cross-site WebSocket hijacking protection: a browser-sent Origin must be trusted.
    origin = websocket.headers.get("origin")
    if origin and not origin_host_is_trusted(origin, websocket.headers.get("host", "")):
        await websocket.close(code=4403)
        return

    db = SessionLocal()
    try:
        try:
            _, user = resolve_user_from_token(db, websocket.cookies.get(SESSION_COOKIE))
        except StarletteHTTPException:
            await websocket.close(code=4401)
            return
        if getattr(user, "must_change_password", False):
            await websocket.close(code=4403)
            return
        if manager.count_for_user(user.id) >= MAX_CONNECTIONS_PER_USER:
            await websocket.close(code=4429)
            return

        await manager.connect(websocket, user)
        try:
            while True:
                # Clients only listen; anything oversized or unexpected ends the connection.
                if len(await websocket.receive_text()) > 1024:
                    break
        except WebSocketDisconnect:
            pass
        except Exception:
            pass
        finally:
            manager.disconnect(websocket)
    finally:
        db.close()


@app.get("/api/health")
def health_check():
    return {"status": "healthy", "app": settings.APP_NAME}


@app.on_event("startup")
def on_startup():
    from app.seed import seed_database

    seed_database()
