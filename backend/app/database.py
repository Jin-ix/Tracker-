import os
from sqlalchemy import create_engine, event
from sqlalchemy.orm import declarative_base, sessionmaker
from sqlalchemy.engine import Engine
from app.config import settings

DATABASE_URL = settings.DATABASE_URL
connect_args = {}
if DATABASE_URL.startswith("sqlite"):
    connect_args = {"check_same_thread": False}
    engine = create_engine(DATABASE_URL, connect_args=connect_args)
else:
    engine = create_engine(
        DATABASE_URL,
        connect_args=connect_args,
        pool_pre_ping=True,
        pool_recycle=300,
    )
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

# Enforce foreign keys on SQLite connections
@event.listens_for(Engine, "connect")
def set_sqlite_pragma(dbapi_connection, connection_record):
    if DATABASE_URL.startswith("sqlite"):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

def setup_db_triggers(eng=None):
    """Setup append-only database triggers after tables are created."""
    target_engine = eng or engine
    with target_engine.connect() as conn:
        if DATABASE_URL.startswith("sqlite"):
            conn.exec_driver_sql("""
                CREATE TRIGGER IF NOT EXISTS prevent_scan_events_update
                BEFORE UPDATE ON scan_events
                BEGIN
                    SELECT RAISE(FAIL, 'scan_events table is append-only. UPDATE not allowed.');
                END;
            """)
            conn.exec_driver_sql("""
                CREATE TRIGGER IF NOT EXISTS prevent_scan_events_delete
                BEFORE DELETE ON scan_events
                BEGIN
                    SELECT RAISE(FAIL, 'scan_events table is append-only. DELETE not allowed.');
                END;
            """)
            conn.exec_driver_sql("""
                CREATE TRIGGER IF NOT EXISTS prevent_audit_log_update
                BEFORE UPDATE ON audit_log
                BEGIN
                    SELECT RAISE(FAIL, 'audit_log table is append-only. UPDATE not allowed.');
                END;
            """)
            conn.exec_driver_sql("""
                CREATE TRIGGER IF NOT EXISTS prevent_audit_log_delete
                BEFORE DELETE ON audit_log
                BEGIN
                    SELECT RAISE(FAIL, 'audit_log table is append-only. DELETE not allowed.');
                END;
            """)
            conn.exec_driver_sql("""
                CREATE TRIGGER IF NOT EXISTS prevent_stock_movements_update
                BEFORE UPDATE ON stock_movements
                BEGIN
                    SELECT RAISE(FAIL, 'stock_movements table is append-only. UPDATE not allowed.');
                END;
            """)
            conn.exec_driver_sql("""
                CREATE TRIGGER IF NOT EXISTS prevent_stock_movements_delete
                BEFORE DELETE ON stock_movements
                BEGIN
                    SELECT RAISE(FAIL, 'stock_movements table is append-only. DELETE not allowed.');
                END;
            """)
            conn.commit()
        elif "postgresql" in DATABASE_URL:
            # PostgreSQL triggers
            conn.exec_driver_sql("""
                CREATE OR REPLACE FUNCTION block_append_only_modification()
                RETURNS trigger AS $$
                BEGIN
                    RAISE EXCEPTION 'Table is append-only. UPDATE and DELETE are strictly forbidden.';
                END;
                $$ LANGUAGE plpgsql;
            """)
            conn.exec_driver_sql("""
                DO $$
                BEGIN
                    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_block_scan_events_mod') THEN
                        CREATE TRIGGER trg_block_scan_events_mod
                        BEFORE UPDATE OR DELETE ON scan_events
                        FOR EACH ROW EXECUTE FUNCTION block_append_only_modification();
                    END IF;
                    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_block_audit_log_mod') THEN
                        CREATE TRIGGER trg_block_audit_log_mod
                        BEFORE UPDATE OR DELETE ON audit_log
                        FOR EACH ROW EXECUTE FUNCTION block_append_only_modification();
                    END IF;
                    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_block_stock_movements_mod') THEN
                        CREATE TRIGGER trg_block_stock_movements_mod
                        BEFORE UPDATE OR DELETE ON stock_movements
                        FOR EACH ROW EXECUTE FUNCTION block_append_only_modification();
                    END IF;
                END $$;
            """)
            # Harden Supabase / PostgreSQL public tables against unauthenticated PostgREST access
            from sqlalchemy import text
            conn.execute(text("SET LOCAL lock_timeout = '2000';"))
            conn.execute(text("""
                DO $$
                DECLARE tbl record;
                BEGIN
                    FOR tbl IN
                        SELECT tablename FROM pg_tables
                        WHERE schemaname = 'public' AND rowsecurity = false
                    LOOP
                        BEGIN
                            EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl.tablename);
                        EXCEPTION WHEN lock_not_available OR query_canceled THEN
                            RAISE NOTICE 'Skipped RLS lock for table %', tbl.tablename;
                        END;
                    END LOOP;
                END $$;
            """))
            conn.commit()
