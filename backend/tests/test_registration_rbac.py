"""Comprehensive tests for Direct Registration, RBAC, and the Strict 3-Admin Limit."""
from concurrent.futures import ThreadPoolExecutor
import datetime
import uuid

from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, IntegrityError

from app.database import SessionLocal
from app.main import app
from app.models import User
from tests.fixtures import bearer_token

MAX_ADMIN_MSG = "Maximum Admin account limit reached. Only 3 Admin accounts are permitted in this system."
STRONG_PW = "Qx7!vR2x#Lm9-Track"


def _admin_headers(client: TestClient) -> dict:
    return {"Authorization": f"Bearer {bearer_token(client, 'admin')}"}


def _register_payload(role: str = "viewer", suffix: str | None = None, **overrides) -> dict:
    tag = suffix or uuid.uuid4().hex[:8]
    payload = {
        "full_name": f"Test User {tag}",
        "email": f"user_{tag}@precision-mfg.example",
        "phone": "+91 9876543210",
        "password": STRONG_PW,
        "confirm_password": STRONG_PW,
        "designation": "Senior Engineer",
        "work_location": "PLANT-1",
        "role": role,
    }
    payload.update(overrides)
    return payload


def _cleanup_test_users(created_ids: list[str]) -> None:
    """Demote and suspend created test users so only USR-ADMIN-01 remains Admin."""
    if not created_ids:
        return
    db = SessionLocal()
    try:
        for uid in created_ids:
            user = db.query(User).filter(User.id == uid).first()
            if user and user.id != "USR-ADMIN-01":
                user.role = "viewer"
                user.active = False
                user.account_status = "suspended"
                user.token_version = int(user.token_version or 0) + 1
        db.commit()
    finally:
        db.close()


def test_direct_registration_and_strict_three_admin_limit():
    client = TestClient(app)
    created_ids: list[str] = []
    admin_hdr = _admin_headers(client)

    try:
        # Baseline: 1 seeded Admin (USR-ADMIN-01)
        count_resp = client.get("/api/auth/admin-count")
        assert count_resp.status_code == 200
        assert count_resp.json() == {
            "admin_count": 1,
            "admin_limit": 3,
            "admin_registration_available": True,
        }

        # Register 2nd Admin -> immediate active account + login works
        p2 = _register_payload(role="admin")
        r2 = client.post("/api/auth/register", json=p2)
        assert r2.status_code == 201, r2.text
        d2 = r2.json()
        assert d2["role"] == "admin"
        assert d2["account_status"] == "active"
        created_ids.append(d2["user"]["id"])

        login2 = client.post("/api/auth/login", json={"username": p2["email"], "password": STRONG_PW})
        assert login2.status_code == 200, login2.text
        assert login2.json()["user"]["role"] == "admin"
        assert login2.json()["user"]["account_status"] == "active"

        assert client.get("/api/auth/admin-count").json()["admin_count"] == 2

        # Register 3rd Admin -> immediate active, closes admin registration
        p3 = _register_payload(role="admin")
        r3 = client.post("/api/auth/register", json=p3)
        assert r3.status_code == 201, r3.text
        d3 = r3.json()
        created_ids.append(d3["user"]["id"])

        c3 = client.get("/api/auth/admin-count").json()
        assert c3 == {
            "admin_count": 3,
            "admin_limit": 3,
            "admin_registration_available": False,
        }
        # Alias endpoint matches /admin-count
        assert client.get("/api/auth/registration-availability").json() == c3

        # 4th Admin rejected via public registration
        p4 = _register_payload(role="admin")
        r4 = client.post("/api/auth/register", json=p4)
        assert r4.status_code == 409
        assert r4.json()["detail"] == MAX_ADMIN_MSG

        # 4th Admin rejected via Admin User Creation API
        u4 = client.post(
            "/api/users",
            headers=admin_hdr,
            json={
                "name": "Blocked 4th Admin",
                "username": f"blocked_adm_{uuid.uuid4().hex[:6]}",
                "email": f"blocked_adm_{uuid.uuid4().hex[:6]}@precision-mfg.example",
                "role": "admin",
                "assigned_locations": ["PLANT-1"],
                "password": STRONG_PW,
            },
        )
        assert u4.status_code == 409
        assert u4.json()["detail"] == MAX_ADMIN_MSG

        # Operator & Viewer registration still succeeds when 3 Admins exist
        op_payload = _register_payload(role="operator")
        op_resp = client.post("/api/auth/register", json=op_payload)
        assert op_resp.status_code == 201, op_resp.text
        op_id = op_resp.json()["user"]["id"]
        created_ids.append(op_id)
        assert op_resp.json()["account_status"] == "active"

        vw_payload = _register_payload(role="viewer")
        vw_resp = client.post("/api/auth/register", json=vw_payload)
        assert vw_resp.status_code == 201, vw_resp.text
        vw_id = vw_resp.json()["user"]["id"]
        created_ids.append(vw_id)
        assert vw_resp.json()["account_status"] == "active"

        # Promoting an existing Viewer/Operator to Admin while 3 Admins exist is rejected
        promo_denied = client.put(f"/api/users/{vw_id}", headers=admin_hdr, json={"role": "admin"})
        assert promo_denied.status_code == 409
        assert promo_denied.json()["detail"] == MAX_ADMIN_MSG

        # Suspended Admin still occupies its slot (4th Admin still rejected)
        susp = client.post(f"/api/users/{d3['user']['id']}/suspend", headers=admin_hdr)
        assert susp.status_code == 200
        assert client.get("/api/auth/admin-count").json()["admin_count"] == 3
        still_denied = client.post("/api/auth/register", json=_register_payload(role="admin"))
        assert still_denied.status_code == 409
        assert still_denied.json()["detail"] == MAX_ADMIN_MSG

        # Database trigger directly blocks a 4th Admin on raw SQL INSERT
        db = SessionLocal()
        try:
            raised = False
            try:
                db.execute(
                    text(
                        "INSERT INTO users (id, name, username, password_hash, role, active, account_status, created_at, updated_at) "
                        "VALUES (:id, :name, :username, :pw, 'admin', 1, 'active', :now, :now)"
                    ),
                    {
                        "id": f"USR-RAW-{uuid.uuid4().hex[:6]}",
                        "name": "Raw Admin",
                        "username": f"raw_admin_{uuid.uuid4().hex[:6]}",
                        "pw": "not-used",
                        "now": datetime.datetime.utcnow(),
                    },
                )
                db.commit()
            except (IntegrityError, DBAPIError) as exc:
                db.rollback()
                raised = True
                assert "MAX_ADMIN_LIMIT_REACHED" in str(exc) or "Only 3 Admin" in str(exc)
            assert raised, "Database trigger failed to block raw 4th Admin insert"
        finally:
            db.close()

        # Demoting an Admin to Viewer frees 1 Admin slot
        demote = client.put(f"/api/users/{d3['user']['id']}", headers=admin_hdr, json={"role": "viewer"})
        assert demote.status_code == 200
        assert client.get("/api/auth/admin-count").json()["admin_count"] == 2

        # Promoting an Operator into the freed slot succeeds (back to 3 / 3)
        promo_ok = client.put(f"/api/users/{op_id}", headers=admin_hdr, json={"role": "admin"})
        assert promo_ok.status_code == 200
        assert client.get("/api/auth/admin-count").json()["admin_count"] == 3

        # User directory reflects accurate KPIs & Admin usage
        dir_resp = client.get("/api/users/directory", headers=admin_hdr)
        assert dir_resp.status_code == 200
        stats = dir_resp.json()["stats"]
        assert stats["admins_used"] == 3
        assert stats["admin_limit"] == 3
        assert "pending" not in stats
    finally:
        _cleanup_test_users(created_ids)


def test_concurrent_registration_race_for_third_admin_slot():
    client = TestClient(app)
    created_ids: list[str] = []

    try:
        # Take slot 2 first so exactly 1 slot remains (slot 3)
        p2 = _register_payload(role="admin")
        r2 = client.post("/api/auth/register", json=p2)
        assert r2.status_code == 201, r2.text
        created_ids.append(r2.json()["user"]["id"])

        payloads = [_register_payload(role="admin"), _register_payload(role="admin")]

        def _submit(payload: dict):
            local_client = TestClient(app)
            return local_client.post("/api/auth/register", json=payload)

        with ThreadPoolExecutor(max_workers=2) as pool:
            responses = list(pool.map(_submit, payloads))

        statuses = sorted(r.status_code for r in responses)
        for r in responses:
            if r.status_code == 201:
                created_ids.append(r.json()["user"]["id"])
            else:
                assert r.json()["detail"] == MAX_ADMIN_MSG
        assert statuses == [201, 409], f"Expected [201, 409], got {statuses}"
        assert client.get("/api/auth/admin-count").json()["admin_count"] == 3
    finally:
        _cleanup_test_users(created_ids)


def test_direct_registration_rbac_validation_and_suspension_flow():
    client = TestClient(app)
    created_ids: list[str] = []
    admin_hdr = _admin_headers(client)

    try:
        # 1. Validation failures return 422
        bad_pw_match = _register_payload(role="operator", confirm_password="Different-Password-9!")
        assert client.post("/api/auth/register", json=bad_pw_match).status_code == 422

        missing_designation = _register_payload(role="viewer", designation=" ")
        assert client.post("/api/auth/register", json=missing_designation).status_code == 422

        missing_location = _register_payload(role="viewer", work_location=" ")
        assert client.post("/api/auth/register", json=missing_location).status_code == 422

        # 2. Register Operator & Viewer directly (only designation + work_location required)
        op_payload = _register_payload(role="operator", work_location="PLANT-1")
        op_res = client.post("/api/auth/register", json=op_payload)
        assert op_res.status_code == 201, op_res.text
        op_id = op_res.json()["user"]["id"]
        created_ids.append(op_id)

        # Duplicate email rejected with 409; optional employee_id still enforces uniqueness when supplied
        dup_email = _register_payload(role="viewer", email=op_payload["email"])
        assert client.post("/api/auth/register", json=dup_email).status_code == 409
        emp_id = f"EMP-{uuid.uuid4().hex[:6].upper()}"
        vw_payload = _register_payload(role="viewer", employee_id=emp_id)
        vw_res = client.post("/api/auth/register", json=vw_payload)
        assert vw_res.status_code == 201, vw_res.text
        vw_id = vw_res.json()["user"]["id"]
        created_ids.append(vw_id)
        dup_emp = _register_payload(role="viewer", employee_id=emp_id)
        assert client.post("/api/auth/register", json=dup_emp).status_code == 409

        # 3. Immediate login + RBAC checks
        op_hdr = {"Authorization": f"Bearer {bearer_token(client, op_payload['email'], STRONG_PW)}"}
        vw_hdr = {"Authorization": f"Bearer {bearer_token(client, vw_payload['email'], STRONG_PW)}"}

        # Anonymous requests blocked
        anon = TestClient(app)
        assert anon.get("/api/auth/profile").status_code == 401
        assert anon.get("/api/users/directory").status_code == 401

        # Operator allowed operational reads, blocked from Admin endpoints
        assert client.get("/api/part-units", headers=op_hdr).status_code == 200
        assert client.get("/api/users/directory", headers=op_hdr).status_code == 403
        assert client.put("/api/settings/company", headers=op_hdr, json={"value": {"name": "Blocked"}}).status_code == 403

        # Viewer allowed read-only endpoints, blocked from mutations and user management
        assert client.get("/api/part-units", headers=vw_hdr).status_code == 200
        assert client.get("/api/users/directory", headers=vw_hdr).status_code == 403
        assert client.post("/api/parts", headers=vw_hdr, json={"name": "Nope"}).status_code == 403

        # Profile GET / PUT works; attempting role escalation returns 422
        prof = client.get("/api/auth/profile", headers=op_hdr)
        assert prof.status_code == 200
        assert "registration_request" not in prof.json()
        assert prof.json()["user"]["designation"] == op_payload["designation"]
        assert prof.json()["user"]["work_location"] == op_payload["work_location"]

        upd = client.put("/api/auth/profile", headers=op_hdr, json={"designation": "Lead Floor Engineer"})
        assert upd.status_code == 200
        assert upd.json()["designation"] == "Lead Floor Engineer"

        escalate = client.put("/api/auth/profile", headers=op_hdr, json={"role": "admin"})
        assert escalate.status_code == 422

        # 4. Suspend blocks login with ACCOUNT_SUSPENDED; reactivate restores login
        assert client.post(f"/api/users/{vw_id}/suspend", headers=admin_hdr).status_code == 200
        blocked_login = client.post("/api/auth/login", json={"username": vw_payload["email"], "password": STRONG_PW})
        assert blocked_login.status_code == 401
        assert blocked_login.json()["detail"]["code"] == "ACCOUNT_SUSPENDED"

        assert client.post(f"/api/users/{vw_id}/activate", headers=admin_hdr).status_code == 200
        restored_login = client.post("/api/auth/login", json={"username": vw_payload["email"], "password": STRONG_PW})
        assert restored_login.status_code == 200

        # 5. Activity logs capture direct registration and lifecycle events
        logs_resp = client.get("/api/users/activity-logs", headers=admin_hdr)
        assert logs_resp.status_code == 200
        actions = {row["action"] for row in logs_resp.json()["items"]}
        assert "REGISTER" in actions
        assert "SUSPEND_USER" in actions
        assert "ACTIVATE_USER" in actions
    finally:
        _cleanup_test_users(created_ids)
