import datetime
from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine
from app.qr_payload import generate_qr_token, build_secure_qr_payload
from app.config import settings


def _column_names(insp, table_name: str) -> set:
    if not insp.has_table(table_name):
        return set()
    return {col["name"] for col in insp.get_columns(table_name)}


def apply_schema_migrations(eng: Engine) -> None:
    """
    Idempotently applies additive schema migrations to existing PostgreSQL / SQLite
    databases (e.g. live Supabase PostgreSQL where Base.metadata.create_all() skips
    already-existing tables) and backfills opaque secure QR tokens.
    """
    insp = inspect(eng)
    dialect = eng.dialect.name  # 'postgresql' or 'sqlite'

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
    bool_false = "FALSE" if dialect == "postgresql" else "0"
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

    with eng.begin() as conn:
        for stmt in alter_statements:
            conn.exec_driver_sql(stmt)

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

        # Compatibility view part_movements aliasing stock_movements (PostgreSQL & SQLite)
        conn.exec_driver_sql("CREATE OR REPLACE VIEW part_movements AS SELECT * FROM stock_movements" if dialect == "postgresql" else "CREATE VIEW IF NOT EXISTS part_movements AS SELECT * FROM stock_movements")

        # Update PostgreSQL CHECK constraints so all 9 QR lifecycle statuses & partial/full return allocation statuses are allowed
        if dialect == "postgresql":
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

        # Backfill qr_token & secure PT2 payload for any existing PartUnit missing a qr_token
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
