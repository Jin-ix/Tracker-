"""Security tests: HTTP security headers, CORS policy and the document CSP."""
import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.main import app
from app.security.middleware import build_document_csp
from tests.fixtures import bearer_token

SECURITY_HEADERS = ("x-content-type-options", "referrer-policy", "x-frame-options", "permissions-policy")


def _get(path="/api/health", **kwargs):
    return TestClient(app).get(path, **kwargs)


def test_security_headers_are_present_on_every_response():
    for path in ("/api/health", "/api/auth/me", "/api/nonexistent"):
        response = _get(path)
        assert response.headers["x-content-type-options"] == "nosniff"
        assert response.headers["referrer-policy"] == "strict-origin-when-cross-origin"
        assert response.headers["x-frame-options"] == "DENY"
        assert "camera=(self)" in response.headers["permissions-policy"]
        assert "microphone=()" in response.headers["permissions-policy"]
        assert response.headers["cross-origin-resource-policy"] == "same-origin"


def test_api_responses_cannot_be_framed_or_cached():
    client = TestClient(app)
    response = client.get("/api/health", headers={"Authorization": f"Bearer {bearer_token(client, 'admin')}"})
    policy = response.headers["content-security-policy"]
    assert "frame-ancestors 'none'" in policy and "default-src 'none'" in policy
    assert response.headers["cache-control"] == "no-store"


def test_hsts_is_sent_over_https_in_production_only():
    original = settings.ENVIRONMENT
    try:
        assert "strict-transport-security" not in _get("/api/health").headers
        settings.ENVIRONMENT = "production"
        assert "strict-transport-security" not in _get("/api/health").headers  # plain HTTP never sends HSTS
        secure = TestClient(app, base_url="https://tracker.example").get("/api/health")
        assert secure.headers["strict-transport-security"] == "max-age=31536000; includeSubDomains"
    finally:
        settings.ENVIRONMENT = original


def test_cors_uses_an_explicit_allowlist():
    client = TestClient(app)
    evil = client.options("/api/part-units", headers={
        "Origin": "https://attacker.example", "Access-Control-Request-Method": "GET",
    })
    assert "access-control-allow-origin" not in evil.headers

    trusted = client.options("/api/part-units", headers={
        "Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "x-csrf-token,content-type",
    })
    assert trusted.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert trusted.headers["access-control-allow-credentials"] == "true"
    assert "*" != trusted.headers["access-control-allow-origin"]

    actual = client.get("/api/health", headers={"Origin": "https://attacker.example"})
    assert "access-control-allow-origin" not in actual.headers


def test_cors_wildcard_is_refused_by_configuration():
    original = settings.CORS_ALLOWED_ORIGINS
    try:
        settings.CORS_ALLOWED_ORIGINS = "*"
        with pytest.raises(RuntimeError):
            settings.cors_origins
    finally:
        settings.CORS_ALLOWED_ORIGINS = original


def test_production_document_csp_disables_inline_script_and_framing():
    strict = build_document_csp(development=False)
    script_src = next(directive for directive in strict.split("; ") if directive.startswith("script-src"))
    assert script_src == "script-src 'self'"
    assert "frame-ancestors 'none'" in strict
    assert "object-src 'none'" in strict
    assert "base-uri 'self'" in strict and "form-action 'self'" in strict
    assert "unsafe-eval" not in strict
    dev = build_document_csp(development=True)
    assert "frame-ancestors 'none'" in dev and "object-src 'none'" in dev


def test_public_surface_is_minimal():
    health = _get("/api/health").json()
    assert set(health) == {"status", "app"}  # no environment, version or infrastructure details
    assert _get("/api/nonexistent").status_code in (401, 404)
    assert _get("/api/files").status_code in (401, 404)
