from tests.fixtures import TEST_PASSWORDS as P
import pytest
import uuid
from fastapi.testclient import TestClient
from app.main import app
from app.seed import seed_database
from app.models import ScanEvent
from app.database import SessionLocal

client = TestClient(app)

@pytest.fixture(scope="module", autouse=True)
def setup_db():
    seed_database()

def test_idempotent_offline_sync():
    r_op = client.post("/api/auth/login", json={"username": "operator1", "password": P["operator1"]})
    token = r_op.cookies.get("tracker_session")
    header = {"Authorization": f"Bearer {token}"}

    client_event_id = str(uuid.uuid4())
    part_id = "PRT-2026-000001"

    payload = {
        "client_event_id": client_event_id,
        "part_id": part_id,
        "action": "Scan",
        "location": "PLANT-1",
        "device": "phone",
        "offline_flag": True,
        "notes": "Offline scanned event"
    }

    # First attempt: successfully records
    r1 = client.post("/api/scans/record", headers=header, json=payload)
    assert r1.status_code == 200
    assert r1.json()["status"] == "success"
    first_event_id = r1.json()["event_id"]

    # Second attempt with the SAME client_event_id (retry / re-sync)
    r2 = client.post("/api/scans/record", headers=header, json=payload)
    assert r2.status_code == 200
    assert r2.json()["status"] == "already_recorded"
    assert r2.json()["event_id"] == first_event_id

    # Verify database has exactly 1 scan_event with this client_event_id
    db = SessionLocal()
    count = db.query(ScanEvent).filter(ScanEvent.client_event_id == client_event_id).count()
    db.close()
    assert count == 1, f"Expected exactly 1 record, got {count}"
