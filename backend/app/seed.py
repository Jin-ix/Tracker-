import uuid
import datetime
from sqlalchemy.orm import Session
from app.database import SessionLocal, Base, engine, setup_db_triggers
from app.models import (
    User, UserRole, Location, LocationType, Part, PartStatus, QualityStatus,
    Shipment, ShipmentItem, ShipmentStatus, ScanEvent, Alert, SystemSetting,
    BusinessParty, BusinessPartyType, PartCatalog, PartUnit, InwardDC,
    InwardDCItem, InwardUnitReceipt, OutwardDC, OutwardDCItem,
    OutwardUnitAllocation, StockMovement, Attachment, ItemCondition
)
from app.auth import hash_password
from app.qr_payload import build_qr_payload
from app.config import settings
from app.routers.settings import DEFAULT_SETTINGS

def seed_database():
    Base.metadata.create_all(bind=engine)
    setup_db_triggers(engine)
    db = SessionLocal()

    # 1. Seed Locations (6 locations)
    if db.query(Location).count() == 0:
        print("Seeding locations...")
        locations = [
            Location(id="SUPP-01", name="Steelcraft Alloys & Forgings", type=LocationType.SUPPLIER.value, address="GIDC Estate, Phase 1, Vadodara", contact="Rajesh Patel (+91 98250 11223)", active=True),
            Location(id="PLANT-1", name="Main Machining Plant", type=LocationType.PLANT.value, address="Plot 42, Bhosari MIDC, Pune", contact="Anil Shinde (+91 94220 33445)", active=True),
            Location(id="PLANT-2", name="Heat Treatment & Finishing Plant", type=LocationType.PLANT.value, address="Plot 108, Chakan MIDC Phase 2, Pune", contact="Vikram Rao (+91 97660 55667)", active=True),
            Location(id="WH-CENTRAL", name="Central Parts Warehouse", type=LocationType.WAREHOUSE.value, address="Wagholi Logistics Park, Pune", contact="Sanjay Mehta (+91 93710 77889)", active=True),
            Location(id="CUST-AUTO", name="Apex Motors Assembly Plant", type=LocationType.CUSTOMER.value, address="Auto Hub, Sanand, Gujarat", contact="Devendra Shah (+91 99090 99001)", active=True),
            Location(id="DEPT-QC", name="Central Quality & Metrology Lab", type=LocationType.DEPARTMENT.value, address="Tech Center, Bhosari MIDC, Pune", contact="Dr. Arvind Joshi (+91 98810 12345)", active=True),
        ]
        for loc in locations:
            db.add(loc)
        db.commit()

    # 2. Seed Users
    if db.query(User).count() == 0:
        print("Seeding users...")
        users = [
            User(
                id="USR-ADMIN-01",
                name="Ramesh Kulkarni (Operations Manager)",
                username="admin",
                password_hash=hash_password("Admin@123"),
                role=UserRole.ADMIN.value,
                assigned_locations=["PLANT-1", "PLANT-2", "WH-CENTRAL", "SUPP-01", "CUST-AUTO", "DEPT-QC"],
                active=True
            ),
            User(
                id="USR-VIEWER-01",
                name="Sunita Deshmukh (Auditor)",
                username="viewer",
                password_hash=hash_password("Viewer@123"),
                role=UserRole.VIEWER.value,
                assigned_locations=["PLANT-1", "WH-CENTRAL"],
                active=True
            ),
            User(
                id="USR-OP-01",
                name="Mahesh Pawar (Plant 1 Operator)",
                username="operator1",
                password_hash=hash_password("1234"),
                role=UserRole.STAFF.value, # Staff role with dual inward/outward access
                assigned_locations=["PLANT-1"],
                active=True
            ),
            User(
                id="USR-OP-02",
                name="Ganesh Jadhav (Warehouse Operator)",
                username="operator2",
                password_hash=hash_password("5678"),
                role=UserRole.STAFF.value, # Staff role with dual inward/outward access
                assigned_locations=["WH-CENTRAL"],
                active=True
            )
        ]
        for u in users:
            db.add(u)
        db.commit()

    # 3. Seed System Settings
    if db.query(SystemSetting).count() == 0:
        for k, v in DEFAULT_SETTINGS.items():
            db.add(SystemSetting(key=k, value=v))
        db.commit()

    print("Database initialization completed with zero dummy operational data.")
    db.close()

def seed_demo_data():
    """Optional helper for local demonstration mocks only. NOT executed in live environment."""
    db = SessionLocal()

    # 4. Seed Business Parties (Clients & Vendors)
    if db.query(BusinessParty).count() == 0:
        print("Seeding demo business parties...")
        parties = [
            BusinessParty(
                id="BP-STEELCRAFT",
                code="STEELCRAFT",
                name="Steelcraft Alloys & Forgings",
                type=BusinessPartyType.VENDOR.value,
                contact_person="Rajesh Patel",
                email="sales@steelcraft.co.in",
                phone="+91 98250 11223",
                address="GIDC Estate, Phase 1, Vadodara, Gujarat",
                gst_number="24AABCS1429B1Z8",
                active=True
            ),
            BusinessParty(
                id="BP-TATA",
                code="TATA-STEEL",
                name="Tata Special Steels Ltd",
                type=BusinessPartyType.VENDOR.value,
                contact_person="Ravi Sharma",
                email="orders@tatasteel.com",
                phone="+91 98200 11223",
                address="Industrial Area, Jamshedpur, Jharkhand",
                gst_number="20AAACT2727Q1ZG",
                active=True
            ),
            BusinessParty(
                id="BP-APEX",
                code="APEX-MOTORS",
                name="Apex Motors Assembly Plant",
                type=BusinessPartyType.CLIENT.value,
                contact_person="Devendra Shah",
                email="procurement@apexmotors.in",
                phone="+91 99090 99001",
                address="Plot 55, Auto Hub, Sanand, Gujarat",
                gst_number="24AABCA5512D1ZW",
                active=True
            ),
            BusinessParty(
                id="BP-BHARAT",
                code="BHARAT-MOTORS",
                name="Bharat Heavy Motors Ltd",
                type=BusinessPartyType.CLIENT.value,
                contact_person="K. R. Raman",
                email="logistics@bharatmotors.co.in",
                phone="+91 94440 22334",
                address="Ambattur Industrial Estate, Chennai, Tamil Nadu",
                gst_number="33AABCB8819E1ZM",
                active=True
            ),
            BusinessParty(
                id="BP-PRECISION",
                code="PRECISION-TOOLS",
                name="Precision Machining & Jobwork Partners",
                type=BusinessPartyType.BOTH.value,
                contact_person="Vikas Joshi",
                email="operations@precisiontooling.in",
                phone="+91 98810 55667",
                address="Sector 10, Bhosari MIDC, Pune, Maharashtra",
                gst_number="27AABCP9912F1ZK",
                active=True
            )
        ]
        for p in parties:
            db.add(p)
        db.commit()

    # 5. Seed Part Catalog
    if db.query(PartCatalog).count() == 0:
        print("Seeding part catalogue...")
        catalogue = [
            PartCatalog(
                id="CAT-SH-4521",
                part_number="SH-4521",
                name="Drive Shaft Splined",
                revision="B",
                material="EN8 / 42CrMo4 Alloy",
                description="Precision machined spline drive shaft for commercial power transmission.",
                uom="Unit",
                drawing_url="/drawings/SH-4521-RevB.pdf",
                min_stock_level=5
            ),
            PartCatalog(
                id="CAT-PN-1044",
                part_number="PN-1044",
                name="Spur Pinion Gear",
                revision="A",
                material="20MnCr5 Case Hardened Alloy",
                description="Case carburized spur pinion gear with ground teeth profile.",
                uom="Unit",
                drawing_url="/drawings/PN-1044-RevA.pdf",
                min_stock_level=10
            ),
            PartCatalog(
                id="CAT-FL-8812",
                part_number="FL-8812",
                name="Coupling Flange",
                revision="C",
                material="Cast Iron FG260 / SS316L",
                description="High tensile ductile iron coupling flange for hydraulic driveline.",
                uom="Unit",
                drawing_url="/drawings/FL-8812-RevC.pdf",
                min_stock_level=8
            ),
            PartCatalog(
                id="CAT-AX-3301",
                part_number="AX-3301",
                name="Front Axle Spindle",
                revision="C",
                material="42CrMo4 Forged Steel",
                description="Heavy duty forged front axle stub spindle with induction hardened journal.",
                uom="Unit",
                drawing_url="/drawings/AX-3301-RevC.pdf",
                min_stock_level=6
            ),
            PartCatalog(
                id="CAT-HB-9021",
                part_number="HB-9021",
                name="Wheel Bearing Hub",
                revision="A",
                material="AISI 52100 Bearing Steel",
                description="Double row angular contact bearing hub assembly.",
                uom="Unit",
                drawing_url="/drawings/HB-9021-RevA.pdf",
                min_stock_level=12
            ),
            PartCatalog(
                id="CAT-BR-2015",
                part_number="BR-2015",
                name="Caliper Mounting Bracket",
                revision="B",
                material="SG Iron 500/7 Spheroidal Graphite",
                description="Structural caliper anchor bracket with CNC drilled mounting bosses.",
                uom="Unit",
                drawing_url="/drawings/BR-2015-RevB.pdf",
                min_stock_level=15
            )
        ]
        for c in catalogue:
            db.add(c)
        db.commit()

    # 6. Seed Inward DCs, Items, Part Units (Permanent UIDs), Receipts, and Stock Movements
    if db.query(InwardDC).count() == 0:
        print("Seeding Inward DCs, Part Units, Receipts & Stock Movements...")
        cat_map = {c.part_number: c for c in db.query(PartCatalog).all()}

        # DC 1: Steelcraft supply of SH-4521 Drive Shafts to PLANT-1
        in_dc_1 = InwardDC(
            id="IN-DC-2026-0001",
            dc_number="IN/26-27/0001",
            client_id="BP-APEX",
            vendor_id="BP-STEELCRAFT",
            receiving_location_id="PLANT-1",
            received_date=datetime.datetime(2026, 11, 10, 10, 30),
            purpose="Forged Shaft Blanks Inward for CNC Splining",
            status="Completed",
            vehicle_number="MH-12-RN-7766",
            driver_name="Suresh Babu",
            transporter="V-Trans Logistics",
            eway_bill_number="EWB-8819283719",
            remarks="Batch passed surface hardness check",
            created_by="USR-ADMIN-01",
            created_at=datetime.datetime(2026, 11, 10, 10, 0)
        )
        db.add(in_dc_1)
        db.flush()

        item_1 = InwardDCItem(
            inward_dc_id=in_dc_1.id,
            catalog_id=cat_map["SH-4521"].id,
            expected_quantity=10,
            item_purpose="Rough turned shaft forgings",
            remarks="10 blanks received"
        )
        db.add(item_1)
        db.flush()

        # Generate 10 Part Units under DC 1
        for i in range(1, 11):
            uid = f"PRT-2026-{i:06d}"
            serial = f"SN-{20000 + i}"
            lot = "L-0911"
            mfg = "20261110"
            qr = build_qr_payload(
                part_id=uid,
                part_number="SH-4521",
                revision="B",
                part_name="Drive Shaft Splined",
                material="EN8 / 42CrMo4 Alloy",
                lot=lot,
                serial=serial,
                quantity=1,
                origin_location="PLANT-1",
                manufactured_on=mfg,
                secret=settings.QR_HMAC_SECRET
            )
            unit = PartUnit(
                id=uid,
                uid=uid,
                catalog_id=cat_map["SH-4521"].id,
                serial_number=serial,
                lot_number=lot,
                current_status="In Stock",
                current_location_id="PLANT-1",
                qr_payload=qr,
                created_by="USR-ADMIN-01",
                created_at=datetime.datetime(2026, 11, 10, 10, 30)
            )
            db.add(unit)
            db.flush()

            # Record Inward Unit Receipt
            rec = InwardUnitReceipt(
                id=f"REC-2026-{i:06d}",
                inward_dc_item_id=item_1.id,
                part_unit_id=unit.id,
                received_date=datetime.datetime(2026, 11, 10, 10, 45),
                condition=ItemCondition.OK.value,
                inspection_status=QualityStatus.PASSED.value,
                inspection_notes="Dimensional accuracy and runout within ±0.01mm",
                inspected_by="USR-ADMIN-01",
                received_by="USR-OP-01",
                is_dispatched=False,
                created_at=datetime.datetime(2026, 11, 10, 10, 45)
            )
            db.add(rec)

            # Record Stock Movement (INWARD)
            mov = StockMovement(
                part_unit_id=unit.id,
                movement_type="INWARD",
                to_location_id="PLANT-1",
                reference_type="inward_dc",
                reference_id=in_dc_1.dc_number,
                before_status=None,
                after_status="In Stock",
                performed_by="USR-OP-01",
                timestamp=datetime.datetime(2026, 11, 10, 10, 45),
                notes=f"Received on Inward DC {in_dc_1.dc_number}"
            )
            db.add(mov)

        # DC 2: Tata Steel supply of PN-1044 Pinions to PLANT-1
        in_dc_2 = InwardDC(
            id="IN-DC-2026-0002",
            dc_number="IN/26-27/0002",
            client_id="BP-BHARAT",
            vendor_id="BP-TATA",
            receiving_location_id="PLANT-1",
            received_date=datetime.datetime(2026, 11, 12, 14, 0),
            purpose="Carburized Alloy Pinion Blanks Inward",
            status="Completed",
            vehicle_number="MH-14-BT-1122",
            driver_name="Rameshwar Shinde",
            transporter="Safexpress Logistics",
            eway_bill_number="EWB-9912048123",
            created_by="USR-ADMIN-01",
            created_at=datetime.datetime(2026, 11, 12, 13, 30)
        )
        db.add(in_dc_2)
        db.flush()

        item_2 = InwardDCItem(
            inward_dc_id=in_dc_2.id,
            catalog_id=cat_map["PN-1044"].id,
            expected_quantity=10,
            item_purpose="Precision Hobbing Pinion Stock",
            remarks="10 gear blanks verified"
        )
        db.add(item_2)
        db.flush()

        for i in range(11, 21):
            uid = f"PRT-2026-{i:06d}"
            serial = f"SN-{20000 + i}"
            lot = "L-0912"
            mfg = "20261112"
            qr = build_qr_payload(
                part_id=uid,
                part_number="PN-1044",
                revision="A",
                part_name="Spur Pinion Gear",
                material="20MnCr5 Case Hardened Alloy",
                lot=lot,
                serial=serial,
                quantity=1,
                origin_location="PLANT-1",
                manufactured_on=mfg,
                secret=settings.QR_HMAC_SECRET
            )
            unit = PartUnit(
                id=uid,
                uid=uid,
                catalog_id=cat_map["PN-1044"].id,
                serial_number=serial,
                lot_number=lot,
                current_status="In Stock",
                current_location_id="PLANT-1",
                qr_payload=qr,
                created_by="USR-ADMIN-01",
                created_at=datetime.datetime(2026, 11, 12, 14, 0)
            )
            db.add(unit)
            db.flush()

            rec = InwardUnitReceipt(
                id=f"REC-2026-{i:06d}",
                inward_dc_item_id=item_2.id,
                part_unit_id=unit.id,
                received_date=datetime.datetime(2026, 11, 12, 14, 15),
                condition=ItemCondition.OK.value,
                inspection_status=QualityStatus.PASSED.value,
                inspection_notes="Metallurgical certification conforming",
                inspected_by="USR-ADMIN-01",
                received_by="USR-OP-01",
                is_dispatched=False,
                created_at=datetime.datetime(2026, 11, 12, 14, 15)
            )
            db.add(rec)

            mov = StockMovement(
                part_unit_id=unit.id,
                movement_type="INWARD",
                to_location_id="PLANT-1",
                reference_type="inward_dc",
                reference_id=in_dc_2.dc_number,
                before_status=None,
                after_status="In Stock",
                performed_by="USR-OP-01",
                timestamp=datetime.datetime(2026, 11, 12, 14, 15),
                notes=f"Received on Inward DC {in_dc_2.dc_number}"
            )
            db.add(mov)

        # DC 3: FL-8812 Flanges received at PLANT-2
        in_dc_3 = InwardDC(
            id="IN-DC-2026-0003",
            dc_number="IN/26-27/0003",
            client_id="BP-APEX",
            vendor_id="BP-PRECISION",
            receiving_location_id="PLANT-2",
            received_date=datetime.datetime(2026, 11, 14, 11, 0),
            purpose="Coupling Flange Castings Inward",
            status="Completed",
            vehicle_number="MH-12-PQ-9900",
            driver_name="Tanaji Kadam",
            transporter="Direct Logistics",
            eway_bill_number="EWB-7719203810",
            created_by="USR-ADMIN-01",
            created_at=datetime.datetime(2026, 11, 14, 10, 45)
        )
        db.add(in_dc_3)
        db.flush()

        item_3 = InwardDCItem(
            inward_dc_id=in_dc_3.id,
            catalog_id=cat_map["FL-8812"].id,
            expected_quantity=10,
            item_purpose="Hydraulic flange castings",
            remarks="10 units received"
        )
        db.add(item_3)
        db.flush()

        for i in range(21, 31):
            uid = f"PRT-2026-{i:06d}"
            serial = f"SN-{20000 + i}"
            lot = "L-0913"
            mfg = "20261114"
            qr = build_qr_payload(
                part_id=uid,
                part_number="FL-8812",
                revision="C",
                part_name="Coupling Flange",
                material="Cast Iron FG260 / SS316L",
                lot=lot,
                serial=serial,
                quantity=1,
                origin_location="PLANT-2",
                manufactured_on=mfg,
                secret=settings.QR_HMAC_SECRET
            )
            unit = PartUnit(
                id=uid,
                uid=uid,
                catalog_id=cat_map["FL-8812"].id,
                serial_number=serial,
                lot_number=lot,
                current_status="In Stock",
                current_location_id="PLANT-2",
                qr_payload=qr,
                created_by="USR-ADMIN-01",
                created_at=datetime.datetime(2026, 11, 14, 11, 0)
            )
            db.add(unit)
            db.flush()

            rec = InwardUnitReceipt(
                id=f"REC-2026-{i:06d}",
                inward_dc_item_id=item_3.id,
                part_unit_id=unit.id,
                received_date=datetime.datetime(2026, 11, 14, 11, 15),
                condition=ItemCondition.OK.value,
                inspection_status=QualityStatus.PASSED.value,
                inspection_notes="Pressure test and dimensional check OK",
                inspected_by="USR-ADMIN-01",
                received_by="USR-OP-02",
                is_dispatched=False,
                created_at=datetime.datetime(2026, 11, 14, 11, 15)
            )
            db.add(rec)

            mov = StockMovement(
                part_unit_id=unit.id,
                movement_type="INWARD",
                to_location_id="PLANT-2",
                reference_type="inward_dc",
                reference_id=in_dc_3.dc_number,
                before_status=None,
                after_status="In Stock",
                performed_by="USR-OP-02",
                timestamp=datetime.datetime(2026, 11, 14, 11, 15),
                notes=f"Received on Inward DC {in_dc_3.dc_number}"
            )
            db.add(mov)

        db.commit()

        # 7. Seed Outward DCs, Allocations & Stock Movements
        # Outward DC 1: Dispatch 2 units of SH-4521 (PRT-2026-000003 & PRT-2026-000004) to Apex Motors
        print("Seeding Outward DCs & Unit Allocations...")
        out_dc_1 = OutwardDC(
            id="OUT-DC-2026-0001",
            dc_number="OUT/26-27/0001",
            client_id="BP-APEX",
            vendor_id="BP-APEX",
            from_location_id="PLANT-1",
            dispatch_date=datetime.datetime(2026, 11, 18, 9, 30),
            purpose="Machined Drive Shaft Dispatch to Assembly Dock",
            status="Dispatched",
            transporter="V-Trans Logistics",
            vehicle_number="MH-12-AB-9876",
            driver_name="Nilesh Patel",
            driver_phone="+91 99250 88219",
            eway_bill_number="EWB-993821039481",
            remarks="Challan copy and test certificate attached",
            created_by="USR-ADMIN-01",
            created_at=datetime.datetime(2026, 11, 18, 9, 0)
        )
        db.add(out_dc_1)
        db.flush()

        out_item_1 = OutwardDCItem(
            outward_dc_id=out_dc_1.id,
            catalog_id=cat_map["SH-4521"].id,
            requested_quantity=2,
            item_purpose="Assembly Driveline Batch",
            remarks="2 finished shafts"
        )
        db.add(out_item_1)
        db.flush()

        # Allocate PRT-2026-000003 (from REC-2026-000003)
        unit_3 = db.query(PartUnit).filter(PartUnit.id == "PRT-2026-000003").first()
        rec_3 = db.query(InwardUnitReceipt).filter(InwardUnitReceipt.id == "REC-2026-000003").first()
        rec_3.is_dispatched = True
        unit_3.current_status = "In Transit"

        alloc_1 = OutwardUnitAllocation(
            id="ALC-2026-000001",
            outward_dc_item_id=out_item_1.id,
            part_unit_id=unit_3.id,
            inward_unit_receipt_id=rec_3.id,
            allocated_date=datetime.datetime(2026, 11, 18, 9, 30),
            status="Dispatched",
            allocated_by="USR-ADMIN-01",
            created_at=datetime.datetime(2026, 11, 18, 9, 30)
        )
        db.add(alloc_1)

        mov_out_1 = StockMovement(
            part_unit_id=unit_3.id,
            movement_type="OUTWARD",
            from_location_id="PLANT-1",
            reference_type="outward_dc",
            reference_id=out_dc_1.dc_number,
            before_status="In Stock",
            after_status="In Transit",
            performed_by="USR-ADMIN-01",
            timestamp=datetime.datetime(2026, 11, 18, 9, 30),
            notes=f"Dispatched on Outward DC {out_dc_1.dc_number} to Apex Motors"
        )
        db.add(mov_out_1)

        # Allocate PRT-2026-000004 (from REC-2026-000004)
        unit_4 = db.query(PartUnit).filter(PartUnit.id == "PRT-2026-000004").first()
        rec_4 = db.query(InwardUnitReceipt).filter(InwardUnitReceipt.id == "REC-2026-000004").first()
        rec_4.is_dispatched = True
        unit_4.current_status = "In Transit"

        alloc_2 = OutwardUnitAllocation(
            id="ALC-2026-000002",
            outward_dc_item_id=out_item_1.id,
            part_unit_id=unit_4.id,
            inward_unit_receipt_id=rec_4.id,
            allocated_date=datetime.datetime(2026, 11, 18, 9, 30),
            status="Dispatched",
            allocated_by="USR-ADMIN-01",
            created_at=datetime.datetime(2026, 11, 18, 9, 30)
        )
        db.add(alloc_2)

        mov_out_2 = StockMovement(
            part_unit_id=unit_4.id,
            movement_type="OUTWARD",
            from_location_id="PLANT-1",
            reference_type="outward_dc",
            reference_id=out_dc_1.dc_number,
            before_status="In Stock",
            after_status="In Transit",
            performed_by="USR-ADMIN-01",
            timestamp=datetime.datetime(2026, 11, 18, 9, 30),
            notes=f"Dispatched on Outward DC {out_dc_1.dc_number} to Apex Motors"
        )
        db.add(mov_out_2)
        db.commit()

        # Synchronize legacy Part table so existing legacy endpoints and tests run with 100% compatibility
        for u in db.query(PartUnit).all():
            cat = u.catalog
            existing_p = db.query(Part).filter(Part.id == u.id).first()
            if not existing_p:
                p = Part(
                    id=u.id,
                    part_number=cat.part_number,
                    revision=cat.revision,
                    name=cat.name,
                    material=cat.material,
                    lot=u.lot_number,
                    serial=u.serial_number,
                    quantity=1,
                    origin_location=u.current_location_id,
                    manufactured_on="20261110",
                    status=u.current_status,
                    current_location=u.current_location_id,
                    quality_status="Passed",
                    created_by="USR-ADMIN-01",
                    created_at=u.created_at
                )
                db.add(p)
        db.commit()

        # Synchronize legacy Shipment
        existing_shp = db.query(Shipment).filter(Shipment.id == "SHP-2026-0001").first()
        if not existing_shp:
            shp = Shipment(
                id="SHP-2026-0001",
                challan_number="DC/2026-27/0001",
                challan_date=datetime.datetime(2026, 11, 18, 9, 30),
                from_location="PLANT-1",
                to_location="CUST-AUTO",
                vehicle_number="MH-12-AB-9876",
                driver_name="Nilesh Patel",
                driver_phone="+91 99250 88219",
                transporter="V-Trans Logistics",
                gst_number="24AABCA5512D1ZW",
                eway_bill_number="EWB-993821039481",
                status="Dispatched",
                dispatched_by="USR-ADMIN-01",
                created_at=datetime.datetime(2026, 11, 18, 9, 30)
            )
            db.add(shp)
            db.flush()
            db.add(ShipmentItem(shipment_id=shp.id, part_id="PRT-2026-000003", quantity_sent=1))
            db.add(ShipmentItem(shipment_id=shp.id, part_id="PRT-2026-000004", quantity_sent=1))
            db.commit()

        # Seed sample attachments
        att_1 = Attachment(
            id="ATT-SEED-01",
            entity_type="part_catalog",
            entity_id=cat_map["SH-4521"].id,
            part_id="PRT-2026-000001",
            type="drawing",
            url="/storage_data/drawings/SH-4521-RevB.pdf",
            file_name="SH-4521-RevB.pdf",
            file_size=245000,
            uploaded_by="USR-ADMIN-01",
            created_at=datetime.datetime.utcnow()
        )
        att_2 = Attachment(
            id="ATT-SEED-02",
            entity_type="inward_dc",
            entity_id=in_dc_1.id,
            type="certificate",
            url="/storage_data/certs/MTR_Steelcraft_Batch_911.pdf",
            file_name="Mill_Test_Report_MTR_911.pdf",
            file_size=185000,
            uploaded_by="USR-ADMIN-01",
            created_at=datetime.datetime.utcnow()
        )
        db.add(att_1)
        db.add(att_2)
        db.commit()

    print("Database seeding completed.")
    db.close()
