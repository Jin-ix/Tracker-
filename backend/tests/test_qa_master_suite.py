from tests.fixtures import TEST_PASSWORDS as P
import uuid
import datetime
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.main import app
from app.auth import create_access_token
from app.database import SessionLocal
from app.seed import seed_database

client = TestClient(app)


@pytest.fixture(scope="module", autouse=True)
def _ensure_seeded():
    seed_database()


def _login(username: str, password: str) -> dict:
    r = client.post("/api/auth/login", json={"username": username, "password": password})
    assert r.status_code == 200, f"Login failed for {username}: {r.text}"
    return {"Authorization": f"Bearer {r.cookies.get("tracker_session")}"}


def test_security_auth_unauthenticated_and_expired_token():
    # Direct API access without token -> 401
    for ep in ["/api/parts", "/api/part-units", "/api/inward-dcs", "/api/outward-dcs", "/api/users", "/api/settings"]:
        assert client.get(ep).status_code == 401

    # Invalid credentials -> 401
    bad_login = client.post("/api/auth/login", json={"username": "admin", "password": "WrongPassword!"})
    assert bad_login.status_code == 401

    # Expired token -> 401
    expired = create_access_token({"sub": "admin", "role": "admin"}, expires_delta=datetime.timedelta(minutes=-5))
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {expired}"}).status_code == 401


def test_security_rbac_escalation_and_facility_isolation():
    op1_hdr = _login("operator1", P["operator1"])  # Assigned PLANT-1
    op2_hdr = _login("operator2", P["operator2"])  # Assigned WH-CENTRAL
    viewer_hdr = _login("viewer", P["viewer"])

    # Staff/Operator blocked from Admin settings, users, catalog creation, business-party creation
    assert client.get("/api/settings", headers=op1_hdr).status_code == 403
    assert client.post("/api/business-parties", headers=op1_hdr, json={
        "code": "ESC-1", "name": "Esc Party", "type": "vendor"
    }).status_code == 403
    assert client.post("/api/part-catalog", headers=op1_hdr, json={
        "part_number": "ESC-PN", "name": "Esc Part", "material": "Steel"
    }).status_code == 403

    # Viewer blocked from ALL mutations (register, inward, outward, attachments, settings)
    assert client.post("/api/part-units/register", headers=viewer_hdr, json={
        "catalog_id": "CAT-SH-4521", "serial_number": "SN-V", "lot_number": "LOT-V", "current_location_id": "PLANT-1"
    }).status_code == 403
    assert client.post("/api/inward-dcs", headers=viewer_hdr, json={
        "vendor_id": "BP-001", "receiving_location_id": "PLANT-1", "items": []
    }).status_code == 403

    # Operator1 (PLANT-1) CANNOT register or dispatch or create Inward DC at WH-CENTRAL
    assert client.post("/api/part-units/register", headers=op1_hdr, json={
        "catalog_id": "CAT-SH-4521", "serial_number": "SN-X1", "lot_number": "LOT-X1", "current_location_id": "WH-CENTRAL"
    }).status_code == 403

    # Operator2 (WH-CENTRAL) CANNOT create Inward DC at PLANT-1
    assert client.post("/api/inward-dcs", headers=op2_hdr, json={
        "vendor_id": "BP-VEND-APEX", "receiving_location_id": "PLANT-1", "items": []
    }).status_code == 403


def test_security_sqli_probes_and_malicious_upload_blocking():
    admin_hdr = _login("admin", P["admin"])

    # SQL injection probes in search and login
    sqli_login = client.post("/api/auth/login", json={"username": "admin' OR '1'='1", "password": "' OR '1'='1"})
    assert sqli_login.status_code == 401

    sqli_search = client.get("/api/search", params={"q": "' UNION SELECT username, password_hash FROM users --"}, headers=admin_hdr)
    assert sqli_search.status_code == 200
    assert "password_hash" not in sqli_search.text

    # Malicious HTML/SVG/EXE upload blocked with 400
    for bad_name, content_type in [
        ("xss.html", "text/html"),
        ("payload.svg", "image/svg+xml"),
        ("../../evil.js", "application/javascript"),
    ]:
        r_bad = client.post(
            "/api/attachments/upload",
            headers=admin_hdr,
            data={"entity_type": "part_unit", "entity_id": "PRT-NONEXISTENT", "doc_type": "photo"},
            files={"file": (bad_name, b"<script>alert(1)</script>", content_type)},
        )
        assert r_bad.status_code == 400, f"Expected 400 for {bad_name}, got {r_bad.status_code}: {r_bad.text}"

    # A valid PNG uploads successfully when attached to an existing record. Stored files are
    # private: anonymous access is denied and authenticated access is hardened.
    import io
    from PIL import Image

    buf = io.BytesIO()
    Image.new("RGB", (4, 4), color=(15, 23, 42)).save(buf, format="PNG")
    r_ok = client.post(
        "/api/attachments/upload",
        headers=admin_hdr,
        data={"entity_type": "part_unit", "entity_id": "PRT-2026-000001", "doc_type": "photo"},
        files={"file": ("../dir_traversal_safe.png", buf.getvalue(), "image/png")},
    )
    assert r_ok.status_code == 201, r_ok.text
    att_url = r_ok.json()["url"]
    assert ".." not in att_url
    assert TestClient(app).get(att_url).status_code == 401  # anonymous: no session cookie
    f_res = client.get(att_url, headers=admin_hdr)
    assert f_res.status_code == 200
    assert f_res.headers.get("x-content-type-options") == "nosniff"
    assert "sandbox" in (f_res.headers.get("content-security-policy") or "")


def test_validation_quantities_over_receipt_and_wrong_catalog():
    admin_hdr = _login("admin", P["admin"])
    op1_hdr = _login("operator1", P["operator1"])
    tag = uuid.uuid4().hex[:6].upper()

    # Create dual-role party & 2 catalog parts
    party_code = f"DUAL-{tag}"
    p_res = client.post("/api/business-parties", headers=admin_hdr, json={
        "code": party_code, "name": f"Dual Mfg {tag}", "type": "both", "contact_person": "QA Eng"
    })
    assert p_res.status_code == 201
    party_id = p_res.json()["id"]

    cat_a = f"PN-QA-A-{tag}"
    cat_b = f"PN-QA-B-{tag}"
    r_ca = client.post("/api/part-catalog", headers=admin_hdr, json={"part_number": cat_a, "name": "Shaft QA", "material": "EN8"})
    r_cb = client.post("/api/part-catalog", headers=admin_hdr, json={"part_number": cat_b, "name": "Gear QA", "material": "EN24"})
    assert r_ca.status_code == 201 and r_cb.status_code == 201
    cat_a_id, cat_b_id = r_ca.json()["id"], r_cb.json()["id"]

    # Zero & negative quantities rejected with 422
    assert client.post("/api/part-units/register", headers=op1_hdr, json={
        "catalog_id": cat_a_id, "serial_number": "SN-0", "lot_number": "LOT-0",
        "current_location_id": "PLANT-1", "quantity": 0
    }).status_code == 422

    assert client.post("/api/inward-dcs", headers=op1_hdr, json={
        "vendor_id": party_id, "receiving_location_id": "PLANT-1",
        "items": [{"catalog_id": cat_a_id, "expected_quantity": -3}]
    }).status_code == 422

    assert client.post("/api/outward-dcs", headers=op1_hdr, json={
        "vendor_id": party_id, "from_location_id": "PLANT-1",
        "items": [{"catalog_id": cat_a_id, "requested_quantity": 0}]
    }).status_code == 422

    # Inward DC with expected_quantity=1
    dc_num = f"IN/QA/{tag}"
    in_dc = client.post("/api/inward-dcs", headers=op1_hdr, json={
        "dc_number": dc_num, "vendor_id": party_id, "client_id": party_id,
        "receiving_location_id": "PLANT-1", "purpose": "QA Receiving Test",
        "items": [{"catalog_id": cat_a_id, "expected_quantity": 1, "item_purpose": "Raw Shaft"}]
    })
    assert in_dc.status_code == 201
    in_dc_id = in_dc.json()["id"]
    in_item_id = in_dc.json()["items"][0]["id"]

    # Duplicate DC number rejected 400
    assert client.post("/api/inward-dcs", headers=op1_hdr, json={
        "dc_number": dc_num, "vendor_id": party_id, "receiving_location_id": "PLANT-1",
        "items": [{"catalog_id": cat_a_id, "expected_quantity": 1}]
    }).status_code == 400

    # Receive 1 unit cleanly -> DC Completed
    rec1 = client.post(f"/api/inward-dcs/{in_dc_id}/receipts", headers=op1_hdr, json={
        "inward_dc_item_id": in_item_id, "serial_number": f"SN-A-{tag}", "lot_number": f"LOT-A-{tag}",
        "condition": "OK", "inspection_status": "Passed"
    })
    assert rec1.status_code == 201
    unit_uid = rec1.json()["uid"]
    receipt_id = rec1.json()["receipt_id"]

    # Over-receiving 2nd unit beyond expected_quantity=1 rejected 400
    over_rec = client.post(f"/api/inward-dcs/{in_dc_id}/receipts", headers=op1_hdr, json={
        "inward_dc_item_id": in_item_id, "serial_number": f"SN-A2-{tag}", "lot_number": f"LOT-A2-{tag}",
        "condition": "OK", "inspection_status": "Passed"
    })
    assert over_rec.status_code == 400

    # Outward DC for catalog B (wrong catalog!) rejects unit_uid belonging to catalog A
    out_wrong = client.post("/api/outward-dcs", headers=op1_hdr, json={
        "vendor_id": party_id, "from_location_id": "PLANT-1", "purpose": "Wrong Catalog Check",
        "items": [{"catalog_id": cat_b_id, "requested_quantity": 1}]
    })
    assert out_wrong.status_code == 201
    wrong_alloc = client.post(f"/api/outward-dcs/{out_wrong.json()['id']}/allocations", headers=op1_hdr, json={
        "outward_dc_item_id": out_wrong.json()["items"][0]["id"],
        "part_unit_id": unit_uid,
        "inward_unit_receipt_id": receipt_id,
    })
    assert wrong_alloc.status_code == 400

    # Register Available unit under catalog A and confirm catalog in_stock_units counts BOTH In Stock + Available!
    reg_b = client.post("/api/part-units/register", headers=op1_hdr, json={
        "catalog_id": cat_a_id, "serial_number": f"SN-AV-{tag}", "lot_number": f"LOT-AV-{tag}",
        "current_location_id": "PLANT-1", "purpose": "Catalog In-Stock Rollup Check"
    })
    assert reg_b.status_code == 201
    cat_check = client.get(f"/api/part-catalog/{cat_a_id}", headers=admin_hdr)
    assert cat_check.status_code == 200
    assert cat_check.json()["total_units"] == 2
    assert cat_check.json()["in_stock_units"] == 2  # 1 In Stock + 1 Available

    # Valid Outward DC for catalog A with requested_quantity=1 & expected_return_date
    out_ok = client.post("/api/outward-dcs", headers=op1_hdr, json={
        "vendor_id": party_id, "client_id": party_id, "from_location_id": "PLANT-1",
        "purpose": "Heat Treatment", "expected_return_date": "2026-12-25T00:00:00",
        "items": [{"catalog_id": cat_a_id, "requested_quantity": 1, "item_purpose": "Subcontract HT"}]
    })
    assert out_ok.status_code == 201
    out_dc_id = out_ok.json()["id"]
    out_item_id = out_ok.json()["items"][0]["id"]

    # Allocate unit_uid once -> 201
    alloc1 = client.post(f"/api/outward-dcs/{out_dc_id}/allocations", headers=op1_hdr, json={
        "outward_dc_item_id": out_item_id, "part_unit_id": unit_uid, "inward_unit_receipt_id": receipt_id
    })
    assert alloc1.status_code == 201

    # Duplicate dispatch of same receipt/unit OR over-allocation rejected -> 400
    alloc_dup = client.post(f"/api/outward-dcs/{out_dc_id}/allocations", headers=op1_hdr, json={
        "outward_dc_item_id": out_item_id, "part_unit_id": unit_uid, "inward_unit_receipt_id": receipt_id
    })
    assert alloc_dup.status_code == 400

    # Return unit via new Inward DC closes the open allocation automatically
    ret_dc = client.post("/api/inward-dcs", headers=op1_hdr, json={
        "vendor_id": party_id, "receiving_location_id": "PLANT-1", "purpose": "Return After HT",
        "items": [{"catalog_id": cat_a_id, "expected_quantity": 1}]
    })
    assert ret_dc.status_code == 201
    ret_rec = client.post(f"/api/inward-dcs/{ret_dc.json()['id']}/receipts", headers=op1_hdr, json={
        "inward_dc_item_id": ret_dc.json()["items"][0]["id"],
        "part_unit_id": unit_uid, "condition": "OK", "inspection_status": "Passed"
    })
    assert ret_rec.status_code == 201
    outstanding = client.get(f"/api/part-units/{unit_uid}/outstanding-dispatches", headers=op1_hdr)
    assert outstanding.status_code == 200
    assert len(outstanding.json()) == 0
    # Dossier shows INWARD, OUTWARD, RETURN movements
    dossier = client.get(f"/api/part-units/{unit_uid}", headers=op1_hdr)
    assert dossier.status_code == 200
    mv_types = [m["movement_type"] for m in dossier.json()["movement_history"]]
    assert "INWARD" in mv_types and "OUTWARD" in mv_types and "RETURN" in mv_types


def test_qr_tamper_detection_and_db_append_only_integrity():
    admin_hdr = _login("admin", P["admin"])
    op1_hdr = _login("operator1", P["operator1"])
    tag = uuid.uuid4().hex[:6].upper()

    cat_res = client.post("/api/part-catalog", headers=admin_hdr, json={
        "part_number": f"PN-TAMP-{tag}", "name": "Tamper Shaft", "material": "EN8"
    })
    assert cat_res.status_code == 201
    cat_id = cat_res.json()["id"]

    reg = client.post("/api/part-units/register", headers=op1_hdr, json={
        "catalog_id": cat_id,
        "serial_number": f"SN-TAMP-{tag}",
        "lot_number": f"LOT-TAMP-{tag}",
        "current_location_id": "PLANT-1",
    })
    assert reg.status_code == 201
    qr_payload = reg.json()["qr_payload"]
    assert qr_payload.startswith("PT2|")

    # Tamper last 2 signature chars -> 400 + Alert raised
    tampered = qr_payload[:-2] + ("AA" if not qr_payload.endswith("AA") else "BB")
    bad_scan = client.post("/api/scans/verify-code", headers=op1_hdr, json={"qr_payload": tampered})
    assert bad_scan.status_code == 400
    alerts = client.get("/api/alerts", headers=admin_hdr).json()
    assert any(a["type"] == "invalid_code" for a in alerts)

    # DB triggers reject direct DELETE / UPDATE on stock_movements
    db = SessionLocal()
    try:
        mv_id = db.execute(text("SELECT id FROM stock_movements ORDER BY id DESC LIMIT 1")).scalar()
        assert mv_id is not None
        with pytest.raises(Exception):
            db.execute(text("DELETE FROM stock_movements WHERE id = :id"), {"id": mv_id})
            db.commit()
        db.rollback()
    finally:
        db.close()
