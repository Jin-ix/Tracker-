"""Security tests: UID, QR and business-transaction integrity.

Concurrency tests run genuinely parallel requests against the same record and then assert
the final database state, not just the response codes.
"""
import uuid
from concurrent.futures import ThreadPoolExecutor

from fastapi.testclient import TestClient

from app.config import settings
from app.database import SessionLocal
from app.main import app
from app.models import Alert, InwardDCItem, InwardUnitReceipt, OutwardUnitAllocation, OutwardDCItem, PartUnit, SecurityLog
from app.qr_payload import build_secure_qr_payload, generate_qr_token
from tests.fixtures import bearer_token

STRONG = "Qx7!vR2x#Lm9-Track"


def _staff(username="operator1"):
    client = TestClient(app)
    return client, {"Authorization": f"Bearer {bearer_token(client, username)}"}


def _admin():
    client = TestClient(app)
    return client, {"Authorization": f"Bearer {bearer_token(client, 'admin')}"}


def _register(headers, serial=None):
    response = TestClient(app).post("/api/part-units/register", headers=headers, json={
        "current_location_id": "PLANT-1", "serial_number": serial or f"SN-{uuid.uuid4().hex[:10]}",
        "part_number": "SH-4521", "part_name": "Drive Shaft Splined", "quantity": 1,
        "supplier_id": "BP-STEELCRAFT",  # creates the source inward DC and receipt
    })
    assert response.status_code == 201, response.text
    return response.json()["uid"]


def _dispatch(uid):
    client = TestClient(app)
    headers = {"Authorization": f"Bearer {bearer_token(client, 'operator1')}"}
    response = client.post(f"/api/part-units/{uid}/dispatch", headers=headers, json={
        "quantity": 1, "destination_party_id": "BP-APEX", "purpose": "Concurrency test",
    })
    return response.status_code


def _open_allocations(uid):
    db = SessionLocal()
    try:
        unit = db.query(PartUnit).filter(PartUnit.uid == uid).first()
        return [a for a in unit.allocations if a.status != "Cancelled"]
    finally:
        db.close()


def test_a_unit_cannot_be_dispatched_twice():
    _, headers = _staff()
    uid = _register(headers)
    assert _dispatch(uid) == 201
    second = _dispatch(uid)
    assert second in (400, 409)
    assert len(_open_allocations(uid)) == 1


def test_concurrent_dispatch_requests_reserve_the_unit_only_once():
    _, headers = _staff()
    uid = _register(headers)
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: _dispatch(uid), range(2)))
    assert results.count(201) == 1, results
    assert all(code in (400, 409) for code in results if code != 201), results
    allocations = _open_allocations(uid)
    assert len(allocations) == 1
    assert sum(max(0, a.quantity_dispatched - a.quantity_returned) for a in allocations) == 1


def test_dispatch_is_refused_for_unavailable_quantities_and_statuses():
    _, headers = _staff()
    uid = _register(headers)
    too_many = TestClient(app).post(f"/api/part-units/{uid}/dispatch", headers=headers, json={"quantity": 5})
    assert too_many.status_code == 400
    zero = TestClient(app).post(f"/api/part-units/{uid}/dispatch", headers=headers, json={"quantity": 0})
    assert zero.status_code == 422
    TestClient(app).post(f"/api/part-units/{uid}/lifecycle", headers=headers,
                         json={"action": "status_change", "new_status": "Quarantined"})
    quarantined = _dispatch(uid)
    assert quarantined == 400
    assert _open_allocations(uid) == []


def test_scan_record_cannot_dispatch_the_same_unit_twice():
    _, headers = _staff()
    uid = _register(headers)
    payload = {"client_event_id": str(uuid.uuid4()), "part_id": uid, "action": "Dispatch",
               "location": "PLANT-1", "destination": "WH-CENTRAL"}
    client = TestClient(app)
    assert client.post("/api/scans/record", headers=headers, json=payload).status_code == 200
    duplicate = client.post("/api/scans/record", headers=headers, json={**payload, "client_event_id": str(uuid.uuid4())})
    assert duplicate.status_code in (400, 409)


def test_allocation_through_outward_dc_is_atomic():
    client = TestClient(app)
    _, headers = _staff()
    uid = _register(headers)
    db = SessionLocal()
    try:
        receipt_id = db.query(InwardUnitReceipt).filter(InwardUnitReceipt.part_unit_id == uid).first().id
    finally:
        db.close()

    created = client.post("/api/outward-dcs", headers=headers, json={
        "vendor_id": "BP-APEX", "from_location_id": "PLANT-1", "purpose": "Atomic allocation test",
        "items": [{"catalog_id": "CAT-SH-4521", "requested_quantity": 1}],
    })
    assert created.status_code == 201, created.text
    dc_id = created.json()["id"]
    db = SessionLocal()
    try:
        item_id = db.query(OutwardDCItem).filter(OutwardDCItem.outward_dc_id == dc_id).first().id
    finally:
        db.close()

    def allocate(_):
        c = TestClient(app)
        h = {"Authorization": f"Bearer {bearer_token(c, 'operator1')}"}
        return c.post(f"/api/outward-dcs/{dc_id}/allocations", headers=h, json={
            "outward_dc_item_id": item_id, "part_unit_id": uid, "inward_unit_receipt_id": receipt_id,
        }).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(allocate, range(2)))
    assert results.count(201) == 1, results
    db = SessionLocal()
    try:
        allocations = db.query(OutwardUnitAllocation).filter(OutwardUnitAllocation.part_unit_id == uid).count()
        receipt = db.query(InwardUnitReceipt).filter(InwardUnitReceipt.id == receipt_id).first()
        assert allocations == 1
        assert receipt.is_dispatched is True
    finally:
        db.close()


def test_inward_line_cannot_be_over_received_concurrently():
    client = TestClient(app)
    _, headers = _staff()
    created = client.post("/api/inward-dcs", headers=headers, json={
        "vendor_id": "BP-STEELCRAFT", "receiving_location_id": "PLANT-1", "purpose": "Over-receipt test",
        "items": [{"catalog_id": "CAT-SH-4521", "expected_quantity": 1}],
    })
    assert created.status_code == 201, created.text
    dc_id = created.json()["id"]
    db = SessionLocal()
    try:
        from app.models import InwardDCItem
        item_id = db.query(InwardDCItem).filter(InwardDCItem.inward_dc_id == dc_id).first().id
    finally:
        db.close()

    def receive(index):
        c = TestClient(app)
        h = {"Authorization": f"Bearer {bearer_token(c, 'operator1')}"}
        return c.post(f"/api/inward-dcs/{dc_id}/receipts", headers=h, json={
            "inward_dc_item_id": item_id, "serial_number": f"SN-OVR-{index}-{uuid.uuid4().hex[:6]}",
            "lot_number": "L-OVR",
        }).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(receive, range(2)))
    assert results.count(201) == 1, results
    assert all(code in (400, 409) for code in results if code != 201), results
    db = SessionLocal()
    try:
        from app.models import InwardDCItem
        assert len(db.query(InwardDCItem).filter(InwardDCItem.id == item_id).first().receipts) == 1
    finally:
        db.close()


def test_returns_cannot_exceed_the_dispatched_quantity():
    _, headers = _staff()
    uid = _register(headers)
    assert _dispatch(uid) == 201
    client = TestClient(app)
    first = client.post(f"/api/part-units/{uid}/return", headers=headers, json={
        "quantity_received": 1, "receiving_location_id": "PLANT-1", "condition": "OK",
    })
    assert first.status_code == 201, first.text
    over = client.post(f"/api/part-units/{uid}/return", headers=headers, json={
        "quantity_received": 1, "receiving_location_id": "PLANT-1", "condition": "OK",
    })
    assert over.status_code == 400
    unexplained = client.post(f"/api/part-units/{uid}/return", headers=headers, json={
        "quantity_received": 1, "receiving_location_id": "PLANT-1", "condition": "OK", "is_exception": True,
    })
    assert unexplained.status_code == 400  # an exception needs a documented reason


# ── QR codes ─────────────────────────────────────────────────────────
def test_qr_code_is_only_a_lookup_key():
    _, headers = _staff()
    uid = _register(headers)
    db = SessionLocal()
    try:
        payload = db.query(PartUnit).filter(PartUnit.uid == uid).first().qr_payload
    finally:
        db.close()
    client = TestClient(app)

    # Nobody can resolve a QR code without a session.
    assert TestClient(app).post("/api/scans/verify-code", json={"qr_payload": payload}).status_code == 401

    resolved = client.post("/api/scans/verify-code", headers=headers, json={"qr_payload": payload})
    assert resolved.status_code == 200
    assert resolved.json()["part"]["uid"] == uid and resolved.json()["signature_verified"] is True

    # Forged signature, unknown token, and tampered payloads are all rejected.
    forged = "PT2|QRT-notarealtoken000000000|" + "A" * 8
    assert client.post("/api/scans/verify-code", headers=headers, json={"qr_payload": forged}).status_code == 400
    unknown = build_secure_qr_payload("QRT-unknown" + generate_qr_token()[4:], settings.QR_HMAC_SECRET)
    assert client.post("/api/scans/verify-code", headers=headers, json={"qr_payload": unknown}).status_code == 404
    assert client.post("/api/scans/verify-code", headers=headers, json={"qr_payload": "x" * 600}).status_code == 422
    assert client.post("/api/scans/verify-code", headers=headers, json={"qr_payload": ""}).status_code == 422

    # The tamper attempt raised an alert and a security event (without the payload itself).
    db = SessionLocal()
    try:
        assert db.query(Alert).filter(Alert.type == "invalid_code").count() >= 1
        events = db.query(SecurityLog).filter(SecurityLog.event_type == "qr_invalid").all()
        assert events and all("notarealtoken" not in (e.detail or "") for e in events)
    finally:
        db.close()


def test_challan_qr_respects_facility_scope():
    from app.models import Shipment
    _, plant_headers = _staff("operator1")
    _, warehouse_headers = _staff("operator2")
    db = SessionLocal()
    try:
        shp = Shipment(
            id=f"SHP-{uuid.uuid4().hex[:8].upper()}",
            challan_number=f"DC-SEC-{uuid.uuid4().hex[:6].upper()}",
            from_location="PLANT-1",
            to_location="PLANT-2",
            status="Dispatched",
            dispatched_by="USR-ADMIN-01",
        )
        db.add(shp)
        db.commit()
        shp_id = shp.id
    finally:
        db.close()
    assert TestClient(app).post("/api/scans/verify-code", headers=warehouse_headers, json={"qr_payload": f"CHALLAN|{shp_id}"}).status_code == 404
    assert TestClient(app).post("/api/scans/verify-code", headers=plant_headers, json={"qr_payload": f"CHALLAN|{shp_id}"}).status_code == 200


def test_qr_lookup_is_rate_limited():
    _, headers = _staff()
    uid = _register(headers)
    codes = [TestClient(app).post("/api/scans/verify-code", headers=headers, json={"qr_payload": uid}).status_code
             for _ in range(125)]
    assert 429 in codes
    # The limit applies after the allowed budget (shared with earlier lookups by this account).
    assert 200 not in codes[codes.index(429):] and codes.count(200) <= 120


def test_qr_token_does_not_grant_access_to_out_of_scope_records():
    _, plant_headers = _staff("operator1")
    uid = _register(plant_headers)
    db = SessionLocal()
    try:
        payload = db.query(PartUnit).filter(PartUnit.uid == uid).first().qr_payload
    finally:
        db.close()
    _, warehouse_headers = _staff("operator2")
    response = TestClient(app).post("/api/scans/verify-code", headers=warehouse_headers, json={"qr_payload": payload})
    assert response.status_code == 404 and uid not in response.text
