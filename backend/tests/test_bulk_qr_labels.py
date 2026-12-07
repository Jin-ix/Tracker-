"""Comprehensive tests for Bulk QR Code Selection & Multi-Page Label Sheet Printing."""
import datetime
import re
from fastapi.testclient import TestClient
import pytest

from app.main import app
from app.database import SessionLocal
from app.models import (
    AuditLog,
    LabelPrintHistory,
    PartCatalog,
    PartStatus,
    PartUnit,
)
from app.qr_payload import build_secure_qr_payload, generate_qr_token
from app.config import settings
from tests.fixtures import TEST_PASSWORDS as P, bearer_token

client = TestClient(app)


def _auth_hdr(username: str) -> dict:
    token = bearer_token(client, username, P[username])
    return {"Authorization": f"Bearer {token}"}


def _count_pdf_pages(pdf_bytes: bytes) -> int:
    return len(re.findall(rb"/Type\s*/Page(?![sA-Za-z])", pdf_bytes))


@pytest.fixture(scope="module")
def bulk_test_uids():
    """Seed 100 Plant-1 units + 2 WH-Central units strictly for bulk QR tests."""
    db = SessionLocal()
    created_uids = []
    now = datetime.datetime.utcnow()
    try:
        cat = db.query(PartCatalog).filter(PartCatalog.id == "CAT-SH-4521").first()
        assert cat is not None, "Expected seeded catalog CAT-SH-4521"

        # 100 units in PLANT-1
        for i in range(1, 101):
            uid = f"BULK-P1-{i:03d}"
            existing = db.query(PartUnit).filter(PartUnit.uid == uid).first()
            if not existing:
                tok = generate_qr_token()
                db.add(
                    PartUnit(
                        id=uid,
                        uid=uid,
                        qr_token=tok,
                        qr_payload=build_secure_qr_payload(tok, settings.QR_HMAC_SECRET),
                        catalog_id=cat.id,
                        serial_number=f"SN-BLK-{i:04d}",
                        lot_number=f"LOT-{(i - 1) // 20 + 1:02d}",
                        quantity=1,
                        current_status=PartStatus.IN_STOCK.value,
                        current_location_id="PLANT-1",
                        created_by="USR-ADMIN-01",
                        created_at=now,
                    )
                )
            created_uids.append(uid)

        # 2 units in WH-CENTRAL for facility-scope operator tests
        wh_uids = []
        for i in range(1, 3):
            uid = f"BULK-WH-{i:03d}"
            existing = db.query(PartUnit).filter(PartUnit.uid == uid).first()
            if not existing:
                tok = generate_qr_token()
                db.add(
                    PartUnit(
                        id=uid,
                        uid=uid,
                        qr_token=tok,
                        qr_payload=build_secure_qr_payload(tok, settings.QR_HMAC_SECRET),
                        catalog_id=cat.id,
                        serial_number=f"SN-WH-{i:04d}",
                        lot_number="LOT-WH-01",
                        quantity=1,
                        current_status=PartStatus.IN_STOCK.value,
                        current_location_id="WH-CENTRAL",
                        created_by="USR-ADMIN-01",
                        created_at=now,
                    )
                )
            wh_uids.append(uid)

        db.commit()
    finally:
        db.close()

    return {"plant1": created_uids, "wh": wh_uids}


@pytest.mark.parametrize("batch_size,expected_pages", [(1, 1), (10, 1), (50, 3), (100, 5)])
def test_bulk_qr_preview_and_multipage_a4_pdf_batches(bulk_test_uids, batch_size, expected_pages):
    admin_hdr = _auth_hdr("admin")
    uids = bulk_test_uids["plant1"][:batch_size]

    # 1. Preview returns exact items with crisp PNG QR images and zero mutations / audits
    db = SessionLocal()
    try:
        hist_before = (
            db.query(LabelPrintHistory)
            .filter(LabelPrintHistory.part_unit_id.in_(uids))
            .count()
        )
        audit_before = (
            db.query(AuditLog)
            .filter(AuditLog.action == "PRINT_BULK_QR_LABELS")
            .count()
        )
        unit_count_before = db.query(PartUnit).count()
    finally:
        db.close()

    prev_res = client.post(
        "/api/part-units/bulk-labels/preview",
        json={"uids": uids, "code_type": "QR"},
        headers=admin_hdr,
    )
    assert prev_res.status_code == 200, prev_res.text
    body = prev_res.json()
    assert body["total"] == batch_size
    assert body["skipped_uids"] == []
    assert len(body["items"]) == batch_size

    returned_uids = [item["uid"] for item in body["items"]]
    assert returned_uids == uids
    for item in body["items"]:
        assert item["qr_data_url"].startswith("data:image/png;base64,")
        assert item["qr_payload"].startswith("PT2|")
        assert item["name"]

    # Confirm preview did NOT write audit logs, print history, or extra PartUnits
    db = SessionLocal()
    try:
        assert (
            db.query(LabelPrintHistory)
            .filter(LabelPrintHistory.part_unit_id.in_(uids))
            .count()
        ) == hist_before
        assert (
            db.query(AuditLog)
            .filter(AuditLog.action == "PRINT_BULK_QR_LABELS")
            .count()
        ) == audit_before
        assert db.query(PartUnit).count() == unit_count_before
    finally:
        db.close()

    # 2. Generate A4 Portrait Multi-Page PDF sheet (3 cols x 8 rows = 24 labels/page)
    pdf_res = client.post(
        "/api/part-units/bulk-label-sheet.pdf",
        json={
            "uids": uids,
            "code_type": "QR",
            "page_size": "A4",
            "orientation": "portrait",
            "labels_per_row": 3,
            "labels_per_col": 8,
            "margin_mm": 10.0,
            "gap_mm": 4.0,
            "include_part_number": True,
            "include_serial_lot": True,
        },
        headers=admin_hdr,
    )
    assert pdf_res.status_code == 200, pdf_res.text
    assert pdf_res.headers["content-type"] == "application/pdf"
    assert pdf_res.headers.get("X-Label-Count") == str(batch_size)
    assert pdf_res.content.startswith(b"%PDF-")
    assert _count_pdf_pages(pdf_res.content) == expected_pages


def test_duplicate_uid_deduplication_and_datamatrix_preview(bulk_test_uids):
    admin_hdr = _auth_hdr("admin")
    u1, u2 = bulk_test_uids["plant1"][0], bulk_test_uids["plant1"][1]

    res = client.post(
        "/api/part-units/bulk-labels/preview",
        json={"uids": [u1, f" {u1.lower()} ", u2, u1], "code_type": "DATAMATRIX"},
        headers=admin_hdr,
    )
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["total"] == 2
    assert [i["uid"] for i in data["items"]] == [u1, u2]
    assert all(i["qr_data_url"].startswith("data:image/svg+xml;base64,") for i in data["items"])

    # Also verify PDF in Landscape Letter layout succeeds cleanly
    pdf_res = client.post(
        "/api/part-units/bulk-label-sheet.pdf",
        json={
            "uids": [u1, u1, u2],
            "code_type": "DATAMATRIX",
            "page_size": "LETTER",
            "orientation": "landscape",
            "labels_per_row": 4,
            "labels_per_col": 5,
            "margin_mm": 8.0,
            "gap_mm": 3.0,
        },
        headers=admin_hdr,
    )
    assert pdf_res.status_code == 200, pdf_res.text
    assert pdf_res.content.startswith(b"%PDF-")
    assert pdf_res.headers.get("X-Label-Count") == "2"


def test_bulk_print_audit_logging_and_cancel_safety(bulk_test_uids):
    admin_hdr = _auth_hdr("admin")
    # Pick fresh unused units from tail (095..097) so copy_type starts as Initial
    uids = bulk_test_uids["plant1"][94:97]

    db = SessionLocal()
    try:
        db.query(LabelPrintHistory).filter(LabelPrintHistory.part_unit_id.in_(uids)).delete(synchronize_session=False)
        db.commit()
    finally:
        db.close()

    # Step A: Preview (simulating opening Print Preview then clicking Cancel) -> zero audit rows
    prev_res = client.post(
        "/api/part-units/bulk-labels/preview",
        json={"uids": uids, "code_type": "QR"},
        headers=admin_hdr,
    )
    assert prev_res.status_code == 200

    db = SessionLocal()
    try:
        assert db.query(LabelPrintHistory).filter(LabelPrintHistory.part_unit_id.in_(uids)).count() == 0
    finally:
        db.close()

    # Step B: Confirm browser print once -> 1 LabelPrintHistory per unit (Initial) + 1 AuditLog
    audit_res = client.post(
        "/api/part-units/bulk-labels/audit",
        json={
            "uids": uids,
            "code_type": "QR",
            "label_format": "55x35_A4_portrait_3x7",
            "operation_type": "browser_print",
            "reason": "Shop floor batch tagging",
        },
        headers=admin_hdr,
    )
    assert audit_res.status_code == 200, audit_res.text
    payload = audit_res.json()
    assert payload["label_count"] == 3
    assert payload["printed_uids"] == uids

    db = SessionLocal()
    try:
        rows = (
            db.query(LabelPrintHistory)
            .filter(LabelPrintHistory.part_unit_id.in_(uids))
            .all()
        )
        assert len(rows) == 3
        assert all(r.copy_type == "Initial" for r in rows)

        batch_audits = (
            db.query(AuditLog)
            .filter(AuditLog.action == "PRINT_BULK_QR_LABELS")
            .order_by(AuditLog.id.desc())
            .all()
        )
        assert len(batch_audits) >= 1
        latest = batch_audits[0]
        assert latest.after["label_count"] == 3
        assert latest.after["printed_uids"] == uids
        assert latest.after["operation_type"] == "browser_print"
    finally:
        db.close()

    # Step C: Print same UIDs again -> copy_type becomes Reprint
    audit_res2 = client.post(
        "/api/part-units/bulk-labels/audit",
        json={"uids": uids, "code_type": "QR", "operation_type": "browser_print"},
        headers=admin_hdr,
    )
    assert audit_res2.status_code == 200
    db = SessionLocal()
    try:
        reprints = (
            db.query(LabelPrintHistory)
            .filter(LabelPrintHistory.part_unit_id.in_(uids), LabelPrintHistory.copy_type == "Reprint")
            .all()
        )
        assert len(reprints) == 3
    finally:
        db.close()


def test_bulk_qr_rbac_permissions(bulk_test_uids):
    viewer_hdr = _auth_hdr("viewer")
    op1_hdr = _auth_hdr("operator1")  # PLANT-1
    op2_hdr = _auth_hdr("operator2")  # WH-CENTRAL

    p1_uids = bulk_test_uids["plant1"][:2]
    wh_uids = bulk_test_uids["wh"]

    # 1. Viewer is strictly blocked from all bulk print endpoints
    for ep in [
        "/api/part-units/bulk-labels/preview",
        "/api/part-units/bulk-labels/audit",
        "/api/part-units/bulk-label-sheet.pdf",
    ]:
        r = client.post(ep, json={"uids": p1_uids}, headers=viewer_hdr)
        assert r.status_code == 403, f"Viewer should get 403 on {ep}, got {r.status_code}"

    # 2. Operator1 can preview & print PLANT-1 parts
    r_op1 = client.post(
        "/api/part-units/bulk-labels/preview",
        json={"uids": p1_uids, "code_type": "QR"},
        headers=op1_hdr,
    )
    assert r_op1.status_code == 200
    assert r_op1.json()["total"] == 2

    # 3. Operator2 (WH-CENTRAL) is denied when requesting only PLANT-1 parts
    r_op2_denied = client.post(
        "/api/part-units/bulk-labels/preview",
        json={"uids": p1_uids, "code_type": "QR"},
        headers=op2_hdr,
    )
    assert r_op2_denied.status_code == 403

    # 4. Mixed selection for Operator2 prints only authorized WH-CENTRAL unit and skips unauthorized PLANT-1 unit
    r_op2_mixed = client.post(
        "/api/part-units/bulk-labels/preview",
        json={"uids": [p1_uids[0], wh_uids[0]], "code_type": "QR"},
        headers=op2_hdr,
    )
    assert r_op2_mixed.status_code == 200
    data = r_op2_mixed.json()
    assert [i["uid"] for i in data["items"]] == [wh_uids[0]]
    assert data["skipped_uids"] == [p1_uids[0]]


def test_bulk_qr_rejects_empty_selection():
    admin_hdr = _auth_hdr("admin")
    res = client.post("/api/part-units/bulk-labels/preview", json={"uids": []}, headers=admin_hdr)
    assert res.status_code == 422
