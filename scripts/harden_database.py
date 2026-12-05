"""Database security operations for the Tracker database (PostgreSQL / Supabase).

    python scripts/harden_database.py apply-schema
        Run as the schema owner (DATABASE_URL in the environment): create missing tables,
        apply additive column migrations and append-only triggers. Never deletes anything.

    python scripts/harden_database.py least-privilege [--write-env]
        Run as the schema owner: create the application role, grant it only the privileges the
        code uses, revoke the public API roles' access, and add the RLS policy. With
        --write-env, DATABASE_URL in the .env files is switched to the application role and the
        owner connection is kept (commented) for future migrations.

    python scripts/harden_database.py verify
        Connect with the current DATABASE_URL and verify the application role's privileges.
        Statements used for the check are written so that they can never modify any row.

No secret is ever printed.
"""
import argparse
import os
import re
import secrets
import sys

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.join(REPO, "backend"))

ENV_FILES = [os.path.join(REPO, ".env"), os.path.join(REPO, "backend", ".env")]


def _engine(url):
    from sqlalchemy import create_engine

    connect_args = {}
    if url.startswith("postgresql"):
        connect_args = {"application_name": "tracker-hardening", "connect_timeout": 15}
    return create_engine(url, connect_args=connect_args)


def _split_url(url):
    """Return (prefix, user, password, suffix) for a postgresql:// URL."""
    match = re.match(r"^(postgresql(?:\+psycopg2)?:\/\/)([^:]+):([^@]+)@(.+)$", url)
    if not match:
        raise SystemExit("DATABASE_URL is not in the expected user:password@host form")
    return match.groups()


def apply_schema(url):
    import app.models  # noqa: F401 - ensure all ORM tables are registered before create_all
    from app.database import Base, setup_db_triggers
    from app.migrations import apply_schema_migrations

    eng = _engine(url)
    print("Applying additive schema changes as the schema owner ...")
    Base.metadata.create_all(bind=eng)
    apply_schema_migrations(eng)
    setup_db_triggers(eng)
    eng.dispose()
    print("Schema is up to date (tables, additive columns and append-only triggers).")


def least_privilege(url, write_env):
    from sqlalchemy import text
    from app.security.db_roles import APP_ROLE, create_app_role, role_exists, sync_app_role_access, verify_app_role

    engine = _engine(url)
    app_url = None
    with engine.begin() as conn:
        if write_env or not role_exists(conn):
            app_password = secrets.token_urlsafe(32)
            create_app_role(conn, app_password)
            _prefix, _user, _old_pw, suffix = _split_url(url)
            app_url = f"{_prefix}{APP_ROLE}:{app_password}@{suffix}"
        summary = sync_app_role_access(conn)
    with engine.connect() as conn:
        problems = verify_app_role(conn)
    engine.dispose()
    print(f"Application role: {APP_ROLE} (LOGIN, no superuser/createdb/createrole, no RLS bypass)")
    print(f"Tables configured: {summary['tables']}  RLS policies created: {summary['policies_created']}")
    print("Public API roles (anon, authenticated): no privileges on application objects.")
    print("Append-only tables: no UPDATE/DELETE privilege for the application role.")
    if problems:
        print("PRIVILEGE PROBLEMS FOUND:")
        for problem in problems:
            print("  -", problem)
        raise SystemExit(1)
    print("Privilege verification passed.")
    return app_url or url


def switch_env_to_app_role(owner_url, app_url):
    _prefix, _user, _password, suffix = _split_url(owner_url)
    _p, app_user, app_password, _s = _split_url(app_url)
    owner_line = f"{_prefix}{_user}:{_password}@{suffix}"
    for path in ENV_FILES:
        if not os.path.isfile(path):
            continue
        with open(path, "r", encoding="utf-8") as handle:
            raw = handle.read()
        pattern = r"(?m)^DATABASE_URL=.*$"
        if len(re.findall(pattern, raw)) != 1:
            raise SystemExit(f"Expected exactly one DATABASE_URL line in {path}")
        replacement = (
            f"# Schema owner connection: use it only for migrations "
            f"(python scripts/harden_database.py apply-schema with DATABASE_URL set to it).\n"
            f"# OWNER_DATABASE_URL={owner_line}\n"
            f"DATABASE_URL={_prefix}{app_user}:{app_password}@{suffix}"
        )
        updated = re.sub(pattern, lambda _m: replacement, raw)
        with open(path, "w", encoding="utf-8", newline="") as handle:
            handle.write(updated)
        print(f"{os.path.relpath(path, REPO)}: DATABASE_URL now uses the application role (owner connection kept as a comment).")


def verify(url):
    from sqlalchemy import text
    from app.database import Base
    from app.security.db_roles import APP_ROLE, DELETE_ALLOWED, app_tables, role_exists, verify_app_role

    engine = _engine(url)
    problems = []
    with engine.connect() as conn:
        if not role_exists(conn):
            raise SystemExit("The application role has not been created yet.")
        problems = verify_app_role(conn)
        current_user = conn.execute(text("SELECT current_user")).scalar()
        print(f"Connected as: {current_user}")

        # Exercise every privilege the code needs with statements that cannot change any row.
        if current_user == APP_ROLE:
            from app.database import APPEND_ONLY_TABLES

            append_only = set(APPEND_ONLY_TABLES)
            for table in app_tables():
                qualified = f'public."{table}"'
                conn.execute(text(f"SELECT count(*) FROM {qualified}")).scalar()
                conn.execute(text(
                    f"INSERT INTO {qualified} SELECT * FROM {qualified} WHERE false"
                ))
                if table not in append_only:
                    conn.execute(text(f"UPDATE {qualified} SET {list(Base.metadata.tables[table].columns.keys())[0]} = DEFAULT WHERE false"))
                if table in DELETE_ALLOWED:
                    conn.execute(text(f"DELETE FROM {qualified} WHERE false"))
            # The application must not be able to change the schema.
            if conn.execute(text("SELECT has_schema_privilege(current_user, 'public', 'CREATE')")).scalar():
                problems.append("application role can create objects in the schema")
            conn.rollback()
            print("Exercised SELECT / INSERT / UPDATE (and DELETE where allowed) on every table without modifying any row.")

    engine.dispose()
    if problems:
        print("PRIVILEGE PROBLEMS FOUND:")
        for problem in problems:
            print("  -", problem)
        raise SystemExit(1)
    print("Least-privilege verification passed for every table.")


def main():
    parser = argparse.ArgumentParser(description="Database security operations")
    parser.add_argument("command", choices=["apply-schema", "least-privilege", "verify"])
    parser.add_argument("--write-env", action="store_true", help="Switch .env files to the application role")
    parser.add_argument("--url", default="", help="Database URL to use instead of the environment (not printed)")
    args = parser.parse_args()

    if args.url:
        os.environ["DATABASE_URL"] = args.url
    from app.config import settings

    url = settings.DATABASE_URL
    if not url.startswith("postgresql"):
        raise SystemExit("These operations apply to the PostgreSQL/Supabase database only.")

    if args.command == "apply-schema":
        apply_schema(url)
    elif args.command == "least-privilege":
        owner_url = url
        app_url = least_privilege(url, args.write_env)
        if args.write_env and app_url != owner_url:
            switch_env_to_app_role(owner_url, app_url)
    else:
        verify(url)


if __name__ == "__main__":
    main()
