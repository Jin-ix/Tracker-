"""
Automated Database Backup Script for Mechanical Parts Tracking System
Supports PostgreSQL and SQLite database dumps.
"""
import os
import sys
import subprocess
import datetime
from pathlib import Path

BACKUP_DIR = Path("./backups")
BACKUP_DIR.mkdir(exist_ok=True)

def backup():
    timestamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
    db_url = os.getenv("DATABASE_URL", "sqlite:///./tracker.db")

    if db_url.startswith("sqlite"):
        # SQLite file copy backup
        db_file = db_url.replace("sqlite:///", "")
        if os.path.exists(db_file):
            dest = BACKUP_DIR / f"sqlite_backup_{timestamp}.db"
            import shutil
            shutil.copy2(db_file, dest)
            print(f"[OK] SQLite database backup created at {dest}")
        else:
            print(f"[ERROR] Database file {db_file} not found.")
            sys.exit(1)
    else:
        # PostgreSQL pg_dump
        dest = BACKUP_DIR / f"postgres_backup_{timestamp}.sql"
        cmd = f"pg_dump {db_url} -f {dest}"
        print(f"Executing: pg_dump to {dest}")
        res = subprocess.run(cmd, shell=True)
        if res.returncode == 0:
            print(f"[OK] PostgreSQL backup created at {dest}")
        else:
            print("[ERROR] PostgreSQL backup failed.")
            sys.exit(1)

if __name__ == "__main__":
    backup()
