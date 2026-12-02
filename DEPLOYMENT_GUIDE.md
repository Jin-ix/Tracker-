# Production Deployment & Operations Guide
## Mechanical Parts Tracking & Traceability System

---

### 1. Architectural Overview

```
                      ┌────────────────────────────────────────┐
                      │          Web / Mobile Browser          │
                      └──────────────────┬─────────────────────┘
                                         │ Port 80 (HTTP)
                                         v
                      ┌────────────────────────────────────────┐
                      │              Nginx Proxy               │
                      │  - Serves React PWA Static Build       │
                      │  - Proxies /api/ to FastAPI Backend    │
                      │  - Upgrades /api/ws for WebSocket      │
                      └─────────┬──────────────────────────────┘
                                │ Port 8001 (Internal)
                                v
                      ┌────────────────────────────────────────┐
                      │            FastAPI Backend             │
                      │  - Business Logic & State Machines     │
                      │  - Cryptographic QR HMAC-SHA256        │
                      │  - ReportLab PDF & ECC200 Barcodes     │
                      └─────────┬──────────────────────────────┘
                                │ Port 5432 (Internal)
                                v
                      ┌────────────────────────────────────────┐
                      │         PostgreSQL 16 Database         │
                      │  - Append-Only Triggers                │
                      │  - Persistent Volume `postgres_data`   │
                      └────────────────────────────────────────┘
```

---

### 2. Quick Start with Docker Compose

#### Prerequisites
- Docker Engine 24+ and Docker Compose v2+
- Port `80` (or host alternative) and port `8001` free on host.

#### Deployment Commands
1. Clone repository and navigate to root directory:
   ```bash
   cd e:/Tracker
   ```
2. Review and configure environment:
   ```bash
   cp .env.example .env
   ```
3. Build all containers from scratch:
   ```bash
   docker compose build --no-cache
   ```
4. Start all services in detached mode:
   ```bash
   docker compose up -d
   ```
5. Verify container health:
   ```bash
   docker compose ps
   ```

#### Expected Services:
- `tracker_postgres`: PostgreSQL 16 Alpine with automatic health checks (`pg_isready`).
- `tracker_backend`: FastAPI Python 3.12 running on port `8001`.
- `tracker_frontend`: Nginx Alpine serving React PWA and proxying API calls on port `80`.

---

### 3. Local Development Deployment (Without Docker)

#### Backend Setup
```bash
cd backend
python -m venv venv
venv\Scripts\activate      # Windows: venv\Scripts\activate | Linux: source venv/bin/activate
pip install -r requirements.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload
```
The backend initializes SQLite `tracker.db` automatically and seeds default master data on startup.

#### Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
The Vite development server starts on `http://localhost:5173` and proxies `/api` requests to `http://127.0.0.1:8001`.

---

### 4. Seed Credentials & Role Hierarchy

| Role | Username | Password / PIN | Permitted Routes & Capabilities |
| :--- | :--- | :--- | :--- |
| **Administrator** | `admin` | `Admin@123` | Full access to `/admin` and all `/api` endpoints. Parts registration, shipment creation, user management, label generation, system settings. |
| **Viewer** | `viewer` | `Viewer@123` | Access to `/viewer` portal. Read-only view of dashboard, inventory matrix, shipments, scan logs, and reports. Blocked from mutations with HTTP 403. |
| **Operator 1 (Plant 1)** | `operator1` | `1234` | Access to mobile PWA `/scan`. Shop-floor scanning, Outbound Dispatch from `PLANT-1`, personal history. |
| **Operator 2 (Warehouse)**| `operator2` | `5678` | Access to mobile PWA `/scan`. Inbound Receipt and Quality Inspection at `WH-CENTRAL`. |

---

### 5. Health Check & Diagnostics Endpoints

- **API Health**: `GET http://localhost:8001/api/health`
  ```json
  {
    "status": "healthy",
    "app": "Mechanical Parts Tracking System",
    "environment": "development"
  }
  ```
- **Realtime Telemetry Channel**: `ws://localhost:8001/api/ws`
- **Database Migrations Check**:
  ```bash
  cd backend
  python -m alembic current
  ```
