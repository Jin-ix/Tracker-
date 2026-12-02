# Enterprise API Documentation
## Mechanical Parts Tracking & Traceability System

**Base URL**: `http://localhost:8001/api` (or proxied via `http://localhost:5173/api` / Nginx port 80 `/api`)  
**Authentication**: Bearer JWT Token (`Authorization: Bearer <token>`)

---

### 1. Authentication & Identity (`/auth`)

#### `POST /auth/login`
Authenticates an administrator, viewer, or operator. Supports password or numeric 4-6 digit PIN.
- **Request Body**:
  ```json
  {
    "username": "admin",
    "password": "Admin@123"
  }
  ```
- **Response (200 OK)**:
  ```json
  {
    "access_token": "eyJhbGciOi...",
    "token_type": "bearer",
    "user": {
      "id": "USR-ADMIN",
      "username": "admin",
      "name": "System Administrator",
      "role": "admin",
      "assigned_locations": []
    }
  }
  ```

#### `GET /auth/me`
Returns current user profile and assigned locations.
- **Headers**: `Authorization: Bearer <token>`
- **Response (200 OK)**: User object with role and permissions.

---

### 2. Parts Management (`/parts`)

#### `GET /parts`
Returns paginated and filtered list of mechanical parts.
- **Query Params**:
  - `status`: Optional filter (`Registered`, `In Stock`, `In Transit`, `Received`, `Inspected`, `Rejected`)
  - `location`: Optional filter by location ID (`PLANT-1`, `WH-CENTRAL`, etc.)
  - `part_number`: Partial search by manufacturer part number
  - `skip`: Pagination offset (default: 0)
  - `limit`: Pagination limit (default: 50)
- **Role Requirement**: `Admin` or `Viewer` (Operators restricted).

#### `POST /parts`
Registers a new mechanical component, generates sequential unique ID (`PRT-YYYY-XXXXXX`), signs QR payload, and logs audit record.
- **Role Requirement**: `Admin` only.
- **Request Body**:
  ```json
  {
    "part_number": "SH-4521",
    "revision": "A",
    "name": "Drive Shaft Splined",
    "material": "EN8 Forged Steel",
    "lot": "L-0911",
    "serial": "SN-00123",
    "quantity": 1,
    "origin_location": "PLANT-1",
    "manufactured_on": "20261120"
  }
  ```
- **Response (200 OK)**: Created Part object with generated `qr_payload`.

#### `GET /parts/{id}`
Returns complete 8-section read-only part digital identity:
- Part technical specifications and origin details.
- Physical custody and current location details.
- Active outbound consignment / shipment information.
- Quality inspection results and tolerance measurements.
- Complete chronological movement history.
- Attached CAD drawings and test certificates.
- **Role Requirement**: `Admin`, `Viewer`, or `Operator`.

#### `GET /parts/{id}/label.pdf`
Generates print-ready 50x30mm thermal label or A4 sheet with signed QR code and native Data Matrix ECC200 symbol.
- **Query Params**: `code_type=qr|datamatrix`, `sheet=true|false`
- **Response**: `application/pdf` binary stream.

#### `POST /parts/bulk-import`
Imports CSV or Excel (.xlsx) file containing bulk part rows.

---

### 3. QR Code Scanning & Traceability (`/scans`)

#### `POST /scans/verify-code`
Validates an incoming scanned string (either bare Part ID, consignment challan code, or pipe-delimited signed QR payload).
- **Request Body**:
  ```json
  {
    "qr_payload": "PT1|PRT-2026-000001|SH-4521|A|Drive Shaft|EN8|L-0911|SN-00123|1|PLANT-1|20261120|A78C12F4"
  }
  ```
- **Behavior**:
  - Validates HMAC-SHA256 signature using server secret.
  - Verifies payload against database record (database is source of truth).
  - Flags tampered attributes or signatures with high-priority Alerts.
  - Returns part profile for navigation to `/scan/part/:partId`.

#### `POST /scans/record`
Executes an authorized movement transaction (`Dispatch`, `Receive`, `Inspect`).
- **Idempotent**: Guaranteed by unique `client_event_id` UUID.
- **Request Body (Dispatch)**:
  ```json
  {
    "client_event_id": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
    "part_id": "PRT-2026-000001",
    "action": "Dispatch",
    "location": "PLANT-1",
    "destination": "WH-CENTRAL",
    "vehicle_number": "MH-12-RN-7766",
    "driver_name": "Suresh Babu",
    "device": "phone",
    "notes": "Urgent consignment"
  }
  ```
- **Request Body (Receive)**:
  ```json
  {
    "client_event_id": "2a3ceb4d-1c2d-4bae-9add-1b0d7b3dcb6e",
    "part_id": "PRT-2026-000001",
    "action": "Receive",
    "location": "WH-CENTRAL",
    "condition": "OK",
    "quantity": 1,
    "device": "phone"
  }
  ```
- **Request Body (Inspect)**:
  ```json
  {
    "client_event_id": "3b4deb4d-5c6d-4baf-8add-3b0d7b3dcb6f",
    "part_id": "PRT-2026-000001",
    "action": "Inspect",
    "location": "WH-CENTRAL",
    "inspection_result": "Passed",
    "notes": "Dia 45.02mm, Runout 0.005mm. Quality Cleared."
  }
  ```

---

### 4. Shipments & Delivery Challans (`/shipments`)

#### `GET /shipments`
Lists all multi-part consignments with status, carrier, and dates.

#### `POST /shipments`
Creates an outbound consignment, generates sequential financial year challan number (`DC/YYYY-YY/XXXX`), attaches parts, and renders delivery challan PDF.
- **Role Requirement**: `Admin` only.

#### `GET /shipments/{id}`
Returns shipment detail with live reconciliation metrics:
- `reconciliation`:
  - `total_sent`: Total units dispatched.
  - `total_received`: Total units acknowledged.
  - `total_pending`: Remaining in-transit units.
  - `total_damaged`: Damaged arrivals.
  - `total_short`: Missing units.
  - `progress_pct`: Reconciliation progress (0-100%).
  - `reconciliation_status`: `Reconciled` | `Discrepancy Detected` | `In Transit`.

#### `GET /shipments/{id}/challan.pdf`
Returns generated delivery challan PDF featuring GST, E-Way Bill, transporter, carrier vehicle, line items table, and consignment QR.

---

### 5. Inventory & Location Matrix (`/inventory`)

#### `GET /inventory/summary`
Aggregates enterprise stock balance dynamically across all active facilities:
- `overall`: Total assets, in-stock, in-transit, received, inspected, rejected, awaiting inspection.
- `locations`: Facility-wise breakdown with address, contact person, facility type, and stock metrics.

---

### 6. Global Categorized Search (`/search`)

#### `GET /search?q={query}`
Fast unified search returning categorized results across:
- `parts`: Matches Part ID, Part Number, Name, Serial, Lot.
- `shipments`: Matches Challan Number, Vehicle, Driver, Transporter.
- `locations`: Matches Location Name, ID, Address.
- `users`: Matches User Name, Username, Role.

---

### 7. Reports & Analytics (`/reports`)

#### `GET /reports/dashboard-summary`
Returns operations dashboard KPIs, 7-day velocity chart data, status composition, location stock breakdown, live scan events, and immutable audit logs.

#### `GET /reports/export?report_type={type}&format={format}`
Exports report data in `csv`, `xlsx`, or `pdf`:
- `report_type`: `movement` | `stock` | `challans` | `daily_summary` | `operator_activity` | `rejections`
- `format`: `csv` | `xlsx` | `pdf`

---

### 8. Realtime Telemetry WebSocket (`/ws`)

#### `WS /api/ws`
Full-duplex WebSocket channel. Pushes live scan events, status transitions, and alerts to connected admin portals in real time:
```json
{
  "type": "scan_event",
  "event": {
    "id": 142,
    "part_id": "PRT-2026-000001",
    "action": "Dispatch",
    "location": "PLANT-1",
    "user_name": "Mahesh Pawar",
    "timestamp": "2026-11-20T14:45:00Z"
  },
  "alerts": []
}
```
