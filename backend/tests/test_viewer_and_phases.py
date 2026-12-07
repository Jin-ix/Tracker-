from tests.fixtures import TEST_PASSWORDS as P
"""Regression tests verifying Viewer read-only v2 access, Challan PDF fix, Search v2 DCs, and Reports v2 exports."""
import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def _login(username: str, password: str) -> dict:
    res = client.post("/api/auth/login", json={"username": username, "password": password})
    assert res.status_code == 200, f"Login failed for {username}: {res.text}"
    return {"Authorization": f"Bearer {res.cookies.get("tracker_session")}"}


def test_viewer_readonly_access_to_all_v2_modules():
    viewer_hdr = _login("viewer", P["viewer"])
    admin_hdr = _login("admin", P["admin"])

    # 1. All v2 READ endpoints must return 200 OK for Viewer
    read_endpoints = [
        "/api/reports/dashboard-summary",
        "/api/inventory/summary",
        "/api/inward-dcs",
        "/api/outward-dcs",
        "/api/stock-movements",
        "/api/stock-movements/summary",
        "/api/part-catalog",
        "/api/business-parties",
        "/api/part-units",
        "/api/part-units/PRT-2026-000001",
        "/api/locations",
        "/api/alerts",
        "/api/search?q=IN",
        "/api/reports/export?report_type=movement&format=csv",
        "/api/reports/export?report_type=stock&format=xlsx",
        "/api/reports/export?report_type=challans&format=pdf",
    ]
    for ep in read_endpoints:
        r = client.get(ep, headers=viewer_hdr)
        assert r.status_code == 200, f"Viewer blocked from read endpoint {ep}: {r.status_code} {r.text}"

    # 2. Viewer MUST BE BLOCKED (403) from EVERY create, edit, delete, receive, dispatch, print, upload
    forbidden_writes = [
        ("POST", "/api/part-catalog", {"part_number": "V-BLK-1", "name": "Blocked", "material": "Steel"}),
        ("PUT", "/api/part-catalog/CAT-SH-4521", {"name": "Tampered"}),
        ("POST", "/api/business-parties", {"code": "V-BP-1", "name": "Blocked", "type": "vendor"}),
        ("PUT", "/api/business-parties/BP-STEELCRAFT", {"name": "Tampered"}),
        ("POST", "/api/inward-dcs", {"vendor_id": "BP-STEELCRAFT", "receiving_location_id": "PLANT-1", "purpose": "Test", "items": [{"catalog_id": "CAT-SH-4521", "expected_quantity": 1}]}),
        ("POST", "/api/inward-dcs/IN-DC-2026-0001/receipts", {"inward_dc_item_id": 1, "serial_number": "SN-V", "lot_number": "L-V"}),
        ("POST", "/api/outward-dcs", {"vendor_id": "BP-PRECISION", "from_location_id": "PLANT-1", "purpose": "Test", "items": [{"catalog_id": "CAT-SH-4521", "requested_quantity": 1}]}),
        ("POST", "/api/outward-dcs/OUT-DC-2026-0001/allocations", {"outward_dc_item_id": 1, "part_unit_id": "PRT-2026-000001", "inward_unit_receipt_id": "REC-2026-000001"}),
        ("POST", "/api/part-units/register", {"catalog_id": "CAT-SH-4521", "serial_number": "SN-V2", "lot_number": "LOT-V2", "current_location_id": "PLANT-1"}),
        ("POST", "/api/part-units/PRT-2026-000001/dispatch", {"create_new_dc": True, "destination_party_id": "BP-PRECISION", "quantity": 1}),
        ("POST", "/api/part-units/PRT-2026-000001/return", {"quantity": 1, "condition": "OK"}),
        ("POST", "/api/part-units/PRT-2026-000001/lifecycle", {"action": "inspect", "inspection_result": "Passed"}),
        ("GET", "/api/part-units/PRT-2026-000001/label.pdf", None),
        ("POST", "/api/locations", {"id": "LOC-V", "name": "Blocked Loc", "type": "warehouse"}),
        ("PUT", "/api/locations/PLANT-1", {"name": "Tampered"}),
        ("DELETE", "/api/locations/PLANT-1", None),
        ("POST", "/api/users", {"name": "Blocked", "username": "blk_u", "password": "pw", "role": "staff"}),
        ("PUT", "/api/settings/company_details", {"value": {"name": "Hack"}}),
    ]
    for method, url, payload in forbidden_writes:
        if method == "POST":
            r = client.post(url, headers=viewer_hdr, json=payload)
        elif method == "PUT":
            r = client.put(url, headers=viewer_hdr, json=payload)
        elif method == "DELETE":
            r = client.delete(url, headers=viewer_hdr)
        else:
            r = client.get(url, headers=viewer_hdr)
        assert r.status_code == 403, f"Viewer NOT blocked on {method} {url}: got {r.status_code} {r.text}"

    # 3. Verify Outward Challan PDF generation + Search v2 DCs + Catalog/Party PUT for Admin
    r_dc = client.post(
        "/api/outward-dcs",
        headers=admin_hdr,
        json={
            "vendor_id": "BP-PRECISION",
            "from_location_id": "PLANT-1",
            "purpose": "Regression Challan PDF Test",
            "eway_bill_number": "EWB-REG-1001",
            "items": [{"catalog_id": "CAT-SH-4521", "requested_quantity": 1}],
        },
    )
    assert r_dc.status_code == 201, r_dc.text
    dc_id = r_dc.json()["id"]
    dc_num = r_dc.json()["dc_number"]

    # Viewer CAN download Outward Challan PDF read-only and it returns valid PDF bytes
    r_pdf = client.get(f"/api/outward-dcs/{dc_id}/challan.pdf", headers=viewer_hdr)
    assert r_pdf.status_code == 200, f"Challan PDF failed: {r_pdf.status_code} {r_pdf.text}"
    assert r_pdf.content.startswith(b"%PDF-"), "Challan PDF output missing %PDF- header"

    # Global search finds both InwardDC and OutwardDC
    r_search = client.get(f"/api/search?q={dc_num}", headers=viewer_hdr)
    assert r_search.status_code == 200
    assert any(d["dc_number"] == dc_num for d in r_search.json().get("outward_dcs", []))

    # Admin can update Catalog and Business Party via PUT
    r_cat_put = client.put("/api/part-catalog/CAT-SH-4521", headers=admin_hdr, json={"min_stock_level": 7})
    assert r_cat_put.status_code == 200
    assert r_cat_put.json()["min_stock_level"] == 7

    r_bp_put = client.put("/api/business-parties/BP-PRECISION", headers=admin_hdr, json={"contact_person": "Updated QA Contact"})
    assert r_bp_put.status_code == 200
    assert r_bp_put.json()["contact_person"] == "Updated QA Contact"


def test_inventory_matrix_live_db_and_no_locations():
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from app.database import Base, get_db
    from app.models import User

    admin_hdr = _login("admin", P["admin"])
    viewer_hdr = _login("viewer", P["viewer"])
    op_hdr = _login("operator1", P["operator1"])

    # RBAC checks (use fresh TestClient without session cookies for anonymous check)
    anon_client = TestClient(app)
    assert anon_client.get("/api/inventory/summary").status_code == 401
    assert client.get("/api/inventory/summary", headers=op_hdr).status_code == 403

    r_admin = client.get("/api/inventory/summary", headers=admin_hdr)
    r_viewer = client.get("/api/inventory/summary", headers=viewer_hdr)
    assert r_admin.status_code == 200
    assert r_viewer.status_code == 200

    payload = r_admin.json()
    # Locations must be completely removed from Inventory Matrix response
    assert "locations" not in payload
    assert "overall" in payload
    assert "items" in payload
    assert payload["total_items"] == len(payload["items"])

    overall = payload["overall"]
    for key in (
        "total_parts",
        "total_catalog_parts",
        "total_units",
        "available_stock",
        "allocated_stock",
        "inward_quantity",
        "outward_quantity",
    ):
        assert key in overall and isinstance(overall[key], int)

    # Record a genuine inward receipt and verify Inventory Matrix counts update live
    r_in = client.post(
        "/api/inward-dcs",
        headers=admin_hdr,
        json={
            "vendor_name": "Matrix Live Vendor",
            "receiving_location_id": "PLANT-1",
            "purpose": "Inventory Matrix Live Verification",
            "items": [{"catalog_id": "CAT-SH-4521", "expected_quantity": 1}],
        },
    )
    assert r_in.status_code == 201, r_in.text
    in_dc_id = r_in.json()["id"]
    in_item_id = r_in.json()["items"][0]["id"]

    r_rec = client.post(
        f"/api/inward-dcs/{in_dc_id}/receipts",
        headers=admin_hdr,
        json={
            "inward_dc_item_id": in_item_id,
            "serial_number": "SN-MATRIX-001",
            "lot_number": "LOT-MATRIX-001",
            "condition": "OK",
            "inspection_status": "Passed",
        },
    )
    assert r_rec.status_code == 201, r_rec.text
    new_uid = r_rec.json()["uid"]

    r_after = client.get("/api/inventory/summary", headers=admin_hdr)
    assert r_after.status_code == 200
    after = r_after.json()
    assert after["overall"]["total_units"] == overall["total_units"] + 1
    assert after["overall"]["inward_quantity"] == overall["inward_quantity"] + 1

    r_filtered = client.get(f"/api/inventory/summary?search={new_uid}", headers=admin_hdr)
    assert r_filtered.status_code == 200
    matched = r_filtered.json()["items"]
    assert len(matched) == 1
    assert matched[0]["uid"] == new_uid
    assert matched[0]["vendor_name"] == "Matrix Live Vendor"
    assert matched[0]["inward_quantity"] == 1

    # Empty database must return empty items and zero statistics (no dummy fallback data)
    from sqlalchemy.pool import StaticPool
    from app.rbac import require_admin_or_viewer

    mem_engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=mem_engine)
    EmptySession = sessionmaker(bind=mem_engine)
    empty_db = EmptySession()
    try:
        def _override_db():
            yield empty_db

        def _override_user():
            return User(id="USR-EMPTY-ADMIN", name="Empty Admin", username="admin", role="admin", active=True)

        app.dependency_overrides[get_db] = _override_db
        app.dependency_overrides[require_admin_or_viewer] = _override_user
        r_empty = client.get("/api/inventory/summary", headers=admin_hdr)
        assert r_empty.status_code == 200
        empty_payload = r_empty.json()
        assert empty_payload["items"] == []
        assert empty_payload["total_items"] == 0
        assert empty_payload["overall"]["total_parts"] == 0
        assert empty_payload["overall"]["total_units"] == 0
        assert empty_payload["overall"]["available_stock"] == 0
        assert empty_payload["overall"]["allocated_stock"] == 0
        assert empty_payload["overall"]["inward_quantity"] == 0
        assert empty_payload["overall"]["outward_quantity"] == 0
    finally:
        app.dependency_overrides.pop(get_db, None)
        app.dependency_overrides.pop(require_admin_or_viewer, None)
        empty_db.close()
        mem_engine.dispose()
