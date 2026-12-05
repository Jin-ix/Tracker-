"""Least-privilege database access for PostgreSQL / Supabase.

The application connects with a dedicated role (``tracker_app``) that has only what the code
actually uses:

* no DDL, no CREATE on the schema, no role/database administration;
* SELECT and INSERT everywhere, UPDATE on mutable tables only, and DELETE only on the few
  tables the application legitimately deletes from;
* append-only ledgers (``scan_events``, ``audit_log``, ``stock_movements``, ``security_log``)
  cannot be updated or deleted at the database level, in addition to their triggers.

Row Level Security is enabled on every table. Supabase's public API roles (``anon``,
``authenticated``) hold no privileges and no policies, so the data API cannot reach these
tables; the application role has one explicit policy per table.

The schema owner (used only for migrations) re-applies all of this idempotently at startup
through ``sync_app_role_access``.
"""
import re

from sqlalchemy import text
from sqlalchemy.engine import Connection

from app.database import APPEND_ONLY_TABLES, Base

APP_ROLE = "tracker_app"
PUBLIC_API_ROLES = ("anon", "authenticated")
OWNER_ROLE = "postgres"
POLICY_NAME = "tracker_app_access"

# Tables the application deletes from: attachment removal and housekeeping only.
DELETE_ALLOWED = {"attachments", "revoked_tokens", "password_resets"}

ROLE_PASSWORD_PATTERN = re.compile(r"^[A-Za-z0-9_-]{32,128}$")
_IDENTIFIER_PATTERN = re.compile(r"^[a-z_][a-z0-9_]*$")


def _q(identifier: str) -> str:
    """Quote a validated SQL identifier."""
    if not _IDENTIFIER_PATTERN.match(identifier):
        raise ValueError(f"Unexpected SQL identifier: {identifier!r}")
    return f'"{identifier}"'


def app_tables() -> list:
    import app.models  # noqa: F401 - ensure all ORM tables are registered in Base.metadata
    return sorted(Base.metadata.tables)


def role_exists(conn: Connection, role: str = APP_ROLE) -> bool:
    return conn.execute(text("SELECT 1 FROM pg_roles WHERE rolname = :role"), {"role": role}).first() is not None


def _existing_relations(conn: Connection) -> set:
    names = {row[0] for row in conn.execute(text("SELECT tablename FROM pg_tables WHERE schemaname = 'public'"))}
    names |= {row[0] for row in conn.execute(text("SELECT viewname FROM pg_views WHERE schemaname = 'public'"))}
    return names


def create_app_role(conn: Connection, password: str, connection_limit: int = 20) -> None:
    """Create the application login role (or update password if rotated). The password is
    validated against an alphanumeric/URL-safe allowlist before SQL interpolation."""
    if not ROLE_PASSWORD_PATTERN.match(password or ""):
        raise ValueError("Application role password must be 32-128 characters of [A-Za-z0-9_-]")
    if role_exists(conn):
        conn.execute(text(f"ALTER ROLE {_q(APP_ROLE)} WITH PASSWORD '{password}'"))
        return
    conn.execute(text(
        f"CREATE ROLE {_q(APP_ROLE)} WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS "
        f"NOREPLICATION CONNECTION LIMIT {int(connection_limit)} PASSWORD '{password}'"
    ))


def sync_app_role_access(conn: Connection) -> dict:
    """Idempotently apply grants, revocations, default privileges and RLS policies.

    Must run as the schema owner. Safe to execute at every startup: it only ever narrows the
    privileges of the public API roles and (re)grants the application role's fixed set.
    """
    summary = {"role_exists": role_exists(conn), "tables": 0, "policies_created": 0}
    existing = _existing_relations(conn)
    objects = [t for t in app_tables() if t in existing]
    if "part_movements" in existing:
        objects.append("part_movements")

    # 1. Future objects must not be exposed to the public API roles, and must be usable by the
    #    application role without a manual grant step.
    default_privileges = [
        f"ALTER DEFAULT PRIVILEGES FOR ROLE {_q(OWNER_ROLE)} IN SCHEMA public "
        f"REVOKE ALL ON TABLES FROM {', '.join(PUBLIC_API_ROLES)}",
        f"ALTER DEFAULT PRIVILEGES FOR ROLE {_q(OWNER_ROLE)} IN SCHEMA public "
        f"REVOKE ALL ON SEQUENCES FROM {', '.join(PUBLIC_API_ROLES)}",
    ]
    if summary["role_exists"]:
        default_privileges += [
            f"ALTER DEFAULT PRIVILEGES FOR ROLE {_q(OWNER_ROLE)} IN SCHEMA public "
            f"GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO {_q(APP_ROLE)}",
            f"ALTER DEFAULT PRIVILEGES FOR ROLE {_q(OWNER_ROLE)} IN SCHEMA public "
            f"GRANT USAGE, SELECT ON SEQUENCES TO {_q(APP_ROLE)}",
        ]
    savepoint = conn.begin_nested()
    try:
        for statement in default_privileges:
            conn.execute(text(statement))
        savepoint.commit()
    except Exception:
        # Not every provider allows changing default privileges; existing objects are still
        # handled explicitly below.
        savepoint.rollback()

    base_tables = {row[0] for row in conn.execute(text("SELECT tablename FROM pg_tables WHERE schemaname = 'public'"))}

    # 2. Per-table privileges.
    for table in objects:
        target = f"TABLE public.{_q(table)}"
        conn.execute(text(f"REVOKE ALL ON {target} FROM {', '.join(PUBLIC_API_ROLES)}"))
        if summary["role_exists"]:
            if table in base_tables:
                conn.execute(text(f"GRANT SELECT, INSERT ON {target} TO {_q(APP_ROLE)}"))
                if table in APPEND_ONLY_TABLES:
                    conn.execute(text(f"REVOKE UPDATE, DELETE ON {target} FROM {_q(APP_ROLE)}"))
                else:
                    conn.execute(text(f"GRANT UPDATE ON {target} TO {_q(APP_ROLE)}"))
                if table in DELETE_ALLOWED:
                    conn.execute(text(f"GRANT DELETE ON {target} TO {_q(APP_ROLE)}"))
                else:
                    conn.execute(text(f"REVOKE DELETE ON {target} FROM {_q(APP_ROLE)}"))
            else:
                # Views are read-only for the application role.
                conn.execute(text(f"GRANT SELECT ON {target} TO {_q(APP_ROLE)}"))
        summary["tables"] += 1

    # 3. Sequences (serial primary keys).
    conn.execute(text(f"REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM {', '.join(PUBLIC_API_ROLES)}"))
    if summary["role_exists"]:
        conn.execute(text(f"GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO {_q(APP_ROLE)}"))

    # 4. The compatibility view must run with the caller's privileges so RLS on the underlying
    #    table applies instead of the owner's RLS-bypassing access.
    if "part_movements" in existing:
        conn.execute(text("ALTER VIEW public.part_movements SET (security_invoker = true)"))

    # 5. One explicit RLS policy per table for the application role.
    if summary["role_exists"]:
        for table in objects:
            if table not in base_tables:
                continue
            has_policy = conn.execute(text(
                "SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = :table AND policyname = :policy"
            ), {"table": table, "policy": POLICY_NAME}).first()
            if not has_policy:
                conn.execute(text(
                    f"CREATE POLICY {_q(POLICY_NAME)} ON public.{_q(table)} AS PERMISSIVE FOR ALL TO {_q(APP_ROLE)} "
                    f"USING (true) WITH CHECK (true)"
                ))
                summary["policies_created"] += 1
    return summary


def verify_app_role(conn: Connection) -> list:
    """Return a list of privilege problems for the application role (empty = correct)."""
    problems = []
    if not role_exists(conn):
        return ["application role does not exist"]
    attributes = conn.execute(text(
        "SELECT rolsuper, rolcreatedb, rolcreaterole, rolbypassrls FROM pg_roles WHERE rolname = :role"
    ), {"role": APP_ROLE}).one()
    if any(bool(a) for a in attributes):
        problems.append(f"application role has excessive attributes: {tuple(attributes)}")
    existing = _existing_relations(conn)
    for table in app_tables():
        if table not in existing:
            continue
        target = f"public.{table}"
        required = {"SELECT", "INSERT"}
        if table not in APPEND_ONLY_TABLES:
            required.add("UPDATE")
        if table in DELETE_ALLOWED:
            required.add("DELETE")
        for verb in ("SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER"):
            held = conn.execute(text("SELECT has_table_privilege(:role, :target, :verb)"),
                                {"role": APP_ROLE, "target": target, "verb": verb}).scalar()
            if verb in required and not held:
                problems.append(f"{table}: missing {verb}")
            if verb not in required and held:
                problems.append(f"{table}: unexpectedly holds {verb}")
    sequences = [row[0] for row in conn.execute(text("SELECT sequencename FROM pg_sequences WHERE schemaname = 'public'"))]
    for sequence in sequences:
        for verb in ("USAGE", "SELECT"):
            if not conn.execute(text("SELECT has_sequence_privilege(:role, :target, :verb)"),
                                {"role": APP_ROLE, "target": f"public.{sequence}", "verb": verb}).scalar():
                problems.append(f"{sequence}: missing {verb}")
    if conn.execute(text("SELECT has_schema_privilege(:role, 'public', 'CREATE')"), {"role": APP_ROLE}).scalar():
        problems.append("application role may create objects in the schema")
    return problems
