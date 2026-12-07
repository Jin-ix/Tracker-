import json
from pathlib import Path

from app.config import Settings, enforce_configuration


REPO_ROOT = Path(__file__).resolve().parents[2]


def test_root_vercel_services_configuration():
    cfg = json.loads((REPO_ROOT / "vercel.json").read_text(encoding="utf-8"))

    # Top-level must not contain single-app build/runtime keys in services mode.
    forbidden_top_level = {
        "functions",
        "installCommand",
        "buildCommand",
        "devCommand",
        "ignoreCommand",
        "outputDirectory",
        "framework",
    }
    assert forbidden_top_level.isdisjoint(cfg.keys())

    services = cfg["services"]
    assert services["backend"] == {"root": "backend", "framework": "fastapi"}
    assert services["frontend"] == {"root": "frontend", "framework": "vite"}

    rewrites = cfg["rewrites"]
    assert rewrites == [
        {"source": "/api/(.*)", "destination": {"service": "backend"}},
        {"source": "/(.*)", "destination": {"service": "frontend"}},
    ]


def test_frontend_vercel_spa_fallback_and_headers():
    cfg = json.loads((REPO_ROOT / "frontend" / "vercel.json").read_text(encoding="utf-8"))
    assert cfg["rewrites"] == [{"source": "/(.*)", "destination": "/index.html"}]
    assert any(h.get("source") == "/(.*)" for h in cfg.get("headers", []))


def test_vercel_runtime_defaults(monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.delenv("TRUST_PROXY_HEADERS", raising=False)
    monkeypatch.delenv("STORAGE_DIR", raising=False)
    monkeypatch.delenv("DATABASE_URL", raising=False)

    s = Settings(
        _env_file=None,
        ENVIRONMENT="development",
        SECRET_KEY="x" * 40,
        QR_HMAC_SECRET="y" * 40,
        TRUST_PROXY_HEADERS=False,
        STORAGE_DIR="./storage_data",
        DATABASE_URL="sqlite:///./tracker.db",
    )
    enforce_configuration(s)

    assert s.TRUST_PROXY_HEADERS is True
    assert s.STORAGE_DIR == "/tmp/tracker_storage_data"
    assert s.DATABASE_URL == "sqlite:////tmp/tracker.db"
