from tests.fixtures import TEST_PASSWORDS as P
import uuid
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.main import app
from app.database import get_db
from app.seed import seed_database
from app.models import Alert, StockMovement

client = TestClient(app)


@pytest.fixture(scope="module", autouse=True)
def setup_db():
    seed_database()


def _login(username: str, password: str) -> dict:
    res = client.post("/api/auth/login", json={"username": username, "password": password})
    assert res.status_code == 200, f"Login failed for {username}: {res.text}"
    return {"Authorization": f"Bearer {res.cookies.get("tracker_session")}"}


def test_qr_lifecycle_registration_labels_scan_dispatch_returns_and_rbac():
    admin_hdr = _login("admin", P["admin"])
    op1_hdr = _login("operator1", P["operator1"])
    viewer_hdr = _login("viewer", P["viewer"])

    suffix = uuid.uuid4().hex[:6].upper()
    custom_uid = f"PRT-2026-QR{suffix}"
    secret_serial = f"SN-CONFIDENTIAL-{suffix}"

    # 1. Register new physical part with full metadata + opaque QR token
    reg_payload = {
        "uid": custom_uid,
        "catalog_id": "CAT-SH-4521",
        "serial_number": secret_serial,
        "lot_number": f"LOT-{suffix}",
        "description": "High-pressure alloy turbine shaft with precision spline",
        "client_id": "BP-APEX",
        "supplier_id": "BP-STEELCRAFT",
        "purpose": "Turbine Sub-Assembly Stock",
        "inward_dc_number": f"IN/QR/{suffix}",
        "quantity": 1,
        "current_status": "Available",
        "current_location_id": "PLANT-1",
        "storage_location": "Rack A-04 / Bin 12",
        "custodian_name": "Ramesh Kumar",
        "remarks": "Initial incoming QC passed",
    }
    r_reg = client.post("/api/part-units/register", headers=op1_hdr, json=reg_payload)
    assert r_reg.status_code == 201, f"Register failed: {r_reg.text}"
    unit = r_reg.json()
    assert unit["uid"] == custom_uid
    assert unit["qr_version"] == "PT2"
    assert unit["qr_payload"].startswith("PT2|")

    # Security check: QR payload must NOT contain sensitive metadata
    for sensitive in (custom_uid, secret_serial, "BP-APEX", "BP-STEELCRAFT", "SH-4521", "Ramesh"):
        assert sensitive not in unit["qr_payload"], f"Sensitive string '{sensitive}' leaked into QR payload!"

    # 1b. Upload photograph for the registered PartUnit (must succeed with no FK error)
    import io
    from PIL import Image

    buf = io.BytesIO()
    Image.new("RGB", (4, 4), color=(37, 99, 235)).save(buf, format="PNG")
    r_photo = client.post(
        "/api/attachments/upload",
        headers=op1_hdr,
        files={"file": ("shaft_photo.png", buf.getvalue(), "image/png")},
        data={"entity_type": "part_unit", "entity_id": custom_uid, "doc_type": "photo"},
    )
    assert r_photo.status_code == 201, f"Photo upload failed: {r_photo.text}"

    # 2. Prevent duplicate UID generation
    r_dup = client.post("/api/part-units/register", headers=op1_hdr, json=reg_payload)
    # A duplicate permanent UID is a conflict with existing data.
    assert r_dup.status_code == 409
    assert "already exists" in r_dup.json()["detail"].lower()

    # 3. Print initial 50x30mm QR label PDF + reprint with reason -> verify label_print_history
    r_pdf1 = client.get(f"/api/part-units/{custom_uid}/label.pdf?code_type=QR", headers=op1_hdr)
    assert r_pdf1.status_code == 200
    assert r_pdf1.headers["content-type"] == "application/pdf"
    assert r_pdf1.content.startswith(b"%PDF")

    r_pdf2 = client.get(
        f"/api/part-units/{custom_uid}/label.pdf?code_type=QR&reason=Scratched+on+shop+floor",
        headers=admin_hdr,
    )
    assert r_pdf2.status_code == 200
    assert r_pdf2.content.startswith(b"%PDF")

    r_lhist = client.get(f"/api/part-units/{custom_uid}/label-history", headers=viewer_hdr)
    assert r_lhist.status_code == 200
    lhist = r_lhist.json()
    assert len(lhist) >= 2
    assert lhist[-1]["copy_type"] == "Initial"
    assert lhist[0]["copy_type"] == "Reprint"
    assert lhist[0]["reason"] == "Scratched on shop floor"

    # 4. Verify QR payload & manual UID via scanner endpoint + tampered QR alert
    r_scan_qr = client.post("/api/scans/verify-code", headers=op1_hdr, json={"qr_payload": unit["qr_payload"]})
    assert r_scan_qr.status_code == 200, r_scan_qr.text
    assert r_scan_qr.json()["uid"] == custom_uid
    assert r_scan_qr.json()["signature_verified"] is True

    r_scan_manual = client.post("/api/scans/verify-code", headers=op1_hdr, json={"qr_payload": custom_uid})
    assert r_scan_manual.status_code == 200
    assert r_scan_manual.json()["part"]["storage_location"] == "Rack A-04 / Bin 12"

    tampered = unit["qr_payload"][:-4] + "ZZZZ"
    r_tamper = client.post("/api/scans/verify-code", headers=op1_hdr, json={"qr_payload": tampered})
    assert r_tamper.status_code == 400
    assert "tampered" in r_tamper.json()["detail"].lower()

    db = next(get_db())
    alert_row = db.query(Alert).filter(Alert.type == "invalid_code").order_by(Alert.raised_at.desc()).first()
    assert alert_row is not None and alert_row.severity == "critical"

    # Also verify SQL compatibility view part_movements sees initial INWARD movement
    view_rows = db.execute(
        text("SELECT movement_type, quantity FROM part_movements WHERE part_unit_id = :uid"),
        {"uid": custom_uid},
    ).fetchall()
    assert any(row[0] == "INWARD" and row[1] == 1 for row in view_rows)

    # 5. Outward dispatch workflow + block double dispatch
    r_disp = client.post(
        f"/api/part-units/{custom_uid}/dispatch",
        headers=op1_hdr,
        json={
            "destination_party_id": "BP-PRECISION",
            "purpose": "Subcontract CNC Grinding",
            "quantity": 1,
            "vehicle_number": "KA-01-QR-9988",
            "remarks": "Dispatched to Precision Finishers",
        },
    )
    assert r_disp.status_code == 201, f"Dispatch failed: {r_disp.text}"
    disp_data = r_disp.json()
    assert disp_data["current_status"] == "Dispatched"

    # Attempt duplicate dispatch of already dispatched unit -> must fail 400
    r_double_disp = client.post(
        f"/api/part-units/{custom_uid}/dispatch",
        headers=op1_hdr,
        json={
            "destination_party_id": "BP-PRECISION",
            "purpose": "Duplicate attempt",
            "quantity": 1,
        },
    )
    assert r_double_disp.status_code == 400
    assert "already dispatched" in r_double_disp.json()["detail"].lower()

    # 6. Multi-quantity unit -> partial return & multiple returns -> over-return block + authorized exception
    lot_uid = f"PRT-2026-LOT{suffix}"
    r_lot = client.post(
        "/api/part-units/register",
        headers=op1_hdr,
        json={
            "uid": lot_uid,
            "catalog_id": "CAT-SH-4521",
            "serial_number": f"SN-BATCH-{suffix}",
            "quantity": 5,
            "current_location_id": "PLANT-1",
            "storage_location": "Pallet Zone P2",
        },
    )
    assert r_lot.status_code == 201, r_lot.text

    r_lot_disp = client.post(
        f"/api/part-units/{lot_uid}/dispatch",
        headers=op1_hdr,
        json={
            "destination_party_id": "BP-PRECISION",
            "purpose": "Heat Treatment Batch (4 of 5 pcs)",
            "quantity": 4,
        },
    )
    assert r_lot_disp.status_code == 201, r_lot_disp.text
    alloc_id = r_lot_disp.json()["allocation_id"]

    # Outstanding dispatches check
    r_out = client.get(f"/api/part-units/{lot_uid}/outstanding-dispatches", headers=op1_hdr)
    assert r_out.status_code == 200
    assert r_out.json()[0]["outstanding_quantity"] == 4

    # First partial return: 2 of 4 units
    r_ret1 = client.post(
        f"/api/part-units/{lot_uid}/return",
        headers=op1_hdr,
        json={
            "outward_allocation_id": alloc_id,
            "return_dc_number": f"IN/RET1/{suffix}",
            "quantity_received": 2,
            "condition": "OK",
            "receiving_location_id": "PLANT-1",
            "storage_location": "Inspection Bay B1",
            "remarks": "First partial batch returned",
        },
    )
    assert r_ret1.status_code == 201, r_ret1.text
    assert r_ret1.json()["remaining_outstanding"] == 2
    assert r_ret1.json()["allocation_status"] == "Partially Returned"

    # Second return against same dispatch: remaining 2 of 4 units
    r_ret2 = client.post(
        f"/api/part-units/{lot_uid}/return",
        headers=op1_hdr,
        json={
            "outward_allocation_id": alloc_id,
            "return_dc_number": f"IN/RET2/{suffix}",
            "quantity_received": 2,
            "condition": "OK",
            "receiving_location_id": "PLANT-1",
            "remarks": "Second partial batch completing return",
        },
    )
    assert r_ret2.status_code == 201, r_ret2.text
    assert r_ret2.json()["remaining_outstanding"] == 0
    assert r_ret2.json()["allocation_status"] == "Returned"
    assert r_ret2.json()["current_status"] == "Available"

    # Over-return without exception must fail 400
    r_over = client.post(
        f"/api/part-units/{lot_uid}/return",
        headers=op1_hdr,
        json={
            "outward_allocation_id": alloc_id,
            "quantity_received": 1,
            "condition": "OK",
            "receiving_location_id": "PLANT-1",
            "is_exception": False,
        },
    )
    assert r_over.status_code == 400
    assert "exception" in r_over.json()["detail"].lower()

    # Over-return WITH authorized exception + reason succeeds and flags warning alert
    r_exc = client.post(
        f"/api/part-units/{lot_uid}/return",
        headers=admin_hdr,
        json={
            "outward_allocation_id": alloc_id,
            "return_dc_number": f"IN/EXC/{suffix}",
            "quantity_received": 1,
            "condition": "OK",
            "receiving_location_id": "PLANT-1",
            "is_exception": True,
            "exception_reason": "Vendor included 1 complimentary rework spare",
        },
    )
    assert r_exc.status_code == 201, r_exc.text
    assert r_exc.json()["is_exception"] is True

    # 7. Inspection, Location Transfer & Traceable Adjustment + History Filters/Sort
    r_insp = client.post(
        f"/api/part-units/{lot_uid}/lifecycle",
        headers=op1_hdr,
        json={
            "action": "inspect",
            "inspection_result": "Rejected",
            "notes": "Minor surface burr found during CMM check",
        },
    )
    assert r_insp.status_code == 200
    assert r_insp.json()["current_status"] == "Quarantined"

    r_adj = client.post(
        f"/api/part-units/{lot_uid}/lifecycle",
        headers=op1_hdr,
        json={
            "action": "adjustment",
            "quantity": 6,
            "new_status": "Under Repair",
            "reason": "Added 1 returned spare to repair custody",
        },
    )
    assert r_adj.status_code == 200
    assert r_adj.json()["quantity"] == 6
    assert r_adj.json()["current_status"] == "Under Repair"

    # Filtered & chronologically sorted dossier
    r_dossier_ret = client.get(
        f"/api/part-units/{lot_uid}?movement_type=RETURN&sort=asc",
        headers=viewer_hdr,
    )
    assert r_dossier_ret.status_code == 200
    ret_hist = r_dossier_ret.json()["movement_history"]
    assert len(ret_hist) == 3
    assert all(m["movement_type"] == "RETURN" for m in ret_hist)
    assert [m["id"] for m in ret_hist] == sorted(m["id"] for m in ret_hist)

    r_dossier_full = client.get(f"/api/part-units/{custom_uid}", headers=viewer_hdr)
    assert r_dossier_full.status_code == 200
    assert len(r_dossier_full.json()["attachments"]) >= 1

    # Verify append-only StockMovement guard still rejects ORM mutations
    existing_mv = db.query(StockMovement).filter(StockMovement.part_unit_id == lot_uid).first()
    assert existing_mv is not None
    with pytest.raises(PermissionError):
        existing_mv.notes = "Illegal silent overwrite"
        db.commit()
    db.rollback()

    # 8. Strict Backend RBAC Enforcement
    # Viewer is read-only -> 403 on all mutations and print endpoints
    assert client.post("/api/part-units/register", headers=viewer_hdr, json={
        "catalog_id": "CAT-SH-4521",
        "serial_number": "SN-VIEWER-BLOCK",
        "current_location_id": "PLANT-1",
    }).status_code == 403

    assert client.post(f"/api/part-units/{custom_uid}/dispatch", headers=viewer_hdr, json={
        "destination_party_id": "BP-PRECISION",
        "quantity": 1,
    }).status_code == 403

    assert client.post(f"/api/part-units/{lot_uid}/return", headers=viewer_hdr, json={
        "outward_allocation_id": alloc_id,
        "quantity_received": 1,
    }).status_code == 403

    assert client.post(f"/api/part-units/{lot_uid}/lifecycle", headers=viewer_hdr, json={
        "action": "status",
        "new_status": "Retired",
    }).status_code == 403

    assert client.get(f"/api/part-units/{custom_uid}/label.pdf", headers=viewer_hdr).status_code == 403

    assert client.post(
        "/api/attachments/upload",
        headers=viewer_hdr,
        files={"file": ("v.png", b"abc", "image/png")},
        data={"entity_type": "part_unit", "entity_id": custom_uid, "doc_type": "photo"},
    ).status_code == 403

    # Operator1 (assigned only PLANT-1) cannot mutate a unit stored at WH-CENTRAL
    wh_uid = f"PRT-2026-WH{suffix}"
    assert client.post(
        "/api/part-units/register",
        headers=admin_hdr,
        json={
            "uid": wh_uid,
            "catalog_id": "CAT-SH-4521",
            "serial_number": f"SN-WH-{suffix}",
            "current_location_id": "WH-CENTRAL",
        },
    ).status_code == 201

    assert client.post(
        f"/api/part-units/{wh_uid}/dispatch",
        headers=op1_hdr,
        json={"destination_party_id": "BP-PRECISION", "quantity": 1},
    ).status_code == 403
