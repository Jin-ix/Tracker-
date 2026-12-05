"""Test-only fixtures kept strictly isolated from production seed.py.

Accounts are created with strong, policy-compliant passwords: the application no longer
ships or accepts default credentials, so tests must not rely on them either.
"""
import datetime
from app.database import SessionLocal
from app.models import (
    BusinessParty, BusinessPartyType, PartCatalog, PartUnit,
    InwardDC, InwardDCItem, InwardUnitReceipt, StockMovement,
    Part, PartStatus, QualityStatus, User, UserRole
)
from app.auth import hash_password
from app.qr_payload import generate_qr_token, build_secure_qr_payload, build_qr_payload
from app.config import settings

TEST_PASSWORDS = {
    "admin": "Tracker-Chief-Test-2026!",
    "viewer": "Tracker-ReadOnly-Test-2026!",
    "operator1": "Tracker-Staff1-Test-2026!",
    "operator2": "Tracker-Staff2-Test-2026!",
}


def bearer_token(client, username, password=None) -> str:
    """Sign in through the cookie flow and return the session token for use as a Bearer header.

    The login endpoint no longer returns the token in its body (it is set only as an HttpOnly
    cookie), so API-style tests read it from the client's cookie jar.
    """
    response = client.post("/api/auth/login", json={"username": username, "password": password or TEST_PASSWORDS[username]})
    assert response.status_code == 200, f"login failed for {username}: {response.text}"
    return client.cookies.get("tracker_session")


def csrf_headers(client) -> dict:
    """Mutating requests made with cookie authentication must carry the CSRF double-submit token."""
    return {"X-CSRF-Token": client.cookies.get("tracker_csrf")}


def seed_test_accounts():
    """Viewer and staff accounts used by the suites (the bootstrap only creates an administrator)."""
    db = SessionLocal()
    try:
        accounts = [
            ("USR-VIEWER-01", "Compliance Viewer", "viewer", UserRole.VIEWER.value, ["PLANT-1", "WH-CENTRAL"], TEST_PASSWORDS["viewer"]),
            ("USR-OP-01", "Plant 1 Operator", "operator1", UserRole.STAFF.value, ["PLANT-1"], TEST_PASSWORDS["operator1"]),
            ("USR-OP-02", "Warehouse Operator", "operator2", UserRole.STAFF.value, ["WH-CENTRAL"], TEST_PASSWORDS["operator2"]),
        ]
        for user_id, name, username, role, locations, password in accounts:
            if db.query(User).filter(User.username == username).first():
                continue
            db.add(User(
                id=user_id, name=name, username=username, password_hash=hash_password(password), role=role,
                assigned_locations=locations, active=True, must_change_password=False,
            ))
        db.commit()
    finally:
        db.close()


def seed_test_fixtures():
    """Seed minimal isolated records required by automated pytest suites."""
    db = SessionLocal()
    try:
        parties = [
            BusinessParty(
                id="BP-STEELCRAFT",
                code="STEELCRAFT",
                name="Test Vendor Alloys",
                type=BusinessPartyType.VENDOR.value,
                active=True,
            ),
            BusinessParty(
                id="BP-APEX",
                code="APEX-MOTORS",
                name="Test Client Assembly",
                type=BusinessPartyType.CLIENT.value,
                active=True,
            ),
            BusinessParty(
                id="BP-PRECISION",
                code="PRECISION-TOOLS",
                name="Test Subcontract Partners",
                type=BusinessPartyType.BOTH.value,
                active=True,
            ),
        ]
        for party in parties:
            if not db.query(BusinessParty).filter(BusinessParty.id == party.id).first():
                db.add(party)
        db.commit()

        if not db.query(PartCatalog).filter(PartCatalog.id == "CAT-SH-4521").first():
            db.add(
                PartCatalog(
                    id="CAT-SH-4521",
                    part_number="SH-4521",
                    name="Drive Shaft Splined",
                    revision="B",
                    material="EN8 Alloy",
                    uom="Unit",
                    min_stock_level=5,
                )
            )
            db.commit()

        now = datetime.datetime(2026, 11, 10, 10, 30)
        if not db.query(InwardDC).filter(InwardDC.id == "IN-DC-2026-0001").first():
            in_dc = InwardDC(
                id="IN-DC-2026-0001",
                dc_number="IN/26-27/0001",
                client_id="BP-APEX",
                vendor_id="BP-STEELCRAFT",
                receiving_location_id="PLANT-1",
                received_date=now,
                purpose="Automated test fixture inward",
                status="Completed",
                created_by="USR-ADMIN-01",
                created_at=now,
            )
            db.add(in_dc)
            db.flush()
            in_item = InwardDCItem(
                inward_dc_id=in_dc.id,
                catalog_id="CAT-SH-4521",
                expected_quantity=1,
                item_purpose="Test shaft fixture",
            )
            db.add(in_item)
            db.flush()

            uid = "PRT-2026-000001"
            token = generate_qr_token()
            unit = PartUnit(
                id=uid,
                uid=uid,
                qr_token=token,
                qr_payload=build_secure_qr_payload(token, settings.QR_HMAC_SECRET),
                catalog_id="CAT-SH-4521",
                serial_number="SN-20001",
                lot_number="L-0911",
                client_id="BP-APEX",
                supplier_id="BP-STEELCRAFT",
                purpose="Test shaft fixture",
                received_date=now,
                quantity=1,
                current_status=PartStatus.IN_STOCK.value,
                current_location_id="PLANT-1",
                custodian_name="Operations Manager",
                created_by="USR-ADMIN-01",
                created_at=now,
            )
            db.add(unit)
            db.flush()

            rec = InwardUnitReceipt(
                id="REC-2026-000001",
                inward_dc_item_id=in_item.id,
                part_unit_id=uid,
                received_date=now,
                condition="OK",
                inspection_status="Passed",
                inspected_by="USR-ADMIN-01",
                received_by="USR-ADMIN-01",
            )
            db.add(rec)
            db.flush()

            db.add(
                StockMovement(
                    part_unit_id=uid,
                    movement_type="INWARD",
                    to_location_id="PLANT-1",
                    reference_type="inward_dc",
                    reference_id=in_dc.dc_number,
                    receipt_id=rec.id,
                    after_status=PartStatus.IN_STOCK.value,
                    performed_by="USR-ADMIN-01",
                    timestamp=now,
                    notes="Test fixture inward",
                )
            )
            db.commit()

        if not db.query(Part).filter(Part.id == "PRT-2026-000001").first():
            db.add(
                Part(
                    id="PRT-2026-000001",
                    part_number="SH-4521",
                    revision="B",
                    name="Drive Shaft Splined",
                    material="EN8 Alloy",
                    lot="L-0911",
                    serial="SN-20001",
                    quantity=1,
                    origin_location="PLANT-1",
                    manufactured_on="20261110",
                    status=PartStatus.IN_STOCK.value,
                    current_location="PLANT-1",
                    quality_status=QualityStatus.PASSED.value,
                    created_by="USR-ADMIN-01",
                    created_at=now,
                )
            )
            db.commit()
    finally:
        db.close()
