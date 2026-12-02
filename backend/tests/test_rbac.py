import pytest
import uuid
from fastapi.testclient import TestClient
from app.main import app
from app.seed import seed_database

client = TestClient(app)

@pytest.fixture(scope="module", autouse=True)
def setup_db():
    seed_database()

def get_tokens():
    r_admin = client.post("/api/auth/login", json={"username": "admin", "password": "Admin@123"})
    r_viewer = client.post("/api/auth/login", json={"username": "viewer", "password": "Viewer@123"})
    r_operator = client.post("/api/auth/login", json={"username": "operator1", "password": "1234"})
    
    assert r_admin.status_code == 200
    assert r_viewer.status_code == 200
    assert r_operator.status_code == 200
    
    return {
        "admin": r_admin.json()["access_token"],
        "viewer": r_viewer.json()["access_token"],
        "operator": r_operator.json()["access_token"]
    }

def test_operator_blocked_from_admin_endpoints():
    tokens = get_tokens()
    op_header = {"Authorization": f"Bearer {tokens['operator']}"}

    # Operator accessing parts creation -> 403 Forbidden
    r1 = client.post("/api/parts", headers=op_header, json={
        "part_number": "TEST-1",
        "name": "Test Part",
        "material": "Steel",
        "lot": "L-1",
        "serial": "SN-1",
        "origin_location": "PLANT-1",
        "manufactured_on": "20261120"
    })
    assert r1.status_code == 403, f"Expected 403, got {r1.status_code}: {r1.text}"

    # Operator accessing user management -> 403 Forbidden
    r2 = client.get("/api/users", headers=op_header)
    assert r2.status_code == 403

    # Operator creating shipment -> 403 Forbidden
    r3 = client.post("/api/shipments", headers=op_header, json={
        "from_location": "PLANT-1",
        "to_location": "WH-CENTRAL",
        "part_ids": []
    })
    assert r3.status_code == 403

def test_viewer_blocked_from_writes():
    tokens = get_tokens()
    viewer_header = {"Authorization": f"Bearer {tokens['viewer']}"}

    # Viewer CAN read parts
    r_read = client.get("/api/parts", headers=viewer_header)
    assert r_read.status_code == 200

    # Viewer CAN read dashboard summary
    r_dash = client.get("/api/reports/dashboard-summary", headers=viewer_header)
    assert r_dash.status_code == 200

    # Viewer CANNOT create parts -> 403
    r_create = client.post("/api/parts", headers=viewer_header, json={
        "part_number": "TEST-VIEWER",
        "name": "Viewer Part",
        "material": "Steel",
        "lot": "L-1",
        "serial": "SN-1",
        "origin_location": "PLANT-1",
        "manufactured_on": "20261120"
    })
    assert r_create.status_code == 403

    # Viewer CANNOT update parts -> 403
    r_update = client.put("/api/parts/PRT-2026-000001", headers=viewer_header, json={
        "name": "Tampered Name"
    })
    assert r_update.status_code == 403

def test_admin_allowed_full_access():
    tokens = get_tokens()
    admin_header = {"Authorization": f"Bearer {tokens['admin']}"}

    unique_id = f"PRT-TEST-{uuid.uuid4().hex[:6].upper()}"
    r = client.post("/api/parts", headers=admin_header, json={
        "id": unique_id,
        "part_number": "ADM-001",
        "name": "Admin Registered Shaft",
        "material": "EN8",
        "lot": "L-TEST",
        "serial": "SN-TEST",
        "origin_location": "PLANT-1",
        "manufactured_on": "20261120"
    })
    assert r.status_code == 200
    assert r.json()["id"] == unique_id
    assert r.json()["qr_payload"].startswith("PT1|")
