"""Security tests: authentication, brute-force protection and session handling.

Every test uses its own freshly created account (unique username) so that lockouts, password
changes and revocations cannot affect other tests.
"""
import datetime

import pytest
from fastapi.testclient import TestClient
import jwt

from app.auth import create_access_token, hash_password
from app.config import settings
from app.database import SessionLocal
from app.main import app
from app.models import User
from app.security.passwords import password_violations
from tests.fixtures import TEST_PASSWORDS, bearer_token, csrf_headers

STRONG = "Qx7!vR2x#Lm9-Track"
OTHER_STRONG = "Zz4@nT8w&Kp3-Trace"
UNIQUE = 0


def _unique(prefix: str) -> str:
    global UNIQUE
    UNIQUE += 1
    return f"{prefix}{datetime.datetime.utcnow().strftime('%H%M%S')}{UNIQUE:03d}"


def _admin_headers(client):
    return {"Authorization": f"Bearer {bearer_token(client, 'admin')}"}


def _new_account(client, role="staff", locations=("PLANT-1",), password=STRONG):
    """Create an account through the admin API and complete its mandatory password change."""
    admin = _admin_headers(client)
    username = _unique("sec")
    response = client.post("/api/users", headers=admin, json={
        "name": f"Security Test {UNIQUE}", "username": username, "role": role,
        "assigned_locations": list(locations), "password": password, "active": True,
    })
    assert response.status_code == 201, response.text
    own = TestClient(app)
    login = own.post("/api/auth/login", json={"username": username, "password": password})
    assert login.status_code == 200 and login.json()["must_change_password"] is True
    changed = own.post("/api/auth/change-password", headers={"Authorization": f"Bearer {own.cookies.get('tracker_session')}"},
                       json={"current_password": password, "new_password": OTHER_STRONG})
    assert changed.status_code == 200, changed.text
    return username, OTHER_STRONG, response.json()["id"]


# ── Password policy ─────────────────────────────────────────────────
def test_password_policy_rejects_weak_passwords():
    assert password_violations("Admin@123", username="admin")            # shipped default
    assert password_violations("Password1!")                              # common
    assert password_violations("short1!A")                                # too short
    assert password_violations("lowercaseonly")                            # a single character class
    assert password_violations("123456789012")                            # digits only
    assert password_violations("Tracker-Chief-Chief", username="chief")  # contains username
    assert password_violations("has space123!A")                          # whitespace
    assert password_violations("A1!" + "é" * 35)                          # over 72 bytes
    assert password_violations("") == ["A password is required."]
    assert password_violations(STRONG) == []


def test_admin_cannot_create_user_with_weak_password():
    client = TestClient(app)
    admin = _admin_headers(client)
    response = client.post("/api/users", headers=admin, json={
        "name": "Weak PW", "username": _unique("weak"), "role": "staff",
        "assigned_locations": ["PLANT-1"], "password": "1234",
    })
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "PASSWORD_POLICY"
    assert "1234" not in response.text


# ── Login ────────────────────────────────────────────────────────────
def test_login_sets_httponly_cookie_and_never_returns_token_in_body():
    client = TestClient(app)
    response = client.post("/api/auth/login", json={"username": "admin", "password": TEST_PASSWORDS["admin"]})
    assert response.status_code == 200
    body = response.json()
    assert "access_token" not in body and "token" not in body
    session_cookie = next(c for c in response.headers.get_list("set-cookie") if c.startswith("tracker_session="))
    assert "httponly" in session_cookie.lower()
    assert "samesite=lax" in session_cookie.lower()
    assert "path=/" in session_cookie.lower()
    # Over plain HTTP the Secure flag is not set; it is added automatically on HTTPS.
    assert ("secure" in session_cookie.lower()) is (settings.COOKIE_SECURE is True)


def test_unknown_user_and_wrong_password_are_indistinguishable():
    client = TestClient(app)
    unknown = client.post("/api/auth/login", json={"username": "no-such-user-zz", "password": "Wrong-Pass-123!"})
    wrong = client.post("/api/auth/login", json={"username": "admin", "password": "Wrong-Pass-123!"})
    assert unknown.status_code == wrong.status_code == 401
    assert unknown.json() == wrong.json()
    assert "tracker_session" not in unknown.cookies and "tracker_session" not in wrong.cookies
    assert "admin" not in wrong.text


def test_validation_error_never_echoes_submitted_password():
    client = TestClient(app)
    secret = "Sup3r$ecret-Value-9"
    response = client.post("/api/auth/login", json={"username": "u" * 500, "password": secret})
    assert response.status_code == 422
    assert secret not in response.text
    response = client.post("/api/auth/login", json={"username": "admin", "password": "x", "role": "admin"})
    assert response.status_code == 422  # unknown field rejected


def test_common_password_forces_a_password_change_without_locking_the_user_out():
    """An existing account still using a shipped default password may sign in, but cannot do
    anything else until it chooses a new password."""
    username = _unique("legacy")
    db = SessionLocal()
    try:
        db.add(User(id=_unique("USR-LEG-"), name="Legacy Account", username=username,
                    password_hash=hash_password("Admin@123"), role="staff",
                    assigned_locations=["PLANT-1"], active=True))
        db.commit()
    finally:
        db.close()

    client = TestClient(app)
    login = client.post("/api/auth/login", json={"username": username, "password": "Admin@123"})
    assert login.status_code == 200 and login.json()["must_change_password"] is True
    blocked = client.get("/api/stock-movements")
    assert blocked.status_code == 403 and blocked.json()["detail"] == "PASSWORD_CHANGE_REQUIRED"
    me = client.get("/api/auth/me")
    assert me.status_code == 200 and me.json()["must_change_password"] is True

    changed = client.post("/api/auth/change-password", headers=csrf_headers(client),
                           json={"current_password": "Admin@123", "new_password": OTHER_STRONG})
    assert changed.status_code == 200, changed.text
    assert client.get("/api/stock-movements").status_code == 200
    again = client.post("/api/auth/login", json={"username": username, "password": "Admin@123"})
    assert again.status_code == 401  # the default password no longer works


def test_login_rate_limit_per_client_address():
    client = TestClient(app, client=("203.0.113.7", 12345))
    original = settings.LOGIN_RATE_LIMIT_PER_MINUTE
    settings.LOGIN_RATE_LIMIT_PER_MINUTE = 3
    try:
        for _ in range(3):
            assert client.post("/api/auth/login", json={"username": "admin", "password": "wrong-pass-1"}).status_code == 401
        limited = client.post("/api/auth/login", json={"username": "admin", "password": TEST_PASSWORDS["admin"]})
        assert limited.status_code == 429
        assert int(limited.headers["Retry-After"]) >= 1
    finally:
        settings.LOGIN_RATE_LIMIT_PER_MINUTE = original


def test_account_lockout_after_repeated_failures_and_admin_unlock():
    client = TestClient(app, client=("203.0.113.8", 12345))
    username, password, user_id = _new_account(client)
    # Take the administrator token now: with the threshold lowered, the failed attempts that
    # earlier tests made against the admin account would otherwise lock it out too.
    admin = _admin_headers(client)
    original = settings.LOGIN_MAX_FAILURES
    settings.LOGIN_MAX_FAILURES = 3
    try:
        for attempt in range(3):
            failed = client.post("/api/auth/login", json={"username": username, "password": "not-the-password-1"})
            assert failed.status_code == 401
        locked = client.post("/api/auth/login", json={"username": username, "password": password})
        assert locked.status_code == 429
        assert "Retry-After" in locked.headers
        # The correct password is refused while locked as well.
        assert client.post("/api/auth/login", json={"username": username, "password": password}).status_code == 429

        unlocked = client.post(f"/api/users/{user_id}/unlock", headers=admin)
        assert unlocked.status_code == 200
        ok = client.post("/api/auth/login", json={"username": username, "password": password})
        assert ok.status_code == 200
    finally:
        settings.LOGIN_MAX_FAILURES = original


def test_network_wide_login_throttle():
    client = TestClient(app, client=("203.0.113.9", 12345))
    original = settings.LOGIN_IP_MAX_FAILURES
    settings.LOGIN_IP_MAX_FAILURES = 3
    try:
        for _ in range(3):
            client.post("/api/auth/login", json={"username": _unique("nobody"), "password": "wrong-pass-1"})
        blocked = client.post("/api/auth/login", json={"username": "admin", "password": TEST_PASSWORDS["admin"]})
        assert blocked.status_code == 429
    finally:
        settings.LOGIN_IP_MAX_FAILURES = original


def test_forgot_password_is_enumeration_safe():
    client = TestClient(app)
    known = client.post("/api/auth/forgot-password", json={"username": "admin"})
    unknown = client.post("/api/auth/forgot-password", json={"username": "definitely-not-a-user"})
    assert known.status_code == unknown.status_code == 202
    assert known.json() == unknown.json()


def test_password_reset_token_is_single_use_and_revokes_sessions():
    client = TestClient(app)
    username, password, user_id = _new_account(client)

    # An existing session...
    existing = TestClient(app)
    assert existing.post("/api/auth/login", json={"username": username, "password": password}).status_code == 200
    existing_token = existing.cookies.get("tracker_session")

    issued = client.post(f"/api/users/{user_id}/password-reset", headers=_admin_headers(client))
    assert issued.status_code == 201, issued.text
    token = issued.json()["reset_token"]
    assert isinstance(token, str) and len(token) >= 32
    # Only a hash of the token is ever stored; the clear value exists solely in this response.
    db = SessionLocal()
    try:
        from app.models import PasswordReset
        from app.security.auth_guard import hash_reset_token
        stored = db.query(PasswordReset).filter(PasswordReset.user_id == user_id).first()
        assert stored.token_hash == hash_reset_token(token) and stored.token_hash != token
    finally:
        db.close()

    weak = client.post("/api/auth/reset-password", json={"token": token, "new_password": "weak"})
    assert weak.status_code == 422
    fresh = "Nw5%hJ2k&Ws8-Reset"
    done = client.post("/api/auth/reset-password", json={"token": token, "new_password": fresh})
    assert done.status_code == 200, done.text
    reused = client.post("/api/auth/reset-password", json={"token": token, "new_password": OTHER_STRONG})
    assert reused.status_code == 400

    # Old password and old sessions no longer work.
    assert client.post("/api/auth/login", json={"username": username, "password": password}).status_code == 401
    assert existing.get("/api/auth/me", headers={"Authorization": f"Bearer {existing_token}"}).status_code == 401
    assert client.post("/api/auth/login", json={"username": username, "password": fresh}).status_code == 200


# ── Sessions ─────────────────────────────────────────────────────────
def test_tokens_must_be_signed_issued_recently_and_current():
    client = TestClient(app)
    good = bearer_token(client, "admin")
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {good}"}).status_code == 200

    now = datetime.datetime.now(datetime.timezone.utc)
    base = {"sub": "admin", "id": "USR-ADMIN-01", "role": "admin", "ver": 0, "jti": "x" * 16, "iat": now}
    forged = jwt.encode({**base, "exp": now + datetime.timedelta(minutes=5)}, "another-signing-key-not-the-real-one", algorithm="HS256")
    expired = jwt.encode({**base, "exp": now - datetime.timedelta(minutes=5)}, settings.SECRET_KEY, algorithm="HS256")
    stale_version = jwt.encode({**base, "ver": 99, "exp": now + datetime.timedelta(minutes=5)}, settings.SECRET_KEY, algorithm="HS256")
    unsigned = jwt.encode({**base, "exp": now + datetime.timedelta(minutes=5)}, settings.SECRET_KEY, algorithm="HS512")
    no_version = jwt.encode({k: v for k, v in base.items() if k != "ver"} | {"exp": now + datetime.timedelta(minutes=5)},
                            settings.SECRET_KEY, algorithm="HS256")
    for token in (forged, expired, stale_version, unsigned, no_version, "abc.def.ghi", ""):
        response = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
        assert response.status_code == 401, token
        assert "WWW-Authenticate" in response.headers


def test_logout_revokes_only_the_current_token():
    first, second = TestClient(app), TestClient(app)
    for c in (first, second):
        assert c.post("/api/auth/login", json={"username": "viewer", "password": TEST_PASSWORDS["viewer"]}).status_code == 200
    first_token, second_token = first.cookies.get("tracker_session"), second.cookies.get("tracker_session")

    assert first.post("/api/auth/logout", headers=csrf_headers(first)).status_code == 200
    assert "tracker_session" not in first.cookies
    assert first.get("/api/auth/me", headers={"Authorization": f"Bearer {first_token}"}).status_code == 401
    assert second.get("/api/auth/me", headers={"Authorization": f"Bearer {second_token}"}).status_code == 200


def test_password_change_revokes_every_other_session():
    username, password, _ = _new_account(TestClient(app))
    changer, other = TestClient(app), TestClient(app)
    for c in (changer, other):
        assert c.post("/api/auth/login", json={"username": username, "password": password}).status_code == 200
    other_token = other.cookies.get("tracker_session")

    wrong = changer.post("/api/auth/change-password", headers=csrf_headers(changer),
                         json={"current_password": "not-my-password-1", "new_password": STRONG})
    assert wrong.status_code == 400
    same = changer.post("/api/auth/change-password", headers=csrf_headers(changer),
                        json={"current_password": password, "new_password": password})
    assert same.status_code == 400

    changed = changer.post("/api/auth/change-password", headers=csrf_headers(changer),
                           json={"current_password": password, "new_password": STRONG})
    assert changed.status_code == 200, changed.text
    assert changer.get("/api/auth/me").status_code == 200          # the current session continues
    assert other.get("/api/auth/me").status_code == 401           # other sessions are gone
    assert other.get("/api/auth/me", headers={"Authorization": f"Bearer {other_token}"}).status_code == 401


def test_deactivating_an_account_ends_its_sessions_immediately():
    client = TestClient(app)
    username, password, user_id = _new_account(client)
    member = TestClient(app)
    assert member.post("/api/auth/login", json={"username": username, "password": password}).status_code == 200
    member_token = member.cookies.get("tracker_session")
    assert member.get("/api/stock-movements").status_code == 200

    assert client.put(f"/api/users/{user_id}", headers=_admin_headers(client), json={"active": False}).status_code == 200
    assert member.get("/api/auth/me", headers={"Authorization": f"Bearer {member_token}"}).status_code == 401
    assert member.post("/api/auth/login", json={"username": username, "password": password}).status_code == 401


# ── CSRF and origin protection ───────────────────────────────────────
def test_cookie_authenticated_mutations_require_csrf_token():
    client = TestClient(app)
    assert client.post("/api/auth/login", json={"username": "admin", "password": TEST_PASSWORDS["admin"]}).status_code == 200
    payload = {"name": "X", "username": _unique("csrf"), "role": "staff", "assigned_locations": ["PLANT-1"], "password": STRONG}

    assert client.post("/api/users", json=payload).status_code == 403
    wrong = client.post("/api/users", json=payload, headers={"X-CSRF-Token": "not-the-cookie-value"})
    assert wrong.status_code == 403
    ok = client.post("/api/users", json=payload, headers=csrf_headers(client))
    assert ok.status_code == 201, ok.text


def test_bearer_requests_are_not_subject_to_csrf():
    client = TestClient(app)
    client.post("/api/auth/login", json={"username": "admin", "password": TEST_PASSWORDS["admin"]})  # leaves cookies in the jar
    response = client.post("/api/users", headers={"Authorization": f"Bearer {bearer_token(client, 'admin')}"}, json={
        "name": "X", "username": _unique("bearer"), "role": "staff", "assigned_locations": ["PLANT-1"], "password": STRONG,
    })
    assert response.status_code == 201, response.text


def test_untrusted_origin_is_rejected_even_with_valid_csrf_token():
    client = TestClient(app)
    client.post("/api/auth/login", json={"username": "admin", "password": TEST_PASSWORDS["admin"]})
    headers = {**csrf_headers(client), "Origin": "https://attacker.example"}
    response = client.post("/api/auth/logout", headers=headers)
    assert response.status_code == 403
    same_origin = client.post("/api/auth/logout", headers={**csrf_headers(client), "Origin": "http://testserver"})
    assert same_origin.status_code == 200


# ── Realtime socket ───────────────────────────────────────────────────
def test_websocket_requires_an_authenticated_session():
    from starlette.websockets import WebSocketDisconnect

    anonymous = TestClient(app)
    with pytest.raises(WebSocketDisconnect):
        with anonymous.websocket_connect("/api/ws"):
            pass

    member = TestClient(app)
    member.post("/api/auth/login", json={"username": "viewer", "password": TEST_PASSWORDS["viewer"]})
    with member.websocket_connect("/api/ws") as socket:
        # A lifecycle change on any unit is broadcast to authenticated sockets.
        admin = TestClient(app)
        admin.post("/api/part-units/PRT-2026-000001/lifecycle",
                   headers={"Authorization": f"Bearer {bearer_token(admin, 'admin')}"},
                   json={"action": "inspect", "inspection_result": "Passed", "new_status": "In Stock"})
        import json
        message = json.loads(socket.receive_text())
        assert message["type"] == "stock_movement"
