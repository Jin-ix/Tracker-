# Database Architecture & Integrity Specification
## Mechanical Parts Tracking & Traceability System

**Motto**: *ONE PART → ONE IDENTITY → ONE COMPLETE HISTORY → FULL TRACEABILITY*

---

### 1. Entity-Relationship Model

```mermaid
erDiagram
    USERS ||--o{ SCAN_EVENTS : records
    USERS ||--o{ AUDIT_LOG : initiates
    USERS ||--o{ SHIPMENTS : dispatches
    USERS ||--o{ SHIPMENTS : receives
    LOCATIONS ||--o{ PARTS : originates
    LOCATIONS ||--o{ PARTS : currently_stored
    LOCATIONS ||--o{ SHIPMENTS : from_location
    LOCATIONS ||--o{ SHIPMENTS : to_location
    PARTS ||--o{ SHIPMENT_ITEMS : included_in
    PARTS ||--o{ SCAN_EVENTS : tracked_by
    PARTS ||--o{ ATTACHMENTS : has_documents
    PARTS ||--o{ ALERTS : triggers
    SHIPMENTS ||--o{ SHIPMENT_ITEMS : contains
    SHIPMENTS ||--o{ SCAN_EVENTS : associated_with
    SHIPMENTS ||--o{ ATTACHMENTS : has_documents
    SHIPMENTS ||--o{ ALERTS : triggers

    PARTS {
        string id PK "PRT-YYYY-XXXXXX"
        string part_number
        string revision
        string name
        string material
        string lot
        string serial
        int quantity
        string origin_location FK
        string manufactured_on "YYYYMMDD"
        string status "PartStatus Enum"
        string current_location FK
        string quality_status "QualityStatus Enum"
        string drawing_url
        string created_by FK
        datetime created_at
    }

    LOCATIONS {
        string id PK "PLANT-1, WH-CENTRAL..."
        string name
        string type "supplier|plant|warehouse|customer|department"
        string address
        string contact
        boolean active
    }

    USERS {
        string id PK "USR-XXXXX"
        string name
        string username UK
        string password_hash
        string role "admin|operator|viewer"
        json assigned_locations
        boolean active
        datetime last_login
        datetime created_at
    }

    SHIPMENTS {
        string id PK "SHP-XXXXXXXX"
        string challan_number UK "DC/YYYY-YY/XXXX"
        datetime challan_date
        string from_location FK
        string to_location FK
        string vehicle_number
        string driver_name
        string driver_phone
        string transporter
        string gst_number
        string eway_bill_number
        string status "ShipmentStatus Enum"
        string dispatched_by FK
        string received_by FK
        string challan_pdf_url
        string remarks
        datetime created_at
    }

    SHIPMENT_ITEMS {
        int id PK
        string shipment_id FK
        string part_id FK
        int quantity_sent
        int quantity_received
        string condition "OK|Damaged|Short"
    }

    SCAN_EVENTS {
        int id PK
        string client_event_id UK "UUID for idempotent sync"
        string part_id FK
        string user_id FK
        string action "Scan|Dispatch|Receive|Inspect"
        datetime timestamp
        string location FK
        string gps
        string device "phone|handheld"
        string shipment_id FK
        boolean offline_flag
        boolean signature_verified
        string notes
    }

    ATTACHMENTS {
        string id PK
        string part_id FK
        string shipment_id FK
        string type "photo|certificate|challan|drawing"
        string url
        string file_name
        string uploaded_by FK
        datetime created_at
    }

    ALERTS {
        string id PK "ALT-XXXXXXXX"
        string type "invalid_code|data_mismatch|destination_mismatch|rejected_part|damaged_receipt"
        string part_id FK
        string shipment_id FK
        string message
        string severity "info|warning|error|critical"
        datetime raised_at
        string acknowledged_by FK
        datetime acknowledged_at
    }

    AUDIT_LOG {
        int id PK
        string actor
        string action "REGISTER_PART|CREATE_SHIPMENT|UPDATE_SETTINGS..."
        string entity "Part|Shipment|User|Location"
        string entity_id
        json before
        json after
        datetime timestamp
    }

    SYSTEM_SETTINGS {
        string key PK
        json value
        string description
        datetime updated_at
    }
```

---

### 2. Status Transition State Machines

#### Part Status Machine
```
[Registered] ──> [In Stock] ──> [Dispatched] ──> [In Transit] ──> [Received] ──> [Inspected]
       │             │                                                              │
       │             │                                                              ├──> [Passed]
       │             │                                                              ├──> [Rejected] (Locked)
       │             │                                                              └──> [Rework]
       v             v
 (Cannot dispatch if QualityStatus == Rejected)
```

- **Transition Invariants**:
  - A part cannot be received unless it was previously `Dispatched` or `In Transit`.
  - A part marked `Rejected` can never be added to an outbound shipment.
  - A part in `In Transit` cannot be dispatched again.

#### Shipment Status Machine
```
[Created] ──> [Dispatched] ──> [In Transit] ──> [Received] ──> [Verified] ──> [Closed]
```

- Discrepancy Reconciliation:
  - If `quantity_received < quantity_sent`, marked as `Short`.
  - If items arrive compromised, recorded as `Damaged`.
  - Discrepancy triggers an automatic `Alert` and updates the shipment reconciliation bar.

---

### 3. Append-Only Integrity Architecture

To prevent falsification of tracking records, `scan_events` and `audit_log` are strictly append-only.

#### Database Triggers
- **SQLite Triggers**:
  ```sql
  CREATE TRIGGER prevent_scan_events_update BEFORE UPDATE ON scan_events BEGIN
      SELECT RAISE(FAIL, 'scan_events table is append-only. UPDATE not allowed.');
  END;
  CREATE TRIGGER prevent_scan_events_delete BEFORE DELETE ON scan_events BEGIN
      SELECT RAISE(FAIL, 'scan_events table is append-only. DELETE not allowed.');
  END;
  ```
- **PostgreSQL Triggers**:
  ```sql
  CREATE OR REPLACE FUNCTION block_append_only_modification() RETURNS trigger AS $$
  BEGIN
      RAISE EXCEPTION 'Table is append-only. UPDATE and DELETE are strictly forbidden.';
  END;
  $$ LANGUAGE plpgsql;

  CREATE TRIGGER trg_block_scan_events_mod BEFORE UPDATE OR DELETE ON scan_events
  FOR EACH ROW EXECUTE FUNCTION block_append_only_modification();
  ```

#### Application & ORM Listeners
- SQLAlchemy `@event.listens_for(ScanEvent, "before_update")` and `before_delete` raise `PermissionError` in Python prior to issuing SQL queries.
- Zero delete or update endpoints exist in FastAPI for scan events or audit logs.

---

### 4. Database Migrations (Alembic)

Alembic migrations are configured under `backend/alembic/`.
- Stamped revision: `c419c1fd840e` (Head).
- To generate a new revision:
  ```bash
  cd backend
  python -m alembic revision --autogenerate -m "description"
  ```
- To apply migrations:
  ```bash
  cd backend
  python -m alembic upgrade head
  ```
