"""
Automated Database Restore Procedure for Mechanical Parts Tracking System
Restores SQLite or PostgreSQL backup.
"""
import os
import sys
import subprocess
import shutil
from pathlib import Path

def restore(backup_path: str):
    if not os.path.exists(backup_path):
        print(f"[ERROR] Backup file '{backup_path}' does not exist.")
        sys.exit(1)

    db_url = os.getenv("DATABASE_URL", "sqlite:///./tracker.db")

    if db_url.startswith("sqlite"):
        target_file = db_url.replace("sqlite:///", "")
        # Backup existing target if present
        if os.path.exists(target_file):
            shutil.copy2(target_file, f"{target_file}.pre_restore_bak")
        shutil.copy2(backup_path, target_file)
        print(f"[OK] SQLite database successfully restored from '{backup_path}' to '{target_file}'")
    else:
        cmd = f"psql {db_url} -f {backup_path}"
        print(f"Executing: psql to restore {backup_path}")
        res = subprocess.run(cmd, shell=True)
        if res.returncode == 0:
            print(f"[OK] PostgreSQL database successfully restored from '{backup_path}'")
        else:
            print("[ERROR] Restore failed.")
            sys.exit(1)

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python restore_db.py <path_to_backup_file>")
        sys.exit(1)
    restore(sys.argv[1])
