import sqlite3
import os

for db_path in ["tracker.db", "backend/tracker.db"]:
    if os.path.exists(db_path):
        print(f"Migrating {db_path}...")
        conn = sqlite3.connect(db_path)
        cur = conn.cursor()
        cur.execute("PRAGMA table_info(attachments);")
        cols = [r[1] for r in cur.fetchall()]
        print("  Existing cols:", cols)
        if "entity_type" not in cols:
            cur.execute("ALTER TABLE attachments ADD COLUMN entity_type VARCHAR(50) DEFAULT 'part_unit';")
            print("  Added entity_type")
        if "entity_id" not in cols:
            cur.execute("ALTER TABLE attachments ADD COLUMN entity_id VARCHAR(50) DEFAULT '';")
            print("  Added entity_id")
        if "file_size" not in cols:
            cur.execute("ALTER TABLE attachments ADD COLUMN file_size INTEGER;")
            print("  Added file_size")
        conn.commit()
        conn.close()
print("All DB migrations completed.")
