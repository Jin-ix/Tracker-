import logging

from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import declarative_base, sessionmaker

from app.config import settings

logger = logging.getLogger("tracker.database")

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
        # WAL mode: readers never block writers, so an independent session (for example the
        # security log) can commit while a request holds an open read transaction.
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA busy_timeout=10000")
        cursor.close()


APPEND_ONLY_TABLES = ("scan_events", "audit_log", "stock_movements", "security_log", "user_activity_logs")


def is_schema_owner(conn) -> bool:
    """True when the connected role may run DDL (table owner / migrator role).

    An application running under a least-privilege role cannot alter tables, so startup
    schema steps are skipped instead of failing. Migrations are then applied once with the
    owner role (for example through ``scripts/apply_schema_migrations.py``).
    """
    if not DATABASE_URL.startswith("postgresql"):
        return True
    try:
        return bool(
            conn.exec_driver_sql(
                "SELECT pg_has_role((SELECT relowner FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace"
                " WHERE n.nspname = 'public' AND c.relname = 'users'), 'MEMBER')"
            ).scalar()
        )
    except DBAPIError:
        return False


def _sqlite_append_only_triggers(conn) -> None:
    for table in APPEND_ONLY_TABLES:
        for operation in ("UPDATE", "DELETE"):
            conn.exec_driver_sql(
                f"""
                CREATE TRIGGER IF NOT EXISTS prevent_{table}_{operation.lower()}
                BEFORE {operation} ON {table}
                BEGIN
                    SELECT RAISE(FAIL, '{table} table is append-only. {operation} not allowed.');
                END;
                """
            )
    # Enforce max 3 Admin accounts globally (active and suspended Admins both count toward the cap).
    conn.exec_driver_sql(
        """
        CREATE TRIGGER IF NOT EXISTS trg_enforce_max_three_admins_insert
        BEFORE INSERT ON users
        WHEN NEW.role = 'admin'
         AND (SELECT COUNT(*) FROM users WHERE role = 'admin' AND id != NEW.id) >= 3
        BEGIN
            SELECT RAISE(ABORT, 'MAX_ADMIN_LIMIT_REACHED: Maximum Admin account limit reached. Only 3 Admin accounts are permitted in this system.');
        END;
        """
    )
    conn.exec_driver_sql(
        """
        CREATE TRIGGER IF NOT EXISTS trg_enforce_max_three_admins_update
        BEFORE UPDATE OF role, account_status ON users
        WHEN NEW.role = 'admin'
         AND (SELECT COUNT(*) FROM users WHERE role = 'admin' AND id != NEW.id) >= 3
        BEGIN
            SELECT RAISE(ABORT, 'MAX_ADMIN_LIMIT_REACHED: Maximum Admin account limit reached. Only 3 Admin accounts are permitted in this system.');
        END;
        """
    )


def setup_db_triggers(eng=None):
    """Create the append-only triggers after tables exist. Idempotent; safe to run at startup."""
    target_engine = eng or engine
    with target_engine.connect() as conn:
        try:
            if DATABASE_URL.startswith("sqlite"):
                _sqlite_append_only_triggers(conn)
                conn.commit()
                return

            if not is_schema_owner(conn):
                logger.info("Connected role cannot run DDL; append-only triggers are managed by the schema owner.")
                conn.rollback()
                return

            conn.exec_driver_sql("""
                CREATE OR REPLACE FUNCTION block_append_only_modification()
                RETURNS trigger AS $$
                BEGIN
                    RAISE EXCEPTION 'Table is append-only. UPDATE and DELETE are strictly forbidden.';
                END;
                $$ LANGUAGE plpgsql;
            """)
            for table in APPEND_ONLY_TABLES:
                conn.exec_driver_sql(f"""
                    DO $$
                    BEGIN
                        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_block_{table}_mod') THEN
                            CREATE TRIGGER trg_block_{table}_mod
                            BEFORE UPDATE OR DELETE ON {table}
                            FOR EACH ROW EXECUTE FUNCTION block_append_only_modification();
                        END IF;
                    END $$;
                """)

            # Enforce max 3 Admin accounts atomically using a transaction-level advisory lock.
            conn.exec_driver_sql("""
                CREATE OR REPLACE FUNCTION enforce_max_three_admins()
                RETURNS trigger AS $$
                DECLARE
                    admin_cnt integer;
                BEGIN
                    IF NEW.role = 'admin' THEN
                        PERFORM pg_advisory_xact_lock(99887766);
                        SELECT COUNT(*) INTO admin_cnt
                        FROM users
                        WHERE role = 'admin'
                          AND id <> NEW.id;
                        IF admin_cnt >= 3 THEN
                            RAISE EXCEPTION 'MAX_ADMIN_LIMIT_REACHED: Maximum Admin account limit reached. Only 3 Admin accounts are permitted in this system.'
                                USING ERRCODE = 'check_violation';
                        END IF;
                    END IF;
                    RETURN NEW;
                END;
                $$ LANGUAGE plpgsql;
            """)
            conn.exec_driver_sql("""
                DROP TRIGGER IF EXISTS trg_enforce_max_three_admins ON users;
                CREATE TRIGGER trg_enforce_max_three_admins
                BEFORE INSERT OR UPDATE ON users
                FOR EACH ROW EXECUTE FUNCTION enforce_max_three_admins();
            """)

            # Every table is accessed exclusively through the FastAPI backend. Enabling RLS with
            # no permissive policies for the public Supabase roles denies direct PostgREST access.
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

            # Keep the application role's grants, RLS policy and the public API roles'
            # revocations in sync with the schema (no-op when that role does not exist).
            from app.security.db_roles import sync_app_role_access

            try:
                with target_engine.begin() as sync_conn:
                    sync_app_role_access(sync_conn)
            except DBAPIError as exc:
                logger.warning("Least-privilege sync skipped: %s", type(exc).__name__)
        except DBAPIError as exc:
            conn.rollback()
            logger.warning("Database trigger setup skipped: %s", type(exc).__name__)
