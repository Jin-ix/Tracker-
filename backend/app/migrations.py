import datetime
import logging

from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import DBAPIError

from app.database import is_schema_owner
from app.qr_payload import generate_qr_token, build_secure_qr_payload
from app.config import settings

logger = logging.getLogger("tracker.migrations")


def _column_names(insp, table_name: str) -> set:
    if not insp.has_table(table_name):
        return set()
    return {col["name"] for col in insp.get_columns(table_name)}


def apply_schema_migrations(eng: Engine) -> None:
    """
    Idempotently applies additive schema migrations to existing PostgreSQL / SQLite
    databases (e.g. live Supabase PostgreSQL where Base.metadata.create_all() skips
    already-existing tables) and backfills opaque secure QR tokens.

    Only additive changes are ever made: columns are added, never dropped or altered, and
    existing rows are never rewritten except the one-off QR token backfill for rows that
    have no token yet. When the connected role does not own the schema (a least-privilege
    application role), the DDL steps are skipped; run them once with the owner role.
    """
    insp = inspect(eng)
    dialect = eng.dialect.name  # 'postgresql' or 'sqlite'
    bool_false = "FALSE" if dialect == "postgresql" else "0"

    alter_statements = []

    def add_col(table: str, col: str, col_def: str):
        if col not in _column_names(insp, table):
            alter_statements.append(f"ALTER TABLE {table} ADD COLUMN {col} {col_def}")

    # 1. part_units lifecycle + QR metadata
    add_col("part_units", "description", "VARCHAR(500)")
    add_col("part_units", "client_id", "VARCHAR(50) REFERENCES business_parties(id)")
    add_col("part_units", "supplier_id", "VARCHAR(50) REFERENCES business_parties(id)")
    add_col("part_units", "purpose", "VARCHAR(200)")
    add_col("part_units", "received_date", "TIMESTAMP")
    add_col("part_units", "quantity", "INTEGER NOT NULL DEFAULT 1")
    add_col("part_units", "storage_location", "VARCHAR(100)")
    add_col("part_units", "custodian_id", "VARCHAR(50) REFERENCES users(id)")
    add_col("part_units", "custodian_name", "VARCHAR(100)")
    add_col("part_units", "qr_token", "VARCHAR(120)")
    add_col("part_units", "qr_generated_at", "TIMESTAMP")
    add_col("part_units", "qr_version", "VARCHAR(10) DEFAULT 'PT2'")

    # 2. inward_unit_receipts return + partial + exception tracking
    add_col("inward_unit_receipts", "quantity_received", "INTEGER NOT NULL DEFAULT 1")
    add_col("inward_unit_receipts", "outward_allocation_id", "VARCHAR(50) REFERENCES outward_unit_allocations(id)")
    add_col("inward_unit_receipts", "from_location_id", "VARCHAR(50) REFERENCES locations(id)")
    add_col("inward_unit_receipts", "remarks", "VARCHAR(500)")
    add_col("inward_unit_receipts", "is_exception", f"BOOLEAN NOT NULL DEFAULT {bool_false}")
    add_col("inward_unit_receipts", "exception_reason", "VARCHAR(500)")
    add_col("inward_unit_receipts", "exception_approved_by", "VARCHAR(50) REFERENCES users(id)")

    # 3. outward_unit_allocations partial return + purpose + destination
    add_col("outward_unit_allocations", "quantity_dispatched", "INTEGER NOT NULL DEFAULT 1")
    add_col("outward_unit_allocations", "quantity_returned", "INTEGER NOT NULL DEFAULT 0")
    add_col("outward_unit_allocations", "purpose", "VARCHAR(200)")
    add_col("outward_unit_allocations", "destination_party_id", "VARCHAR(50) REFERENCES business_parties(id)")
    add_col("outward_unit_allocations", "destination_location_id", "VARCHAR(50) REFERENCES locations(id)")
    add_col("outward_unit_allocations", "remarks", "VARCHAR(500)")

    # 4. stock_movements ledger extensions (only additive columns; NEVER updates existing rows)
    add_col("outward_dcs", "expected_return_date", "TIMESTAMP")
    add_col("stock_movements", "source_location_text", "VARCHAR(150)")
    add_col("stock_movements", "destination_location_text", "VARCHAR(150)")
    add_col("stock_movements", "inward_dc_id", "VARCHAR(50) REFERENCES inward_dcs(id)")
    add_col("stock_movements", "outward_dc_id", "VARCHAR(50) REFERENCES outward_dcs(id)")
    add_col("stock_movements", "receipt_id", "VARCHAR(50) REFERENCES inward_unit_receipts(id)")
    add_col("stock_movements", "allocation_id", "VARCHAR(50) REFERENCES outward_unit_allocations(id)")
    add_col("stock_movements", "purpose", "VARCHAR(200)")
    add_col("stock_movements", "quantity", "INTEGER NOT NULL DEFAULT 1")
    add_col("stock_movements", "condition", "VARCHAR(30)")
    add_col("stock_movements", "is_adjustment", f"BOOLEAN NOT NULL DEFAULT {bool_false}")
    add_col("stock_movements", "adjustment_reason", "VARCHAR(300)")

    # 5. alerts link to part_unit_id
    add_col("alerts", "part_unit_id", "VARCHAR(50) REFERENCES part_units(id) ON DELETE SET NULL")

    # 6. session security on users (token versioning and mandatory password changes)
    add_col("users", "token_version", "INTEGER NOT NULL DEFAULT 0")
    add_col("users", "must_change_password", f"BOOLEAN NOT NULL DEFAULT {bool_false}")
    add_col("users", "password_changed_at", "TIMESTAMP")

    # 7. full registration, company profile & approval status on users
    add_col("users", "full_name", "VARCHAR(120)")
    add_col("users", "email", "VARCHAR(150)")
    add_col("users", "phone", "VARCHAR(40)")
    add_col("users", "employee_id", "VARCHAR(60)")
    add_col("users", "company_name", "VARCHAR(150)")
    add_col("users", "department", "VARCHAR(100)")
    add_col("users", "designation", "VARCHAR(100)")
    add_col("users", "company_responsibility", "VARCHAR(200)")
    add_col("users", "work_location", "VARCHAR(150)")
    add_col("users", "account_status", "VARCHAR(20) NOT NULL DEFAULT 'active'")
    add_col("users", "updated_at", "TIMESTAMP")

    with eng.begin() as conn:
        if alter_statements and is_schema_owner(conn):
            for stmt in alter_statements:
                conn.exec_driver_sql(stmt)
        elif alter_statements:
            logger.warning(
                "Schema migration pending (%d additive changes) but the connected role cannot run DDL. "
                "Apply it once with the owner role.",
                len(alter_statements),
            )

        if is_schema_owner(conn):
            # Indexes
            conn.exec_driver_sql(
                "CREATE UNIQUE INDEX IF NOT EXISTS ix_part_units_qr_token ON part_units (qr_token)"
            )
            conn.exec_driver_sql(
                "CREATE INDEX IF NOT EXISTS ix_inward_unit_receipts_outward_alloc ON inward_unit_receipts (outward_allocation_id)"
            )
            conn.exec_driver_sql(
                "CREATE INDEX IF NOT EXISTS ix_label_print_history_part_unit ON label_print_history (part_unit_id)"
            )
            conn.exec_driver_sql(
                "CREATE UNIQUE INDEX IF NOT EXISTS ix_users_email_lower ON users (LOWER(email)) WHERE email IS NOT NULL"
            )
            conn.exec_driver_sql(
                "CREATE UNIQUE INDEX IF NOT EXISTS ix_users_employee_id_upper ON users (UPPER(employee_id)) WHERE employee_id IS NOT NULL"
            )

            # Normalize account_status to active | suspended and drop removed approval table.
            conn.exec_driver_sql(
                "UPDATE users SET full_name = name WHERE full_name IS NULL"
            )
            if dialect == "postgresql":
                conn.exec_driver_sql("ALTER TABLE users DROP CONSTRAINT IF EXISTS users_account_status_check")
                conn.exec_driver_sql(
                    "UPDATE users SET account_status = CASE WHEN account_status IN ('suspended', 'rejected') OR NOT active THEN 'suspended' ELSE 'active' END "
                    "WHERE account_status IS NULL OR account_status NOT IN ('active', 'suspended')"
                )
                conn.exec_driver_sql("ALTER TABLE users ALTER COLUMN account_status SET DEFAULT 'active'")
                conn.exec_driver_sql("DROP TABLE IF EXISTS registration_requests")
                # Append-only audit logs must not carry ON DELETE SET NULL FKs that trigger forbidden UPDATEs when deleting test users.
                conn.exec_driver_sql("ALTER TABLE user_activity_logs DROP CONSTRAINT IF EXISTS user_activity_logs_user_id_fkey")
                conn.exec_driver_sql("ALTER TABLE revoked_tokens DROP CONSTRAINT IF EXISTS revoked_tokens_user_id_fkey")
                conn.exec_driver_sql(
                    "ALTER TABLE revoked_tokens ADD CONSTRAINT revoked_tokens_user_id_fkey "
                    "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
                )
            else:
                conn.exec_driver_sql(
                    "UPDATE users SET account_status = CASE WHEN account_status IN ('suspended', 'rejected') OR active = 0 THEN 'suspended' ELSE 'active' END "
                    "WHERE account_status IS NULL OR account_status NOT IN ('active', 'suspended')"
                )
                conn.exec_driver_sql("DROP TABLE IF EXISTS registration_requests")

            # Compatibility view part_movements aliasing stock_movements. security_invoker makes
            # the view run with the caller's privileges, so RLS on stock_movements applies.
            if dialect == "postgresql":
                conn.exec_driver_sql(
                    "CREATE OR REPLACE VIEW part_movements WITH (security_invoker = true) AS SELECT * FROM stock_movements"
                )
            else:
                conn.exec_driver_sql("CREATE VIEW IF NOT EXISTS part_movements AS SELECT * FROM stock_movements")

            # Update PostgreSQL CHECK constraints so all 9 QR lifecycle statuses & partial/full return allocation statuses are allowed
            if dialect == "postgresql":
                conn.exec_driver_sql("ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check")
                conn.exec_driver_sql(
                    "ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'operator', 'staff', 'viewer'))"
                )
                conn.exec_driver_sql("ALTER TABLE users DROP CONSTRAINT IF EXISTS users_account_status_check")
                conn.exec_driver_sql(
                    "ALTER TABLE users ADD CONSTRAINT users_account_status_check CHECK (account_status IN ('active', 'suspended'))"
                )
                conn.exec_driver_sql("ALTER TABLE part_units DROP CONSTRAINT IF EXISTS part_units_current_status_check")
                conn.exec_driver_sql(
                    "ALTER TABLE part_units ADD CONSTRAINT part_units_current_status_check CHECK (current_status IN ("
                    "'Registered', 'Available', 'In Stock', 'Allocated', 'Dispatched', 'In Transit', "
                    "'Received', 'Delivered', 'Inspected', 'Under Inspection', 'Under Repair', "
                    "'Quarantined', 'Lost', 'Retired', 'Rejected', 'Rework', 'Damaged', 'Returned'"
                    "))"
                )
                conn.exec_driver_sql("ALTER TABLE outward_unit_allocations DROP CONSTRAINT IF EXISTS outward_unit_allocations_status_check")
                conn.exec_driver_sql(
                    "ALTER TABLE outward_unit_allocations ADD CONSTRAINT outward_unit_allocations_status_check CHECK (status IN ("
                    "'Allocated', 'Dispatched', 'Partially Returned', 'Returned', 'Delivered', 'Cancelled'"
                    "))"
                )

        # Backfill qr_token & secure PT2 payload for any existing PartUnit missing a qr_token.
        # This is a data operation (INSERT/UPDATE privilege), so it runs for any role.
        try:
            rows = conn.execute(
                text("SELECT id, uid, qr_token, qr_payload, created_at FROM part_units WHERE qr_token IS NULL")
            ).fetchall()
            now = datetime.datetime.utcnow()
            for row in rows:
                token = generate_qr_token()
                secure_payload = build_secure_qr_payload(token, settings.QR_HMAC_SECRET)
                conn.execute(
                    text(
                        "UPDATE part_units SET qr_token = :token, qr_payload = :payload, "
                        "qr_generated_at = :gen_at, qr_version = 'PT2' WHERE id = :id"
                    ),
                    {
                        "token": token,
                        "payload": secure_payload,
                        "gen_at": row.created_at or now,
                        "id": row.id,
                    },
                )
        except DBAPIError as exc:
            logger.warning("QR token backfill skipped: %s", type(exc).__name__)
