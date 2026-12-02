import pytest
import uuid
import datetime
from app.models import ScanEvent, AuditLog
from app.database import SessionLocal
from app.seed import seed_database

@pytest.fixture(scope="module", autouse=True)
def setup_db():
    seed_database()

def test_scan_events_append_only():
    db = SessionLocal()
    
    # 1. Insert an event
    cid = str(uuid.uuid4())
    event = ScanEvent(
        client_event_id=cid,
        part_id="PRT-2026-000001",
        user_id="USR-OP-01",
        action="Scan",
        timestamp=datetime.datetime.utcnow(),
        location="PLANT-1",
        device="phone",
        signature_verified=True
    )
    db.add(event)
    db.commit()
    db.refresh(event)

    # 2. Attempt UPDATE -> MUST FAIL
    with pytest.raises(Exception) as exc_info:
        event.notes = "Tampered notes update"
        db.commit()
    db.rollback()
    assert "append-only" in str(exc_info.value).lower() or "forbidden" in str(exc_info.value).lower()

    # 3. Attempt DELETE -> MUST FAIL
    ev_to_delete = db.query(ScanEvent).filter(ScanEvent.client_event_id == cid).first()
    with pytest.raises(Exception) as exc_info_del:
        db.delete(ev_to_delete)
        db.commit()
    db.rollback()
    assert "append-only" in str(exc_info_del.value).lower() or "forbidden" in str(exc_info_del.value).lower()

    db.close()

def test_audit_log_append_only():
    db = SessionLocal()
    
    # 1. Insert audit record
    audit_entry = AuditLog(
        actor="USR-ADMIN-01",
        action="TEST_ACTION",
        entity="Part",
        entity_id="PRT-TEST",
        timestamp=datetime.datetime.utcnow()
    )
    db.add(audit_entry)
    db.commit()
    db.refresh(audit_entry)

    # 2. Attempt UPDATE -> MUST FAIL
    with pytest.raises(Exception) as exc_info:
        audit_entry.action = "MODIFIED_ACTION"
        db.commit()
    db.rollback()
    assert "append-only" in str(exc_info.value).lower() or "forbidden" in str(exc_info.value).lower()

    # 3. Attempt DELETE -> MUST FAIL
    with pytest.raises(Exception) as exc_info_del:
        db.delete(audit_entry)
        db.commit()
    db.rollback()
    assert "append-only" in str(exc_info_del.value).lower() or "forbidden" in str(exc_info_del.value).lower()

    db.close()
