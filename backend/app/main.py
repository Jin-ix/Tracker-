import os
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from app.config import settings
from app.database import Base, engine, setup_db_triggers
from app.migrations import apply_schema_migrations
from app.seed import seed_database
from app.realtime import manager
from app.routers import (
    auth, parts, locations, users, scans, shipments, alerts, reports, settings as settings_router,
    search, inventory, business_parties, part_catalog, part_units, inward_dcs, outward_dcs,
    stock_movements, attachments
)

# Create database tables, apply schema migrations, and setup append-only triggers
Base.metadata.create_all(bind=engine)
apply_schema_migrations(engine)
setup_db_triggers(engine)

app = FastAPI(
    title=settings.APP_NAME,
    description="Mechanical Parts Tracking System API",
    version="1.0.0"
)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount Routers under /api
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

# Static files for stored attachments & PDFs
storage_dir = os.path.abspath(settings.STORAGE_DIR)
os.makedirs(storage_dir, exist_ok=True)
app.mount("/api/files", StaticFiles(directory=storage_dir), name="files")

@app.middleware("http")
async def harden_file_responses(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/files"):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Content-Security-Policy"] = "default-src 'none'; img-src 'self'; sandbox"
    return response

# Realtime WebSocket endpoint
@app.websocket("/api/ws")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        while True:
            data = await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception:
        manager.disconnect(websocket)

@app.get("/api/health")
def health_check():
    return {
        "status": "healthy",
        "app": settings.APP_NAME,
        "environment": settings.ENVIRONMENT
    }

@app.on_event("startup")
def on_startup():
    seed_database()
