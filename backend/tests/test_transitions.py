import pytest
import uuid
from fastapi.testclient import TestClient
from app.main import app
from app.seed import seed_database
from app.models import Part, PartStatus, QualityStatus
from app.database import SessionLocal

client = TestClient(app)

@pytest.fixture(scope="module", autouse=True)
def setup_db():
    seed_database()

def get_tokens():
    r_admin = client.post("/api/auth/login", json={"username": "admin", "password": "Admin@123"})
    r_op1 = client.post("/api/auth/login", json={"username": "operator1", "password": "1234"})
    r_op2 = client.post("/api/auth/login", json={"username": "operator2", "password": "5678"})
    return {
        "admin": r_admin.json()["access_token"],
        "op1": r_op1.json()["access_token"],
        "op2": r_op2.json()["access_token"]
    }

def test_cannot_receive_undispatched_part():
    tokens = get_tokens()
    op1_header = {"Authorization": f"Bearer {tokens['op1']}"}
    admin_header = {"Authorization": f"Bearer {tokens['admin']}"}

    # Create new part in Registered state
    pid = f"PRT-TRANS-{uuid.uuid4().hex[:6].upper()}"
    client.post("/api/parts", headers=admin_header, json={
        "id": pid,
        "part_number": "TR-100",
        "name": "Transition Test Part",
        "material": "Steel",
        "lot": "L-1",
        "serial": "SN-1",
        "origin_location": "PLANT-1",
        "manufactured_on": "20261120"
    })

    # Attempt to receive directly without dispatching -> Expect 400 Bad Request
    r = client.post("/api/scans/record", headers=op1_header, json={
        "client_event_id": str(uuid.uuid4()),
        "part_id": pid,
        "action": "Receive",
        "location": "PLANT-1"
    })
    assert r.status_code == 400
    assert "must be Dispatched or In Transit" in r.json()["detail"]

def test_cannot_dispatch_rejected_part():
    tokens = get_tokens()
    op1_header = {"Authorization": f"Bearer {tokens['op1']}"}
    admin_header = {"Authorization": f"Bearer {tokens['admin']}"}

    pid = f"PRT-REJ-{uuid.uuid4().hex[:6].upper()}"
    client.post("/api/parts", headers=admin_header, json={
        "id": pid,
        "part_number": "TR-200",
        "name": "Rejected Part",
        "material": "Steel",
        "lot": "L-1",
        "serial": "SN-1",
        "origin_location": "PLANT-1",
        "manufactured_on": "20261120"
    })
    
    # Mark part as rejected via DB
    db = SessionLocal()
    p = db.query(Part).filter(Part.id == pid).first()
    p.status = PartStatus.REJECTED.value
    p.quality_status = QualityStatus.REJECTED.value
    db.commit()
    db.close()

    # Attempt to dispatch rejected part -> Expect 400 Bad Request
    r = client.post("/api/scans/record", headers=op1_header, json={
        "client_event_id": str(uuid.uuid4()),
        "part_id": pid,
        "action": "Dispatch",
        "location": "PLANT-1",
        "destination": "WH-CENTRAL"
    })
    assert r.status_code == 400
    assert "Cannot dispatch rejected part" in r.json()["detail"]

def test_valid_dispatch_and_receive_flow():
    tokens = get_tokens()
    op1_header = {"Authorization": f"Bearer {tokens['op1']}"} # Assigned to PLANT-1
    op2_header = {"Authorization": f"Bearer {tokens['op2']}"} # Assigned to WH-CENTRAL
    admin_header = {"Authorization": f"Bearer {tokens['admin']}"}

    pid = f"PRT-FLOW-{uuid.uuid4().hex[:6].upper()}"
    client.post("/api/parts", headers=admin_header, json={
        "id": pid,
        "part_number": "TR-300",
        "name": "Flow Part",
        "material": "Alloy",
        "lot": "L-FLOW",
        "serial": "SN-FLOW",
        "origin_location": "PLANT-1",
        "manufactured_on": "20261120"
    })

    # 1. Operator 1 at PLANT-1 dispatches part to WH-CENTRAL
    r_disp = client.post("/api/scans/record", headers=op1_header, json={
        "client_event_id": str(uuid.uuid4()),
        "part_id": pid,
        "action": "Dispatch",
        "location": "PLANT-1",
        "destination": "WH-CENTRAL",
        "vehicle_number": "MH-12-AB-1234"
    })
    assert r_disp.status_code == 200
    assert r_disp.json()["part_status"] == "Dispatched"

    # 2. Operator 2 at WH-CENTRAL receives part
    r_rec = client.post("/api/scans/record", headers=op2_header, json={
        "client_event_id": str(uuid.uuid4()),
        "part_id": pid,
        "action": "Receive",
        "location": "WH-CENTRAL",
        "condition": "OK"
    })
    assert r_rec.status_code == 200
    assert r_rec.json()["part_status"] == "Received"

    # 3. Operator 2 inspects part and passes
    r_insp = client.post("/api/scans/record", headers=op2_header, json={
        "client_event_id": str(uuid.uuid4()),
        "part_id": pid,
        "action": "Inspect",
        "location": "WH-CENTRAL",
        "inspection_result": "Passed",
        "notes": "All checks OK"
    })
    assert r_insp.status_code == 200
    assert r_insp.json()["part_status"] == "Inspected"
    assert r_insp.json()["quality_status"] == "Passed"
