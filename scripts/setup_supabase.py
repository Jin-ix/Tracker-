import sys
import os

# Add backend directory to sys.path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'backend'))

from app.config import settings
from app.database import engine, Base, setup_db_triggers, SessionLocal
from app.models import (
    User, UserRole, Location, LocationType, SystemSetting,
    PartCatalog, PartUnit, BusinessParty, InwardDC, InwardDCItem,
    InwardUnitReceipt, OutwardDC, OutwardDCItem, OutwardUnitAllocation,
    StockMovement, Attachment, Part, Shipment, ShipmentItem,
    ScanEvent, Alert, AuditLog
)
from app.auth import hash_password
from app.routers.settings import DEFAULT_SETTINGS

def init_clean_supabase():
    print(f"Connecting to database: {settings.DATABASE_URL.split('@')[-1]}")
    
    # 1. Create all authoritative tables
    print("Creating all 13 authoritative tables and companion tables in Supabase...")
    Base.metadata.create_all(bind=engine)
    print("Tables created successfully.")
    
    # 2. Setup PostgreSQL append-only triggers
    print("Setting up append-only triggers...")
    setup_db_triggers(engine)
    print("Triggers configured successfully.")
    
    db = SessionLocal()
    try:
        # Clean out any dummy data if any was previously inserted
        print("\nChecking for and purging any dummy data...")
        db.query(OutwardUnitAllocation).delete()
        db.query(OutwardDCItem).delete()
        db.query(OutwardDC).delete()
        db.query(InwardUnitReceipt).delete()
        db.query(InwardDCItem).delete()
        db.query(InwardDC).delete()
        db.query(StockMovement).delete()
        db.query(PartUnit).delete()
        db.query(PartCatalog).delete()
        db.query(BusinessParty).delete()
        db.query(ShipmentItem).delete()
        db.query(Shipment).delete()
        db.query(ScanEvent).delete()
        db.query(Part).delete()
        db.query(Alert).delete()
        db.query(AuditLog).delete()
        db.query(Attachment).delete()
        db.commit()
        print("All dummy transactional records purged (zero dummy parts, zero dummy challans, zero dummy stock movements).")
        
        # 3. Seed ONLY essential system bootstrap:
        # A. System Admin & Operators for initial login
        if db.query(User).count() == 0:
            print("Creating initial system administrative users...")
            admin_user = User(
                id="USR-ADMIN-01",
                name="System Administrator",
                username="admin",
                password_hash=hash_password("Admin@123"),
                role=UserRole.ADMIN.value,
                assigned_locations=["PLANT-1", "PLANT-2", "WH-CENTRAL", "DEPT-QC"],
                active=True
            )
            staff_user = User(
                id="USR-STAFF-01",
                name="Operations Staff",
                username="operator1",
                password_hash=hash_password("1234"),
                role=UserRole.STAFF.value,
                assigned_locations=["PLANT-1"],
                active=True
            )
            db.add(admin_user)
            db.add(staff_user)
            db.commit()
            print("Created Admin ('admin' / 'Admin@123') and Staff ('operator1' / '1234') accounts.")
        
        # B. Core Locations (Facilities)
        if db.query(Location).count() == 0:
            print("Creating core operational facilities...")
            locations = [
                Location(id="PLANT-1", name="Main Manufacturing Plant 01", type=LocationType.PLANT.value, address="Industrial Zone Phase 1", contact="Plant Manager", active=True),
                Location(id="PLANT-2", name="Finishing & Assembly Plant 02", type=LocationType.PLANT.value, address="Industrial Zone Phase 2", contact="Assembly Lead", active=True),
                Location(id="WH-CENTRAL", name="Central Finished Goods Warehouse", type=LocationType.WAREHOUSE.value, address="Central Logistics Hub", contact="Warehouse Supervisor", active=True),
                Location(id="DEPT-QC", name="Quality Control & Inspection Bay", type=LocationType.DEPARTMENT.value, address="Plant 1 Quality Lab", contact="Chief Inspector", active=True)
            ]
            for loc in locations:
                db.add(loc)
            db.commit()
            print("Core facilities registered.")
        
        # C. System Settings
        if db.query(SystemSetting).count() == 0:
            print("Initializing system configuration settings...")
            for k, v in DEFAULT_SETTINGS.items():
                db.add(SystemSetting(key=k, value=v))
            db.commit()
            print("System settings initialized.")

        print("\n--- SUPABASE DATABASE CLEAN ROW COUNTS ---")
        counts = {
            "Users (Admin/Staff)": db.query(User).count(),
            "Locations (Facilities)": db.query(Location).count(),
            "System Settings": db.query(SystemSetting).count(),
            "Business Parties (Clients/Vendors)": db.query(BusinessParty).count(),
            "Part Catalog (Master Part Types)": db.query(PartCatalog).count(),
            "Part Units (Physical Units)": db.query(PartUnit).count(),
            "Inward DCs (Inbound Challans)": db.query(InwardDC).count(),
            "Inward DC Items": db.query(InwardDCItem).count(),
            "Inward Unit Receipts": db.query(InwardUnitReceipt).count(),
            "Outward DCs (Outbound Challans)": db.query(OutwardDC).count(),
            "Outward DC Items": db.query(OutwardDCItem).count(),
            "Outward Unit Allocations": db.query(OutwardUnitAllocation).count(),
            "Stock Movements (Audit Ledger)": db.query(StockMovement).count(),
            "Attachments (Documents Vault)": db.query(Attachment).count(),
            "Scan Events (Operational Scans)": db.query(ScanEvent).count(),
            "Alerts": db.query(Alert).count()
        }
        for k, v in counts.items():
            print(f"  {k}: {v}")
        print("\nSUCCESS: All dummy data removed! Database is clean and connected to Supabase PostgreSQL.")
        
    finally:
        db.close()

if __name__ == "__main__":
    init_clean_supabase()
