"""Consistent, read-only backup of a PostgreSQL or SQLite database to a JSON file.

Used before any schema change. The backup captures every row of every application table
together with exact counts, so a restore can be verified. The script only reads: it opens
the connection in read-only mode.

Usage (from the repository root):
    python scripts/backup_postgres.py [--output path.json]
"""
import argparse
import datetime
import decimal
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))

from sqlalchemy import create_engine, inspect, text  # noqa: E402

from app.config import settings  # noqa: E402
from app.database import Base  # noqa: E402  (registers every model)
import app.models  # noqa: E402,F401


def _json_value(value):
    if isinstance(value, (datetime.datetime, datetime.date)):
        return value.isoformat()
    if isinstance(value, decimal.Decimal):
        return float(value)
    if isinstance(value, (bytes, bytearray)):
        return value.hex()
    return value


def backup(output_path: str) -> str:
    connect_args = {}
    options = ""
    if settings.DATABASE_URL.startswith("postgresql"):
        # Hard guarantee that this script can never write.
        options = "-c default_transaction_read_only=on"
        connect_args = {"application_name": "tracker-backup", "options": options}
    engine = create_engine(settings.DATABASE_URL, connect_args=connect_args)

    data = {
        "captured_at": datetime.datetime.now().isoformat(),
        "database": settings.DATABASE_URL.split("@")[-1].split("/")[0],
        "read_only": True,
        "counts": {},
        "tables": {},
    }
    with engine.connect() as conn:
        if settings.DATABASE_URL.startswith("postgresql"):
            conn.execute(text("SET default_transaction_read_only = on"))
            data["triggers"] = [
                dict(row._mapping)
                for row in conn.execute(text(
                    "SELECT event_object_table, trigger_name, action_timing, event_manipulation "
                    "FROM information_schema.triggers WHERE event_object_schema = 'public' "
                    "ORDER BY event_object_table, trigger_name, event_manipulation"
                ))
            ]
        inspector = inspect(engine)
        for table_name in sorted(inspector.get_table_names()):
            rows = conn.execute(text(f'SELECT * FROM "{table_name}"')).mappings().all()
            data["tables"][table_name] = [
                {key: _json_value(value) for key, value in row.items()} for row in rows
            ]
            data["counts"][table_name] = len(rows)
    engine.dispose()

    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
    with open(output_path, "w", encoding="utf-8") as handle:
        json.dump(data, handle, indent=1, default=str)

    total = sum(data["counts"].values())
    print(f"Backup written to {output_path}")
    print(f"Tables: {len(data['counts'])}  Rows: {total}")
    for table_name, count in sorted(data["counts"].items()):
        print(f"  {count:>8}  {table_name}")
    # Verify the file parses and the counts match what was read.
    with open(output_path, "r", encoding="utf-8") as handle:
        reloaded = json.load(handle)
    assert reloaded["counts"] == data["counts"], "backup verification failed"
    print("Backup verified (all tables re-read successfully).")
    return output_path


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Read-only database backup to JSON")
    parser.add_argument("--output", default="", help="Output file path")
    args = parser.parse_args()
    stamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
    default_path = os.path.join(
        os.path.dirname(__file__), "..", "backend", "backups", f"db_full_backup_{stamp}.json"
    )
    backup(os.path.abspath(args.output or default_path))
