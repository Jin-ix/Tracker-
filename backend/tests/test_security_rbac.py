"""Security tests: role-based access control, privilege escalation, input validation and scoping.

The exhaustive sweeps iterate the application's real route table, so an endpoint added
later without an authorization dependency fails these tests immediately.
"""
import datetime
import uuid

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient

from app.database import SessionLocal
from app.main import app
from app.models import User
from app.routers.users import _guard_admin_change
from tests.fixtures import bearer_token, csrf_headers

PUBLIC_PATHS = {
    "/api/auth/login", "/api/auth/register", "/api/auth/admin-count", "/api/auth/registration-availability",
    "/api/auth/forgot-password", "/api/auth/reset-password",
    "/api/health",
}
# Account self-service endpoints: every role may sign itself out, inspect/edit own profile, or change its own password.
SELF_SERVICE_PATHS = {"/api/auth/logout", "/api/auth/change-password", "/api/auth/profile"}
# POST endpoints that only read data (QR lookup); viewers are meant to use them.
READ_ONLY_POSTS = {"/api/scans/verify-code"}
STRONG = "Qx7!vR2x#Lm9-Track"


def _hdr(client, username):
    return {"Authorization": f"Bearer {bearer_token(client, username)}"}


def _admin(client):
    return _hdr(client, "admin")


def _routes():
    collected = []
    for r in app.routes:
        if hasattr(r, "effective_candidates"):
            collected.extend(r.effective_candidates())
        else:
            collected.append(r)
    return [r for r in collected if hasattr(r, "methods") and getattr(r, "path", "").startswith("/api")]


def _url(route):
    return route.path.replace("{path:path}", "x").replace("{", "").replace("}", "").replace(":path", "")


def _harmless_body():
    return {"x": "y"}


def test_every_protected_route_rejects_unauthenticated_requests():
    client = TestClient(app)
    skipped = []
    for route in _routes():
        if route.path in PUBLIC_PATHS or route.path == "/api/files/{path:path}":
            skipped.append(route.path)
            continue
        method = sorted(route.methods)[0]
        response = client.request(method, _url(route), json=_harmless_body() if method in ("POST", "PUT") else None)
        assert response.status_code == 401, f"{method} {route.path} returned {response.status_code} without credentials"
        assert "WWW-Authenticate" in response.headers


def test_private_files_require_authentication():
    client = TestClient(app)
    for path in ("/api/files/attachments/x.png", "/api/files/challans/x.pdf", "/api/files/storage_data/x"):
        assert client.get(path).status_code == 401


def test_viewer_is_refused_on_every_mutating_route():
    client = TestClient(app)
    viewer = _hdr(client, "viewer")
    checked = 0
    for route in _routes():
        mutating = sorted(m for m in route.methods if m not in ("GET", "HEAD", "OPTIONS"))
        if not mutating or route.path in PUBLIC_PATHS or route.path in SELF_SERVICE_PATHS or route.path in READ_ONLY_POSTS:
            continue
        method = mutating[0]
        response = client.request(method, _url(route), headers=viewer,
                                  json=_harmless_body() if method in ("POST", "PUT", "PATCH", "DELETE") else None)
        # Authorization runs before body validation: a viewer must never reach validation (422)
        # or the handler (2xx/404).
        assert response.status_code == 403, f"{method} {route.path} returned {response.status_code} for viewer"
        checked += 1
    assert checked >= 30, "expected to sweep the mutating routes"
    # ...while the read-only QR lookup remains available to them.
    viewer_client = TestClient(app)
    lookup = viewer_client.post("/api/scans/verify-code", headers=viewer, json={"qr_payload": "PRT-2026-000001"})
    assert lookup.status_code == 200 and lookup.json()["part"]["uid"] == "PRT-2026-000001"


def test_viewer_has_read_access_to_business_modules():
    client = TestClient(app)
    viewer = _hdr(client, "viewer")
    for path in ("/api/part-units", "/api/inward-dcs", "/api/outward-dcs", "/api/stock-movements",
                 "/api/stock-movements/summary", "/api/part-catalog", "/api/business-parties",
                 "/api/part-units/PRT-2026-000001", "/api/reports/dashboard-summary", "/api/inventory/summary"):
        response = client.get(path, headers=viewer)
        assert response.status_code == 200, f"{path} -> {response.status_code} {response.text[:200]}"


def test_staff_cannot_reach_administrative_endpoints():
    client = TestClient(app)
    staff = _hdr(client, "operator1")
    checks = [
        ("GET", "/api/users"), ("POST", "/api/users"), ("PUT", "/api/users/USR-ADMIN-01"),
        ("DELETE", "/api/users/USR-VIEWER-01"), ("POST", "/api/users/USR-VIEWER-01/password-reset"),
        ("POST", "/api/users/USR-VIEWER-01/unlock"), ("GET", "/api/security/events"),
        ("GET", "/api/security/login-activity"), ("GET", "/api/settings"), ("PUT", "/api/settings/company_details"),
        ("POST", "/api/locations"), ("PUT", "/api/locations/PLANT-1"), ("DELETE", "/api/locations/PLANT-1"),
        ("POST", "/api/business-parties"), ("PUT", "/api/business-parties/BP-APEX"),
        ("POST", "/api/part-catalog"), ("PUT", "/api/part-catalog/CAT-SH-4521"),
        ("POST", "/api/parts"), ("PUT", "/api/parts/PRT-2026-000001"), ("POST", "/api/parts/bulk-import"),
        ("POST", "/api/shipments"), ("DELETE", "/api/attachments/ATT-NONE"),
    ]
    for method, path in checks:
        response = client.request(method, path, headers=staff, json=_harmless_body() if method in ("POST", "PUT") else None)
        assert response.status_code == 403, f"{method} {path} returned {response.status_code} for staff"


def test_settings_are_not_readable_or_writable_by_viewers_or_staff():
    client = TestClient(app)
    assert client.get("/api/settings", headers=_hdr(client, "viewer")).status_code == 403
    assert client.put("/api/settings/company_details", headers=_hdr(client, "viewer"), json={"value": {"name": "x"}}).status_code == 403


def test_role_cannot_be_escalated_through_requests():
    client = TestClient(app)
    admin = _admin(client)
    staff = _hdr(client, "operator1")

    # Staff cannot touch user management at all.
    assert client.put("/api/users/USR-OP-01", headers=staff, json={"role": "admin"}).status_code == 403
    assert client.put("/api/users/USR-ADMIN-01", headers=staff, json={"role": "staff"}).status_code == 403

    # Unknown / privileged attributes are rejected rather than silently assigned.
    username = f"esc{uuid.uuid4().hex[:6]}"
    response = client.post("/api/users", headers=admin, json={
        "name": "Escalation", "username": username, "role": "staff", "assigned_locations": ["PLANT-1"],
        "password": STRONG, "token_version": 5, "must_change_password": False, "password_hash": "x", "id": "USR-ADMIN-01",
    })
    assert response.status_code == 422
    invalid_role = client.post("/api/users", headers=admin, json={
        "name": "Escalation", "username": username, "role": "superadmin", "assigned_locations": ["PLANT-1"], "password": STRONG,
    })
    assert invalid_role.status_code == 422
    unknown_location = client.post("/api/users", headers=admin, json={
        "name": "Escalation", "username": username, "role": "staff", "assigned_locations": ["NOWHERE"], "password": STRONG,
    })
    assert unknown_location.status_code == 400

    # An administrator cannot change their own role or deactivate themselves.
    assert client.put("/api/users/USR-ADMIN-01", headers=admin, json={"role": "staff"}).status_code == 403
    assert client.delete("/api/users/USR-ADMIN-01", headers=admin).status_code == 403


def test_last_active_administrator_cannot_be_removed():
    db = SessionLocal()
    try:
        sole = db.query(User).filter(User.role == "admin", User.active == True).first()  # noqa: E712
        other = User(id="USR-ADMIN-OTHER", name="Other", username="other-admin", password_hash="x", role="staff", active=True)
        with pytest.raises(Exception) as denied:
            _guard_admin_change(db, other, sole, new_role="staff")
        assert "last active administrator" in str(denied.value).lower()
        with pytest.raises(Exception) as denied_too:
            _guard_admin_change(db, other, sole, new_active=False)
        assert "last active administrator" in str(denied_too.value).lower()
    finally:
        db.close()


def test_role_change_takes_effect_for_existing_sessions():
    client = TestClient(app)
    admin = _admin(client)
    username = f"role{uuid.uuid4().hex[:6]}"
    created = client.post("/api/users", headers=admin, json={
        "name": "Role Change", "username": username, "role": "staff", "assigned_locations": ["PLANT-1"], "password": STRONG,
    })
    assert created.status_code == 201, created.text
    member = TestClient(app)
    member.post("/api/auth/login", json={"username": username, "password": STRONG})
    member.post("/api/auth/change-password", headers={"Authorization": f"Bearer {member.cookies.get('tracker_session')}"},
                 json={"current_password": STRONG, "new_password": "Zz4@nT8w&Kp3-Trace"})
    assert member.get("/api/locations").status_code == 200

    demoted = client.put(f"/api/users/{created.json()['id']}", headers=admin, json={"active": False})
    assert demoted.status_code == 200
    assert member.get("/api/auth/me").status_code == 401


def test_staff_only_see_their_assigned_facilities():
    client = TestClient(app)
    plant1 = _hdr(client, "operator1")     # assigned PLANT-1
    warehouse = _hdr(client, "operator2")  # assigned WH-CENTRAL, where the fixture unit is not

    # Reads outside the assignment look like missing records.
    hidden = client.get("/api/part-units/PRT-2026-000001", headers=warehouse)
    assert hidden.status_code == 404 and "Drive Shaft" not in hidden.text
    assert client.get("/api/part-units/PRT-2026-000001/outstanding-dispatches", headers=warehouse).status_code == 404
    assert client.get("/api/part-units/PRT-2026-000001/qr.png", headers=warehouse).status_code == 404
    assert client.post("/api/scans/verify-code", headers=warehouse, json={"qr_payload": "PRT-2026-000001"}).status_code == 404

    # Mutations outside the assignment are explicitly refused.
    refused = client.post("/api/part-units/PRT-2026-000001/lifecycle", headers=warehouse,
                          json={"action": "status_change", "new_status": "Quarantined"})
    assert refused.status_code == 403

    # The same records are available to the assigned staff member and to unrestricted roles.
    assert client.get("/api/part-units/PRT-2026-000001", headers=plant1).status_code == 200
    assert client.get("/api/part-units/PRT-2026-000001", headers=_hdr(client, "viewer")).status_code == 200

    listing = client.get("/api/part-units?limit=500", headers=warehouse).json()
    assert listing == [] or all(u["current_location_id"] == "WH-CENTRAL" for u in listing)
    movements = client.get("/api/stock-movements?limit=500", headers=warehouse).json()
    assert all(row["to_location_id"] == "WH-CENTRAL" or row["from_location_id"] == "WH-CENTRAL" for row in movements)


def test_user_directory_is_admin_only():
    client = TestClient(app)
    for role in ("viewer", "operator1"):
        assert client.get("/api/users", headers=_hdr(client, role)).status_code == 403
        found = client.get("/api/search?q=admin", headers=_hdr(client, role)).json()
        assert found["users"] == []
    assert client.get("/api/search?q=admin", headers=_admin(client)).json()["users"]


def test_password_change_gate_blocks_everything_except_account_endpoints():
    client = TestClient(app)
    username = f"gate{uuid.uuid4().hex[:6]}"
    created = client.post("/api/users", headers=_admin(client), json={
        "name": "Gate", "username": username, "role": "staff", "assigned_locations": ["PLANT-1"], "password": STRONG,
    })
    assert created.status_code == 201
    gated = TestClient(app)
    login = gated.post("/api/auth/login", json={"username": username, "password": STRONG})
    assert login.status_code == 200 and login.json()["must_change_password"] is True
    assert gated.get("/api/auth/me").status_code == 200
    for method, path in (("GET", "/api/part-units"), ("GET", "/api/locations"), ("POST", "/api/part-units/register")):
        response = gated.request(method, path, headers=csrf_headers(gated),
                                 json=_harmless_body() if method == "POST" else None)
        assert response.status_code == 403 and response.json()["detail"] == "PASSWORD_CHANGE_REQUIRED"


# ── Input validation ──────────────────────────────────────────────────
def test_path_parameters_must_be_plain_identifiers():
    client = TestClient(app)
    admin = _admin(client)
    for bad in ("..%2F..%2Fetc", "a%20b", "x" * 200, "quote%22value", "semi%3Bcolon"):
        response = client.get(f"/api/part-units/{bad}", headers=admin)
        assert response.status_code in (404, 422), f"{bad} -> {response.status_code}"
        assert response.status_code != 500


def test_pagination_and_search_parameters_are_bounded():
    client = TestClient(app)
    admin = _admin(client)
    assert client.get("/api/part-units?limit=100000", headers=admin).status_code == 422
    assert client.get("/api/part-units?limit=0", headers=admin).status_code == 422
    assert client.get("/api/part-units?skip=-1", headers=admin).status_code == 422
    assert client.get("/api/part-units?search=" + "a" * 500, headers=admin).status_code == 422
    assert client.get("/api/stock-movements?movement_type=DROP", headers=admin).status_code == 422
    assert client.get("/api/part-units?limit=notanumber", headers=admin).status_code == 422
    assert client.get("/api/part-units?limit=500", headers=admin).status_code == 200


def test_sql_injection_and_like_wildcards_are_harmless():
    client = TestClient(app)
    admin = _admin(client)
    baseline = len(client.get("/api/part-units?limit=500", headers=admin).json())
    for payload in ("'", "\" OR 1=1 --", "%", "_", "'; DROP TABLE part_units; --", "\\", "%' OR '1'='1"):
        response = client.get("/api/part-units", params={"search": payload}, headers=admin)
        assert response.status_code == 200, payload
        # A bare wildcard must not dump the whole table: input is matched literally.
        if payload in ("%", "_"):
            assert len(response.json()) < baseline
    assert len(client.get("/api/part-units?limit=500", headers=admin).json()) == baseline  # nothing was dropped
    for payload in ("' OR 1=1 --", "%"):
        assert client.get("/api/search", params={"q": payload}, headers=admin).status_code == 200


def test_bodies_are_strictly_validated():
    client = TestClient(app)
    admin = _admin(client)
    staff = _hdr(client, "operator1")
    register = {"current_location_id": "PLANT-1", "serial_number": "SN-X", "part_number": "PX-1", "part_name": "Part X"}

    assert client.post("/api/part-units/register", headers=staff, json={**register, "quantity": -1}).status_code == 422
    assert client.post("/api/part-units/register", headers=staff, json={**register, "quantity": "abc"}).status_code == 422
    assert client.post("/api/part-units/register", headers=staff, json={**register, "quantity": 10 ** 9}).status_code == 422
    assert client.post("/api/part-units/register", headers=staff, json={**register, "extra_field": 1}).status_code == 422
    assert client.post("/api/part-units/register", headers=staff, json={**register, "current_status": "Bogus"}).status_code == 422
    assert client.post("/api/part-units/register", headers=staff, json={**register, "current_location_id": "x" * 200}).status_code == 422
    assert client.post("/api/part-units/register", headers=staff, json={**register, "part_name": "n" * 1000}).status_code == 422

    bad_status = client.post("/api/part-units/PRT-2026-000001/lifecycle", headers=staff,
                             json={"action": "inspect", "inspection_result": "Excellent", "new_status": "Available"})
    assert bad_status.status_code == 422
    bad_url = client.post("/api/part-catalog", headers=admin, json={
        "part_number": "URL-1", "name": "Doc", "material": "Steel", "drawing_url": "javascript:alert(1)"})
    assert bad_url.status_code == 422


def test_uids_are_validated_and_duplicates_are_rejected():
    client = TestClient(app)
    staff = _hdr(client, "operator1")
    base = {"current_location_id": "PLANT-1", "serial_number": "SN-UID", "part_number": "PX-1", "part_name": "Part X"}
    for bad_uid in ("a b", "../x", "a" * 60, "QRT-FORGED", "x'; drop", "--", "REC-000001"):
        response = client.post("/api/part-units/register", headers=staff, json={**base, "uid": bad_uid})
        assert response.status_code in (400, 409, 422), f"{bad_uid} -> {response.status_code}"
        assert response.status_code != 201

    good = f"UID-{uuid.uuid4().hex[:8].upper()}"
    first = client.post("/api/part-units/register", headers=staff, json={**base, "uid": good})
    assert first.status_code == 201, first.text
    duplicate = client.post("/api/part-units/register", headers=staff, json={**base, "uid": good.lower()})
    assert duplicate.status_code == 409


def test_oversized_json_body_is_rejected_before_processing():
    client = TestClient(app)
    response = client.post("/api/auth/login", json={"username": "admin", "password": "A" * (1024 * 1024 + 100)})
    assert response.status_code == 413
    response = client.post("/api/auth/login", content=b"x" * (1024 * 1024 + 100), headers={"Content-Type": "application/json"})
    assert response.status_code == 413


def test_internal_errors_are_not_leaked_to_clients():
    client = TestClient(app, raise_server_exceptions=False)

    def boom():
        raise RuntimeError("SECRET-INTERNAL-DETAIL password=hunter2")

    app.add_api_route("/api/__boom", boom, methods=["GET"])
    try:
        response = client.get("/api/__boom", headers=_admin(client))
    finally:
        app.router.routes.pop()
    assert response.status_code == 500
    assert response.json() == {"detail": "Internal server error."}
    assert "SECRET-INTERNAL-DETAIL" not in response.text and "Traceback" not in response.text


def test_settings_writes_are_allowlisted():
    client = TestClient(app)
    admin = _admin(client)
    assert client.put("/api/settings/not_a_key", headers=admin, json={"value": {"a": 1}}).status_code == 404
    assert client.put("/api/settings/notifications", headers=admin,
                      json={"value": {"smtp_password": "hunter2", "email_enabled": True}}).status_code == 422
    assert client.put("/api/settings/company_details", headers=admin,
                      json={"value": {"name": "n" * 500}}).status_code == 422
    assert client.put("/api/settings/company_details", headers=admin,
                      json={"value": {"api_key": "hunter2"}}).status_code == 422
    saved = client.put("/api/settings/company_details", headers=admin,
                       json={"value": {"name": "Secure Components Pvt Ltd", "gst": "27AABCP1234C1Z5"}})
    assert saved.status_code == 200


def test_facility_scoping_fail_closed_scans_files_labels_and_csv_sanitization():
    import os
    client = TestClient(app)
    admin = _admin(client)
    warehouse = _hdr(client, "operator2")  # assigned WH-CENTRAL only

    # 1. Cross-facility scan mutation on PLANT-1 unit from WH-CENTRAL operator fails closed (403)
    cross_scan = client.post(
        "/api/scans/record",
        headers=warehouse,
        json={
            "client_event_id": f"EVT-{uuid.uuid4().hex[:8]}",
            "part_id": "PRT-2026-000001",
            "action": "Inspect",
            "location": "WH-CENTRAL",
            "inspection_result": "Passed",
        },
    )
    assert cross_scan.status_code == 403

    # 2. Facility-scoped bulk label generation refuses printing labels for another facility's unit
    cross_labels = client.post("/api/parts/bulk-label-sheet.pdf", headers=warehouse, json=["PRT-2026-000001"])
    assert cross_labels.status_code == 404

    # 3. Stock summary is facility-scoped for operators
    summary = client.get("/api/stock-movements/summary", headers=warehouse)
    assert summary.status_code == 200
    assert [loc["location_id"] for loc in summary.json()["by_location"]] == ["WH-CENTRAL"]

    # 4. Unlinked stored files fail closed (404) for facility-scoped operators, readable by admin
    from app.config import settings
    os.makedirs(settings.STORAGE_DIR, exist_ok=True)
    internal_name = f"internal_{uuid.uuid4().hex[:6]}.txt"
    with open(os.path.join(settings.STORAGE_DIR, internal_name), "wb") as handle:
        handle.write(b"internal diagnostic")
    assert client.get(f"/api/files/{internal_name}", headers=warehouse).status_code == 404
    assert client.get(f"/api/files/{internal_name}", headers=admin).status_code == 200

    # 5. CSV export neutralizes spreadsheet formula injection (CWE-1236)
    csv_unit = f"UID-{uuid.uuid4().hex[:6].upper()}"
    created = client.post(
        "/api/part-units/register",
        headers=admin,
        json={
            "uid": csv_unit,
            "current_location_id": "PLANT-1",
            "serial_number": "=CMD|calc",
            "part_number": "PX-CSV",
            "part_name": "Formula Test",
        },
    )
    assert created.status_code == 201, created.text
    csv_resp = client.get("/api/reports/export?report_type=stock&format=csv", headers=admin)
    assert csv_resp.status_code == 200
    assert "'=CMD|calc" in csv_resp.text

