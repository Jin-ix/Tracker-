"""Database bootstrap: schema, internal facilities, the first administrator and default settings.

No fixed password is ever shipped. On an empty database the initial administrator password
comes from ``TRACKER_INITIAL_ADMIN_PASSWORD`` (it must satisfy the password policy) or, when
not provided, a random password is generated and printed once. Further accounts are created
by an administrator in the application. Existing databases are never modified here.
"""
import logging
import secrets
import sys

from app.database import SessionLocal, Base, engine, setup_db_triggers
from app.models import User, UserRole, Location, LocationType, SystemSetting
from app.auth import hash_password
from app.audit import seed_role_permissions
from app.routers.settings import DEFAULT_SETTINGS
from app.security.passwords import PasswordPolicyError, validate_password

logger = logging.getLogger("tracker.seed")

INITIAL_PASSWORD_ENV = "TRACKER_INITIAL_ADMIN_PASSWORD"
ADMIN_USERNAME = "admin"


def _initial_admin_password():
    import os

    supplied = os.environ.get(INITIAL_PASSWORD_ENV, "")
    if supplied:
        try:
            validate_password(supplied, username=ADMIN_USERNAME, display_name="System Administrator")
            return supplied, False
        except PasswordPolicyError as exc:
            raise RuntimeError(
                f"{INITIAL_PASSWORD_ENV} does not meet the password policy: {'; '.join(exc.violations)}."
            )
    # No password configured: generate a strong one and show it once.
    return "Trk-" + secrets.token_urlsafe(15), True


def seed_database():
    """Initialize required baseline schema, internal facilities, the first administrator and settings."""
    Base.metadata.create_all(bind=engine)
    setup_db_triggers(engine)
    db = SessionLocal()
    try:
        if db.query(Location).count() == 0:
            locations = [
                Location(id="PLANT-1", name="Main Machining & Splining Plant 01", type=LocationType.PLANT.value,
                         address="Plant 1 Shop Floor", contact="Plant Operations", active=True),
                Location(id="PLANT-2", name="Heat Treatment & Sub-Assembly Plant 02", type=LocationType.PLANT.value,
                         address="Plant 2 Shop Floor", contact="Plant Operations", active=True),
                Location(id="WH-CENTRAL", name="Central Finished Goods Warehouse", type=LocationType.WAREHOUSE.value,
                         address="Central Stores & Dispatch", contact="Warehouse Desk", active=True),
                Location(id="DEPT-QC", name="Central Quality & Inspection Lab", type=LocationType.DEPARTMENT.value,
                         address="Quality Assurance Bay", contact="QA Lab", active=True),
            ]
            for loc in locations:
                db.add(loc)
            db.commit()

        if db.query(User).count() == 0:
            password, generated = _initial_admin_password()
            db.add(User(
                id="USR-ADMIN-01",
                name="System Administrator",
                full_name="System Administrator",
                username=ADMIN_USERNAME,
                password_hash=hash_password(password),
                role=UserRole.ADMIN.value,
                account_status="active",
                assigned_locations=["PLANT-1", "PLANT-2", "WH-CENTRAL", "DEPT-QC"],
                active=True,
                must_change_password=generated,
            ))
            db.commit()
            if generated:
                # Printed once, at bootstrap, because it exists nowhere else.
                print(
                    "\n  Initial administrator account created: username 'admin'.\n"
                    f"  One-time generated password: {password}\n"
                    "  It must be changed at first sign-in.\n",
                    file=sys.stderr,
                )
            else:
                logger.info("Initial administrator account created from %s.", INITIAL_PASSWORD_ENV)

        if db.query(SystemSetting).count() == 0:
            for key, value in DEFAULT_SETTINGS.items():
                db.add(SystemSetting(key=key, value=value))
            db.commit()

        seed_role_permissions(db)
        logger.info("Database bootstrap check complete.")
    finally:
        db.close()
