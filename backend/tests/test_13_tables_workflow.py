from tests.fixtures import TEST_PASSWORDS as P, bearer_token
import pytest
import datetime
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session
from app.main import app
from app.database import get_db, engine
from app.seed import seed_database
from app.models import (
    BusinessParty, PartCatalog, PartUnit, InwardDC, InwardDCItem,
    InwardUnitReceipt, OutwardDC, OutwardDCItem, OutwardUnitAllocation,
    StockMovement, User, UserRole
)

client = TestClient(app)

@pytest.fixture(scope="module", autouse=True)
def setup_db():
    seed_database()

def get_tokens():
    # Each token is captured right after its own login (the client cookie jar is shared).
    return {
        "admin": bearer_token(client, "admin"),
        "viewer": bearer_token(client, "viewer"),
        "staff": bearer_token(client, "operator1"),
    }

def test_stock_movements_immutability():
    """Verify that stock_movements table cannot be updated or deleted."""
    tokens = get_tokens()
    db = next(get_db())
    
    movement = db.query(StockMovement).first()
    assert movement is not None
    
    # Attempting to update via ORM should raise PermissionError
    with pytest.raises(PermissionError):
        movement.notes = "Tampered notes"
        db.commit()
    db.rollback()

    # Attempting to delete via ORM should raise PermissionError
    with pytest.raises(PermissionError):
        db.delete(movement)
        db.commit()
    db.rollback()

def test_business_parties_crud():
    tokens = get_tokens()
    headers = {"Authorization": f"Bearer {tokens['admin']}"}

    # Create new business party (both client and vendor)
    party_code = f"PAD-{datetime.datetime.utcnow().strftime('%M%S%f')[:8]}"
    payload = {
        "name": "Precision Aero Dynamics",
        "type": "both",
        "code": party_code,
        "contact_person": "Vikram Sethi",
        "email": "vikram@pad.com",
        "phone": "+91 98765 43210",
        "address": "Plot 42, Aerospace SEZ, Bengaluru",
        "gst_number": "29AABCP1234F1Z8"
    }
    r = client.post("/api/business-parties", headers=headers, json=payload)
    assert r.status_code == 201
    party_id = r.json()["id"]

    # Retrieve and verify
    r_get = client.get(f"/api/business-parties/{party_id}", headers=headers)
    assert r_get.status_code == 200
    assert r_get.json()["name"] == "Precision Aero Dynamics"
    assert r_get.json()["type"] == "both"

    # Filter by type
    r_list = client.get("/api/business-parties?party_type=both", headers=headers)
    assert r_list.status_code == 200
    assert any(p["id"] == party_id for p in r_list.json())

def test_full_inward_outward_and_return_traceability():
    """
    Test the complete 13-table traceability lifecycle:
    1. Create Inward DC with header purpose & item purpose
    2. Inward Unit Receipt (partial receipt, condition check)
    3. Verify discrepancy tracking (expected vs received)
    4. Outward DC creation
    5. Query eligible units and allocate with source receipt reference
    6. Attempt duplicate dispatch of same inward receipt (must fail with 400)
    7. Return flow: Unit returns with same UID, creates new receipt event and RETURN stock movement
    """
    tokens = get_tokens()
    headers = {"Authorization": f"Bearer {tokens['admin']}"}
    
    # 1. Create Inward DC
    inward_dc_data = {
        "dc_number": f"IN-TEST-{datetime.datetime.utcnow().strftime('%H%M%S%f')}",
        "vendor_id": "BP-STEELCRAFT",
        "client_id": "BP-APEX",
        "receiving_location_id": "PLANT-1",
        "purpose": "Machined Forging Batch Inward",
        "remarks": "Automated workflow test DC",
        "items": [
            {
                "catalog_id": "CAT-SH-4521",
                "expected_quantity": 5,
                "item_purpose": "Turbine Blade Raw Forgings",
                "remarks": "Batch A-1"
            }
        ]
    }
    r_in = client.post("/api/inward-dcs", headers=headers, json=inward_dc_data)
    assert r_in.status_code == 201, f"Expected 201, got {r_in.status_code}: {r_in.text}"
    inward_dc = r_in.json()
    inward_dc_id = inward_dc["id"]
    inward_item_id = inward_dc["items"][0]["id"]

    # 2. Inward Unit Receipt: Receive 1 unit (partial receipt)
    serial_no = f"SN-TEST-{datetime.datetime.utcnow().strftime('%M%S%f')}"
    lot_no = "LOT-2026-X1"
    receipt_data = {
        "inward_dc_item_id": inward_item_id,
        "serial_number": serial_no,
        "lot_number": lot_no,
        "condition": "OK",
        "inspection_status": "Passed",
        "inspection_notes": "Visual & dimension inspection within tolerance."
    }
    r_rec = client.post(f"/api/inward-dcs/{inward_dc_id}/receipts", headers=headers, json=receipt_data)
    assert r_rec.status_code == 201, f"Expected 201, got {r_rec.status_code}: {r_rec.text}"
    receipt_res = r_rec.json()
    unit_uid = receipt_res["uid"]
    inward_receipt_id = receipt_res["receipt_id"]

    # 3. Verify discrepancy tracking
    r_dc_detail = client.get(f"/api/inward-dcs/{inward_dc_id}", headers=headers)
    assert r_dc_detail.status_code == 200
    dc_detail = r_dc_detail.json()
    assert dc_detail["total_expected"] == 5
    assert dc_detail["total_received"] == 1
    assert dc_detail["discrepancy"] == 4  # 4 units outstanding

    # Verify unit dossier
    r_unit = client.get(f"/api/part-units/{unit_uid}", headers=headers)
    assert r_unit.status_code == 200
    assert r_unit.json()["current_status"] == "In Stock"
    assert len(r_unit.json()["movement_history"]) >= 1

    # 4. Create Outward DC
    outward_dc_data = {
        "dc_number": f"OUT-TEST-{datetime.datetime.utcnow().strftime('%H%M%S%f')}",
        "vendor_id": "BP-STEELCRAFT",
        "from_location_id": "PLANT-1",
        "purpose": "Dispatch to Surface Treatment Line",
        "items": [
            {
                "catalog_id": "CAT-SH-4521",
                "requested_quantity": 1,
                "item_purpose": "Anodizing and Heat Treatment"
            }
        ]
    }
    r_out = client.post("/api/outward-dcs", headers=headers, json=outward_dc_data)
    assert r_out.status_code == 201, f"Expected 201, got {r_out.status_code}: {r_out.text}"
    outward_dc = r_out.json()
    outward_dc_id = outward_dc["id"]
    outward_item_id = outward_dc["items"][0]["id"]

    # 5. Check eligible units at PLANT-1
    r_eligible = client.get(f"/api/outward-dcs/eligible-units/CAT-SH-4521?from_location_id=PLANT-1", headers=headers)
    assert r_eligible.status_code == 200
    eligible_units = r_eligible.json()
    assert any(u["uid"] == unit_uid for u in eligible_units)

    # Allocate unit linking exact source inward receipt
    alloc_data = {
        "outward_dc_item_id": outward_item_id,
        "part_unit_id": unit_uid,
        "inward_unit_receipt_id": inward_receipt_id
    }
    r_alloc = client.post(f"/api/outward-dcs/{outward_dc_id}/allocations", headers=headers, json=alloc_data)
    assert r_alloc.status_code == 201
    assert r_alloc.json()["status"] == "Dispatched"

    # Unit status should now be In Transit
    r_unit_after = client.get(f"/api/part-units/{unit_uid}", headers=headers)
    assert r_unit_after.json()["current_status"] == "In Transit"

    # 6. Attempt DUPLICATE dispatch of the exact same inward receipt -> MUST FAIL with 400
    outward_dc_data_2 = {
        "dc_number": f"OUT-DUP-{datetime.datetime.utcnow().strftime('%H%M%S%f')}",
        "vendor_id": "BP-STEELCRAFT",
        "from_location_id": "PLANT-1",
        "items": [{"catalog_id": "CAT-SH-4521", "requested_quantity": 1}]
    }
    r_out2 = client.post("/api/outward-dcs", headers=headers, json=outward_dc_data_2)
    assert r_out2.status_code == 201
    out2_item_id = r_out2.json()["items"][0]["id"]

    r_alloc_dup = client.post(
        f"/api/outward-dcs/{r_out2.json()['id']}/allocations",
        headers=headers,
        json={
            "outward_dc_item_id": out2_item_id,
            "part_unit_id": unit_uid,
            "inward_unit_receipt_id": inward_receipt_id
        }
    )
    assert r_alloc_dup.status_code == 400
    detail = r_alloc_dup.json()["detail"].lower()
    assert "already been dispatched" in detail or "in transit" in detail

    # Also test receipt.is_dispatched check specifically by resetting unit status to In Stock
    db = next(get_db())
    u = db.query(PartUnit).filter(PartUnit.uid == unit_uid).first()
    u.current_status = "In Stock"
    db.commit()

    r_alloc_dup2 = client.post(
        f"/api/outward-dcs/{r_out2.json()['id']}/allocations",
        headers=headers,
        json={
            "outward_dc_item_id": out2_item_id,
            "part_unit_id": unit_uid,
            "inward_unit_receipt_id": inward_receipt_id
        }
    )
    assert r_alloc_dup2.status_code == 400
    assert "already been dispatched" in r_alloc_dup2.json()["detail"].lower()
    # Return status to In Transit for subsequent return test
    u.current_status = "In Transit"
    db.commit()

    # 7. Return flow: Physical unit returns from vendor/customer
    # Create a Return Inward DC
    inward_return_dc = {
        "dc_number": f"IN-RET-{datetime.datetime.utcnow().strftime('%H%M%S%f')}",
        "vendor_id": "BP-STEELCRAFT",
        "receiving_location_id": "PLANT-1",
        "purpose": "Return from Surface Treatment",
        "items": [{"catalog_id": "CAT-SH-4521", "expected_quantity": 1, "item_purpose": "Returned Treated Shaft"}]
    }
    r_ret_dc = client.post("/api/inward-dcs", headers=headers, json=inward_return_dc)
    assert r_ret_dc.status_code == 201
    ret_dc_id = r_ret_dc.json()["id"]
    ret_item_id = r_ret_dc.json()["items"][0]["id"]

    # Inward receipt for returned unit using the permanent UID
    return_receipt_data = {
        "inward_dc_item_id": ret_item_id,
        "part_unit_id": unit_uid,
        "condition": "OK",
        "inspection_status": "Passed",
        "inspection_notes": "Surface treatment approved. Re-admitted to inventory."
    }
    r_ret_rec = client.post(f"/api/inward-dcs/{ret_dc_id}/receipts", headers=headers, json=return_receipt_data)
    assert r_ret_rec.status_code == 201
    assert r_ret_rec.json()["uid"] == unit_uid  # Same UID preserved!

    # Verify unit status is now In Stock and history includes RETURN movement
    r_unit_final = client.get(f"/api/part-units/{unit_uid}", headers=headers)
    assert r_unit_final.status_code == 200
    assert r_unit_final.json()["current_status"] == "In Stock"
    movements = r_unit_final.json()["movement_history"]
    movement_types = [m["movement_type"] for m in movements]
    assert "RETURN" in movement_types

def test_staff_dual_access_inward_and_outward():
    """
    Staff / Operator role must have access to BOTH inward and outward operational endpoints at their facility.
    Viewer role must be rejected with 403.
    """
    tokens = get_tokens()
    staff_headers = {"Authorization": f"Bearer {tokens['staff']}"}
    viewer_headers = {"Authorization": f"Bearer {tokens['viewer']}"}

    # Staff creating Inward DC at assigned facility (PLANT-1) -> SUCCESS (201)
    in_dc = {
        "dc_number": f"IN-STAFF-{datetime.datetime.utcnow().strftime('%H%M%S%f')}",
        "vendor_id": "BP-STEELCRAFT",
        "receiving_location_id": "PLANT-1",
        "items": [{"catalog_id": "CAT-SH-4521", "expected_quantity": 2}]
    }
    r_staff_in = client.post("/api/inward-dcs", headers=staff_headers, json=in_dc)
    assert r_staff_in.status_code == 201, f"Expected 201, got {r_staff_in.status_code}: {r_staff_in.text}"

    # Staff creating Outward DC at assigned facility (PLANT-1) -> SUCCESS (201)
    out_dc = {
        "dc_number": f"OUT-STAFF-{datetime.datetime.utcnow().strftime('%H%M%S%f')}",
        "vendor_id": "BP-STEELCRAFT",
        "from_location_id": "PLANT-1",
        "items": [{"catalog_id": "CAT-SH-4521", "requested_quantity": 2}]
    }
    r_staff_out = client.post("/api/outward-dcs", headers=staff_headers, json=out_dc)
    assert r_staff_out.status_code == 201, f"Expected 201, got {r_staff_out.status_code}: {r_staff_out.text}"

    # Viewer attempting to create Inward DC -> 403 Forbidden
    r_viewer_in = client.post("/api/inward-dcs", headers=viewer_headers, json=in_dc)
    assert r_viewer_in.status_code == 403

    # Viewer attempting to create Outward DC -> 403 Forbidden
    r_viewer_out = client.post("/api/outward-dcs", headers=viewer_headers, json=out_dc)
    assert r_viewer_out.status_code == 403


def test_outward_dc_free_text_party_and_optional_facility_eway():
    """Verify Outward DC creation without E-Way Bill or Dispatch Facility, plus Destination Party reuse/creation."""
    tokens = get_tokens()
    admin_hdr = {"Authorization": f"Bearer {tokens['admin']}"}
    staff_hdr = {"Authorization": f"Bearer {tokens['staff']}"}
    viewer_hdr = {"Authorization": f"Bearer {tokens['viewer']}"}

    # 1. Invalid / blank / XSS destination party names rejected (422)
    for bad_payload in (
        {"purpose": "No party", "items": [{"catalog_id": "CAT-SH-4521", "requested_quantity": 1}]},
        {"destination_party_name": "   ", "purpose": "Blank party", "items": [{"catalog_id": "CAT-SH-4521", "requested_quantity": 1}]},
        {"destination_party_name": "A", "purpose": "Too short", "items": [{"catalog_id": "CAT-SH-4521", "requested_quantity": 1}]},
        {"destination_party_name": "<script>alert(1)</script>", "purpose": "XSS", "items": [{"catalog_id": "CAT-SH-4521", "requested_quantity": 1}]},
    ):
        resp = client.post("/api/outward-dcs", headers=staff_hdr, json=bad_payload)
        assert resp.status_code == 422, f"Expected 422 for {bad_payload}, got {resp.status_code}: {resp.text}"

    # 2. Existing Destination Party entered as case/whitespace-variant free text reuses BP-APEX without duplicate rows
    parties_before = client.get("/api/business-parties", headers=admin_hdr).json()
    reused_resp = client.post(
        "/api/outward-dcs",
        headers=staff_hdr,
        json={
            "destination_party_name": "  test client   assembly  ",
            "purpose": "Subcontract Grinding",
            "items": [{"catalog_id": "CAT-SH-4521", "requested_quantity": 1}],
        },
    )
    assert reused_resp.status_code == 201, reused_resp.text
    assert reused_resp.json()["vendor_id"] == "BP-APEX"
    assert reused_resp.json()["from_location_id"] == "PLANT-1"
    parties_after_reuse = client.get("/api/business-parties", headers=admin_hdr).json()
    assert len(parties_after_reuse) == len(parties_before)

    # 3. Brand-new Destination Party submitted by Admin without facility/eway creates one BusinessParty and avoids duplicates
    unique_party = f"  Precision   Treaters {datetime.datetime.utcnow().strftime('%H%M%S')}  "
    expected_name = " ".join(unique_party.split())
    new_dc_resp = client.post(
        "/api/outward-dcs",
        headers=admin_hdr,
        json={
            "destination_party_name": unique_party,
            "purpose": "Case Hardening Batch",
            "items": [{"catalog_id": "CAT-SH-4521", "requested_quantity": 2}],
        },
    )
    assert new_dc_resp.status_code == 201, new_dc_resp.text
    created_dc = new_dc_resp.json()
    assert created_dc["vendor_name"] == expected_name
    new_party_id = created_dc["vendor_id"]

    # Retrieve via detail & list endpoints
    detail_resp = client.get(f"/api/outward-dcs/{created_dc['id']}", headers=viewer_hdr)
    assert detail_resp.status_code == 200
    assert detail_resp.json()["vendor_name"] == expected_name
    assert detail_resp.json()["eway_bill_number"] is None

    # Re-submitting same party with lowercase/spaces reuses the newly created BusinessParty ID
    second_resp = client.post(
        "/api/outward-dcs",
        headers=staff_hdr,
        json={
            "destination_party_name": expected_name.lower(),
            "purpose": "Repeat Job",
            "items": [{"catalog_id": "CAT-SH-4521", "requested_quantity": 1}],
        },
    )
    assert second_resp.status_code == 201, second_resp.text
    assert second_resp.json()["vendor_id"] == new_party_id

    parties_final = client.get("/api/business-parties", headers=admin_hdr).json()
    assert sum(1 for p in parties_final if p["name"] == expected_name) == 1

    # Viewer can read Inward DCs and Outward DCs cleanly
    assert client.get("/api/inward-dcs", headers=viewer_hdr).status_code == 200
    assert client.get("/api/outward-dcs", headers=viewer_hdr).status_code == 200


def test_inward_dc_free_text_vendor_and_optional_eway():
    """Verify Inward DC creation without E-Way Bill Number and with Supplying Vendor free-text/reuse."""
    tokens = get_tokens()
    admin_hdr = {"Authorization": f"Bearer {tokens['admin']}"}
    staff_hdr = {"Authorization": f"Bearer {tokens['staff']}"}
    viewer_hdr = {"Authorization": f"Bearer {tokens['viewer']}"}

    # 1. Invalid / blank / XSS vendor names rejected (422)
    for bad_payload in (
        {"receiving_location_id": "PLANT-1", "purpose": "No vendor", "items": [{"catalog_id": "CAT-SH-4521", "expected_quantity": 1}]},
        {"vendor_name": "   ", "receiving_location_id": "PLANT-1", "purpose": "Blank vendor", "items": [{"catalog_id": "CAT-SH-4521", "expected_quantity": 1}]},
        {"vendor_name": "X", "receiving_location_id": "PLANT-1", "purpose": "Too short", "items": [{"catalog_id": "CAT-SH-4521", "expected_quantity": 1}]},
        {"vendor_name": "<img onerror=alert(1)>", "receiving_location_id": "PLANT-1", "purpose": "XSS", "items": [{"catalog_id": "CAT-SH-4521", "expected_quantity": 1}]},
    ):
        resp = client.post("/api/inward-dcs", headers=staff_hdr, json=bad_payload)
        assert resp.status_code == 422, f"Expected 422 for {bad_payload}, got {resp.status_code}: {resp.text}"

    # 2. Existing vendor entered via case/whitespace variant reuses BP-STEELCRAFT without duplicate BusinessParty
    parties_before = client.get("/api/business-parties", headers=admin_hdr).json()
    reuse_resp = client.post(
        "/api/inward-dcs",
        headers=staff_hdr,
        json={
            "vendor_name": "  test   vendor alloys  ",
            "receiving_location_id": "PLANT-1",
            "purpose": "Forged Blanks Lot",
            "items": [{"catalog_id": "CAT-SH-4521", "expected_quantity": 2}],
        },
    )
    assert reuse_resp.status_code == 201, reuse_resp.text
    assert reuse_resp.json()["vendor_id"] == "BP-STEELCRAFT"
    parties_after_reuse = client.get("/api/business-parties", headers=admin_hdr).json()
    assert len(parties_after_reuse) == len(parties_before)

    # 3. Brand-new vendor without eway_bill_number creates one vendor BusinessParty and associates its ID
    new_vendor = f"  Bajaj   Forge {datetime.datetime.utcnow().strftime('%H%M%S')}  "
    expected_vendor_name = " ".join(new_vendor.split())
    created_resp = client.post(
        "/api/inward-dcs",
        headers=staff_hdr,
        json={
            "vendor_name": new_vendor,
            "receiving_location_id": "PLANT-1",
            "purpose": "Incoming Raw Billets",
            "items": [{"catalog_id": "CAT-SH-4521", "expected_quantity": 3}],
        },
    )
    assert created_resp.status_code == 201, created_resp.text
    created = created_resp.json()
    assert created["vendor_name"] == expected_vendor_name
    vendor_id = created["vendor_id"]

    # Retrieve detail & list endpoints (including Viewer read)
    detail_resp = client.get(f"/api/inward-dcs/{created['id']}", headers=viewer_hdr)
    assert detail_resp.status_code == 200
    assert detail_resp.json()["vendor_name"] == expected_vendor_name
    assert detail_resp.json()["vendor_id"] == vendor_id
    assert detail_resp.json()["eway_bill_number"] is None

    # 4. Re-submitting same vendor with different letter casing reuses exact same vendor_id
    repeat_resp = client.post(
        "/api/inward-dcs",
        headers=admin_hdr,
        json={
            "vendor_name": expected_vendor_name.lower(),
            "receiving_location_id": "PLANT-1",
            "purpose": "Second Delivery",
            "items": [{"catalog_id": "CAT-SH-4521", "expected_quantity": 1}],
        },
    )
    assert repeat_resp.status_code == 201, repeat_resp.text
    assert repeat_resp.json()["vendor_id"] == vendor_id

    parties_final = client.get("/api/business-parties", headers=admin_hdr).json()
    assert sum(1 for p in parties_final if p["name"] == expected_vendor_name) == 1
    created_party = next(p for p in parties_final if p["id"] == vendor_id)
    assert created_party["type"] == "vendor"
