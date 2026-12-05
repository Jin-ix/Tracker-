# Mechanical Parts Tracking System

A full-stack, enterprise-grade traceability and delivery management platform for mechanical components. Every individual mechanical part carries a signed QR code payload. Scanning records origin, destination, technical parameters, and delivery challans live to administrators.

---

## 1. Quick Start

### Option A: Docker Compose (Recommended for Production)
```bash
# Clone the repository and navigate into it
cd Tracker

# Start PostgreSQL, FastAPI Backend, and Nginx React Frontend
docker compose up -d --build
```
- Admin & Scanner Web Application: `http://localhost` (or `http://localhost:5173` in local dev)
- Backend REST API & OpenAPI Docs: `http://localhost:8001/docs`

---

### Option B: Local Development Setup

#### Backend (Python 3.12 + FastAPI + SQLite/PostgreSQL):
```bash
cd backend
python -m pip install -r requirements.txt

# Run database seed and start uvicorn
python -m uvicorn app.main:app --host 0.0.0.0 --port 8001 --reload
```

#### Frontend (React + Vite + TypeScript + Tailwind):
```bash
cd frontend
npm install
npm run dev
```

---

## 2. Authentication, Direct Registration & Role-Based Access Control

Tracker enforces strict role-based access control across three primary roles with **direct immediate registration** (no approval queues or pending accounts):

| Role | Capacity | Access Scope | Onboarding Rule |
| :--- | :--- | :--- | :--- |
| **Admin** | **Maximum 3 Accounts** | Full access across all facilities, user directory, RBAC management, settings, and security/activity logs. | Enforced by PostgreSQL/SQLite triggers + transaction locks. Immediate active registration while `< 3` Admin accounts exist; blocked once `3 / 3` Admins exist. |
| **Operator** | Unlimited | Inward receipts, outward dispatches, QR scanning, UID lifecycle actions, and attachments within assigned facilities. | Immediate active account creation on registration; always available. |
| **Viewer** | Unlimited | Read-only access to dashboards, inward/outward challans, part traceability, QR scanning, and reports. | Immediate active account creation on registration; always available. |

### Bootstrap & Environment Setup
Copy `.env.example` to `.env` and set strong random values for `SECRET_KEY` and `QR_HMAC_SECRET` (at least 32 characters each):
```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```
On an empty database, set `TRACKER_INITIAL_ADMIN_PASSWORD` (10+ characters with 3+ character classes) or let startup generate a one-time bootstrap password printed once to `stderr` (`must_change_password=True`). Apply schema updates and database triggers cleanly using:
```bash
python scripts/harden_database.py apply-schema
```

---

## 3. QR Code Payload Specification

Pipe-delimited standard (format version `PT1`), strictly under 300 characters:
```text
PT1|PRT-2026-000123|SH-4521|B|Drive Shaft|EN8|L-0911|SN-00123|1|PLANT-1|20261120|9F3A2C1D
```

### Field Structure:
1. `PT1`: Version Tag
2. `PRT-2026-000123`: Unique Part ID
3. `SH-4521`: Part Number
4. `B`: Revision
5. `Drive Shaft`: Part Name
6. `EN8`: Material Specification
7. `L-0911`: Lot / Batch Code
8. `SN-00123`: Serial Number
9. `1`: Standard Quantity
10. `PLANT-1`: Origin Location Code
11. `20261120`: Manufacturing Date (`YYYYMMDD`)
12. `9F3A2C1D`: 8-character hex HMAC-SHA256 signature generated over fields 1–11 using server-side secret (`QR_HMAC_SECRET`).

- **Tamper Detection**: Every scan recomputes the HMAC. If modified, the backend rejects the scan, marks it invalid, and raises a `critical` alert on the Admin Dashboard.
- **Source of Truth**: Database record is source of truth. If embedded text and DB disagree, DB wins and a mismatch alert is logged.
- **Append-Only Integrity**: `scan_events` and `audit_log` tables enforce append-only rules via database triggers. Direct `UPDATE` and `DELETE` queries are rejected.

---

## 4. Hardware Scanner Integration (Keyboard-Wedge 2D Imagers)

The Scanner Portal (`/scan`) features dual input support:
1. **Camera Scanner**: Powered by `html5-qrcode` with rear-camera default and torch toggle button.
2. **Handheld Scanner (USB & Bluetooth)**:
   - Built-in keyboard-wedge listener detects rapid hardware scanner keystrokes terminating in `Enter`.
   - Invisible focus-keeper guarantees scans are captured without requiring manual tapping into inputs.
   - Automatically routes input to the unified validation handler.

---

## 5. Local HTTPS Setup for Phone Testing

Mobile browsers (Chrome on Android, Safari on iOS) require HTTPS to grant camera permissions.

### Testing on a phone over LAN:
1. Using **mkcert** (local certificate authority):
   ```bash
   # Install mkcert
   mkcert -install
   mkcert localhost 192.168.1.X # Replace with your LAN IP
   ```
2. Configure Vite in `vite.config.ts`:
   ```ts
   server: {
     https: {
       key: './localhost-key.pem',
       cert: './localhost.pem'
     },
     host: true
   }
   ```
3. Alternatively, use a tunnel like ngrok or cloudflared:
   ```bash
   ngrok http 5173
   ```
   Open the generated HTTPS URL on your smartphone browser.

---

## 6. Automated Tests & CI

### Run Backend Unit & RBAC Tests:
```bash
$env:PYTHONPATH='backend'
python -m pytest backend/tests -v
```
Test suite verifies:
- QR Payload generation, parsing, tamper detection, and truncated inputs
- Append-only database triggers on `scan_events` and `audit_log`
- Idempotent offline queue sync with `client_event_id`
- Server-side RBAC permissions (Operator blocked from Admin endpoints; Viewer blocked from write endpoints)
- Part movement state transitions (cannot receive undispatched part; cannot dispatch rejected part)

### Run Frontend Vitest Suite:
```bash
cd frontend
npm run test
```

---

## 7. Database Migrations (Alembic)

Alembic manages all schema revisions and migrations.

```bash
cd backend

# Apply migrations to head
python -m alembic upgrade head

# Generate a new migration after model changes
python -m alembic revision --autogenerate -m "describe_migration"
```

---

## 8. Database Backup & Restore Procedure

```bash
# Create daily backup
python scripts/backup_db.py

# Restore from a backup archive
python scripts/restore_db.py backups/sqlite_backup_20261120_110000.db
```
