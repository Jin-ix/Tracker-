import requests

BASE = "http://127.0.0.1:8001/api"

# 1. Login
r_login = requests.post(f"{BASE}/auth/login", json={"username": "admin", "password": "Admin@123"})
assert r_login.status_code == 200, f"Login failed: {r_login.text}"
token = r_login.json()["access_token"]
headers = {"Authorization": f"Bearer {token}"}
print("1. Admin authenticated successfully against Supabase PostgreSQL.")

# 2. Create Business Party
party_data = {
    "code": "VENDOR-TEST-1",
    "name": "Tata Special Alloys Ltd",
    "type": "both",
    "contact_person": "Vikram Sethi",
    "email": "vikram@tatasteel.com",
    "phone": "+91 98200 11223",
    "address": "Jamshedpur Industrial Zone",
    "gst_number": "20AAACT2727Q1ZG"
}
r_party = requests.post(f"{BASE}/business-parties", headers=headers, json=party_data)
assert r_party.status_code == 201, f"Party creation failed: {r_party.text}"
party_id = r_party.json()["id"]
print(f"2. Business Party created in Supabase: {party_id} ({party_data['name']})")

# 3. Create Part Catalog
cat_data = {
    "part_number": "SH-9001",
    "name": "Heavy Duty Splined Propeller Shaft",
    "revision": "A",
    "material": "42CrMo4 Forged Alloy",
    "description": "High-torque precision splined propeller shaft for heavy commercial vehicles.",
    "uom": "Unit",
    "min_stock_level": 5
}
r_cat = requests.post(f"{BASE}/part-catalog", headers=headers, json=cat_data)
assert r_cat.status_code == 201, f"Catalog creation failed: {r_cat.text}"
cat_id = r_cat.json()["id"]
print(f"3. Part Catalog item created in Supabase: {cat_id} ({cat_data['part_number']})")

# 4. Create Inward DC
in_dc_data = {
    "vendor_id": party_id,
    "receiving_location_id": "PLANT-1",
    "purpose": "First Live Batch Forgings Inward",
    "items": [
        {
            "catalog_id": cat_id,
            "expected_quantity": 2,
            "item_purpose": "Forged Blanks for Splining Line"
        }
    ]
}
r_in = requests.post(f"{BASE}/inward-dcs", headers=headers, json=in_dc_data)
assert r_in.status_code == 201, f"Inward DC failed: {r_in.text}"
in_dc = r_in.json()
in_dc_id = in_dc["id"]
in_item_id = in_dc["items"][0]["id"]
print(f"4. Inward DC created in Supabase: {in_dc['dc_number']} (ID: {in_dc_id})")

# 5. Receive Unit (Generates permanent UID + QR payload + Append-Only Stock Movement)
rec_data = {
    "inward_dc_item_id": in_item_id,
    "serial_number": "SN-LIVE-001",
    "lot_number": "LOT-2026-LIVE",
    "condition": "OK",
    "inspection_status": "Passed",
    "inspection_notes": "Metallurgical inspection and dimensional runout within 0.005mm."
}
r_rec = requests.post(f"{BASE}/inward-dcs/{in_dc_id}/receipts", headers=headers, json=rec_data)
assert r_rec.status_code == 201, f"Unit receipt failed: {r_rec.text}"
rec_res = r_rec.json()
uid = rec_res["uid"]
receipt_id = rec_res["receipt_id"]
print(f"5. Unit received & tagged in Supabase: UID={uid}, ReceiptID={receipt_id}, Status={rec_res['status']}")

# 6. Verify Part Unit Traceability Dossier
r_dossier = requests.get(f"{BASE}/part-units/{uid}", headers=headers)
assert r_dossier.status_code == 200, f"Dossier fetch failed: {r_dossier.text}"
dossier = r_dossier.json()
assert dossier["current_status"] == "In Stock"
assert len(dossier["stock_movements"]) >= 1
print(f"6. Authoritative Part Dossier verified: Current Status='{dossier['current_status']}', Movements={len(dossier['stock_movements'])}")

# 7. Create Outward DC & Allocate
out_dc_data = {
    "vendor_id": party_id,
    "from_location_id": "PLANT-1",
    "purpose": "Dispatch to Surface Nitriding Line",
    "items": [
        {
            "catalog_id": cat_id,
            "requested_quantity": 1
        }
    ]
}
r_out = requests.post(f"{BASE}/outward-dcs", headers=headers, json=out_dc_data)
assert r_out.status_code == 201, f"Outward DC failed: {r_out.text}"
out_dc = r_out.json()
out_dc_id = out_dc["id"]
out_item_id = out_dc["items"][0]["id"]
print(f"7. Outward DC created in Supabase: {out_dc['dc_number']}")

# 8. Allocate unit linking source inward receipt
alloc_data = {
    "outward_dc_item_id": out_item_id,
    "part_unit_id": uid,
    "inward_unit_receipt_id": receipt_id
}
r_alloc = requests.post(f"{BASE}/outward-dcs/{out_dc_id}/allocations", headers=headers, json=alloc_data)
assert r_alloc.status_code == 201, f"Allocation failed: {r_alloc.text}"
print(f"8. Unit allocated and dispatched in Supabase on DC {out_dc['dc_number']}")

# 9. Verify duplicate dispatch protection
r_dup = requests.post(f"{BASE}/outward-dcs/{out_dc_id}/allocations", headers=headers, json=alloc_data)
assert r_dup.status_code == 400, f"Duplicate dispatch was NOT blocked! Status: {r_dup.status_code}"
print(f"9. Duplicate dispatch correctly blocked by Supabase backend: {r_dup.json()['detail']}")

# 10. Check live stock movements
r_movements = requests.get(f"{BASE}/stock-movements", headers=headers)
assert r_movements.status_code == 200
print(f"10. Total append-only movements in Supabase ledger: {len(r_movements.json())}")

print("\n=== ALL LIVE SUPABASE POSTGRESQL WORKFLOWS VERIFIED 100% OPERATIONAL ===")
