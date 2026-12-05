import sys
import os

# Add backend directory to sys.path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'backend'))

from app.config import settings
from app.database import engine, Base, setup_db_triggers, SessionLocal
from app.models import (
    User, UserRole, Location, LocationType, SystemSetting
)
from app.auth import hash_password
from app.routers.settings import DEFAULT_SETTINGS
from sqlalchemy import text

def init_clean_supabase():
    """Create schema and bootstrap records. This script NEVER deletes data.

    Earlier versions purged all transactional records when run. That behaviour has been
    removed on purpose: a setup script must not be able to destroy business records.
    """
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
        # 3. Seed ONLY essential system bootstrap:
        # A. Initial administrator (no fixed password: taken from the environment or generated once)
        if db.query(User).count() == 0:
            print("Creating the initial administrator account...")
            from app.seed import INITIAL_PASSWORD_ENV, _initial_admin_password

            password, generated = _initial_admin_password()
            db.add(User(
                id="USR-ADMIN-01",
                name="System Administrator",
                username="admin",
                password_hash=hash_password(password),
                role=UserRole.ADMIN.value,
                assigned_locations=["PLANT-1", "PLANT-2", "WH-CENTRAL", "DEPT-QC"],
                active=True,
                must_change_password=generated,
            ))
            db.commit()
            if generated:
                print(f"Administrator 'admin' created. One-time generated password: {password}")
                print("It must be changed at first sign-in.")
            else:
                print(f"Administrator 'admin' created from {INITIAL_PASSWORD_ENV}.")
        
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

        print("\n--- DATABASE ROW COUNTS ---")
        from sqlalchemy import inspect

        inspector = inspect(engine)
        for table_name in sorted(inspector.get_table_names()):
            if table_name == "alembic_version":
                continue
            count = db.execute(text(f'SELECT COUNT(*) FROM "{table_name}"')).scalar()
            print(f"  {table_name}: {count}")
        print("\nSUCCESS: Schema verified. No records were deleted by this script.")
        
    finally:
        db.close()

if __name__ == "__main__":
    init_clean_supabase()
