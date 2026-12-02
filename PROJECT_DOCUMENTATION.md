# Enterprise Mechanical Parts Tracking & Traceability Platform
## Comprehensive Technical Architecture, Functional Specification & Operational Manual

> [!NOTE]
> For an exhaustive, component-by-component frontend reference including UI mockups, form validation rules, API client functions, Dexie.js offline schema, and full TypeScript interfaces, refer to the dedicated [Frontend Architecture, Functions & Operational Reference Manual](file:///e:/Tracker/FRONTEND_ARCHITECTURE_AND_SYSTEM_DETAILS.md).

---

## 1. Executive Overview & Industrial Mission

The **Mechanical Parts Tracking & Traceability Platform** is a full-stack, enterprise-grade industrial ERP system engineered to provide cradle-to-grave identification, real-time inventory management, inter-facility movement tracking, and quality assurance for precision mechanical components.

In modern manufacturing and industrial logistics—such as aerospace, defense, automotive, heavy engineering, and energy systems—component traceability is a critical operational and regulatory requirement. Traditional inventory systems treat parts as fungible inventory counts in a database. This platform operates on the core industrial principle:

$$\text{ONE INDIVIDUAL PART} \longrightarrow \text{ONE CRYPTOGRAPHIC DIGITAL IDENTITY} \longrightarrow \text{ONE IMMUTABLE CHRONOLOGY}$$

### Primary Capabilities:
1. **Cryptographically Signed Part Identification**: Every mechanical component is uniquely serialized and identified via high-density 2D QR codes carrying an 8-character hex HMAC-SHA256 signature, eliminating counterfeits and unauthorized duplication.
2. **Dedicated Mobile & Handheld Scanning**: A Progressive Web App (PWA) scanner portal engineered for rugged shop-floor environments, supporting mobile device cameras, USB/Bluetooth keyboard-wedge hardware barcode scanners, and offline-first IndexedDB queue synchronization.
3. **Dedicated Scanned Part Information Page**: Instantaneous access to an 8-section read-only technical record upon scanning, including dimensional specifications, material grades, origin facility, active delivery challans, movement chronology, and quality inspection history.
4. **Multi-Echelon Facility Custody**: Real-time tracking across suppliers, manufacturing plants, central warehouses, internal departments, and customer drop-points.
5. **Consignments & Delivery Challans**: End-to-end material dispatch, automated PDF Delivery Challan generation with QR verification labels, and real-time destination reconciliation (quantities sent vs. received vs. damaged/short).
6. **Immutable Audit & Security Rules**: Database-enforced append-only logs for scan events and administrative audits. Direct modifications or deletions of movement history are strictly forbidden.
7. **Multi-Role RBAC**: Strict separation of concerns between System Administrators, Field Operators (restricted to assigned facilities), and Read-Only Compliance Viewers.

---

## 2. High-Level System Architecture

The platform follows a modern, decoupled microservices-ready architecture:

```mermaid
graph TD
    subgraph Client Tier
        UI_Admin["Enterprise Admin Web App<br/>(React 18 + TS + Tailwind)"]
        UI_Scanner["Shop-Floor Scanner PWA<br/>(Camera / Zebra / Honeywell HID)"]
        UI_Viewer["Auditor & Client Portal<br/>(Read-Only UI)"]
    end

    subgraph Edge & Proxy Tier
        Nginx["Reverse Proxy / Nginx<br/>(Port 80 / 443)<br/>Static Asset Cache & API Gateway"]
    end

    subgraph Application Tier
        FastAPI["FastAPI ASGI Application<br/>(Python 3.12, Uvicorn)"]
        AuthModule["RBAC & JWT Auth<br/>(Passwords & 4-Digit Shop PINs)"]
        CryptoModule["HMAC-SHA256 Crypto Engine<br/>(Tamper & Signature Verification)"]
        PDFModule["Industrial PDF Engine<br/>(ReportLab Delivery Challans & Labels)"]
        SyncModule["Offline Sync Processor<br/>(Idempotent UUID Ingestion)"]
        WSModule["Real-Time WebSocket Hub<br/>(Live Telemetry & Alert Broadcasts)"]
    end

    subgraph Data & Storage Tier
        DB[("Relational Database<br/>PostgreSQL 16 / SQLite 3<br/>(Alembic Migrations)")]
        FileStore[("Document & Label Store<br/>Local / S3 Compatible Storage")]
        DexieDB[("Client Local IndexedDB<br/>(Dexie.js Offline Ledger)")]
    end

    UI_Admin -->|HTTPS / WSS| Nginx
    UI_Scanner -->|HTTPS / WSS| Nginx
    UI_Viewer -->|HTTPS / WSS| Nginx

    UI_Scanner <-->|Local Cache & Queue| DexieDB

    Nginx -->|Proxy /api| FastAPI
    FastAPI --> AuthModule
    FastAPI --> CryptoModule
    FastAPI --> PDFModule
    FastAPI --> SyncModule
    FastAPI --> WSModule

    FastAPI --> DB
    FastAPI --> FileStore
```

### Architectural Principles:
- **Clean RESTful API**: Structured endpoint hierarchy versioned under `/api/v1` (active under `/api`).
- **Reactive WebSocket Telemetry**: Real-time bi-directional channel (`/api/ws`) pushing scan events, shipment status transitions, and critical tamper alerts to connected admin consoles without polling.
- **Offline-First Resilience**: Field operators can continue scanning and logging dispatches or receipts in cellular/Wi-Fi dead zones. Scans queue into client-side IndexedDB and automatically flush with UUID idempotency upon reconnecting.
- **Zero-Trust QR Validation**: Embedded QR payloads are verified against the server-side HMAC secret. Any bit-level tampering in the QR immediately triggers a high-severity security alert and blocks processing.

---

## 3. Technology Stack & Component Specifications

| Tier | Component / Technology | Version | Purpose / Architectural Responsibility |
| :--- | :--- | :--- | :--- |
| **Frontend Framework** | React | 18.3+ | Component-driven user interface architecture |
| **Language** | TypeScript | 5.5+ | Strict static typing, interfaces, and DTO safety |
| **Build Tooling** | Vite | 6.0+ | Fast HMR, Rollup production bundler, CSS minification |
| **Styling Engine** | Tailwind CSS | 3.4+ | Utility-first styling with custom industrial palette |
| **Icons & Visuals** | Lucide React | 0.400+ | Cohesive industrial engineering iconography |
| **Charts & Metrics** | Recharts | 2.12+ | SVG operational charts (velocity, distribution) |
| **Client Database** | Dexie.js (IndexedDB) | 4.0+ | Offline scan queue and local caching |
| **Optical Scanning** | html5-qrcode | 2.3+ | Low-latency camera viewfinder and QR/DataMatrix engine |
| **Backend Framework** | FastAPI | 0.111+ | High-performance Python ASGI web framework |
| **Python Runtime** | CPython | 3.12+ | Fast execution, native typing, standard library security |
| **ORM & Database** | SQLAlchemy | 2.0+ | Object Relational Mapper with declarative models |
| **Migrations** | Alembic | 1.13+ | Automated schema migration and revision control |
| **Data Validation** | Pydantic | 2.7+ | Request/response DTO schemas and type coercion |
| **PDF Generation** | ReportLab | 4.2+ | Industrial Delivery Challan & 50x30mm thermal label PDFs |
| **2D Code Generation**| Segno | 1.6+ | High-density MicroQR and QR code rasterization |
| **Security & Crypto** | PyJWT / Passlib / Cryptography | Latest | HMAC-SHA256, bcrypt password hashing, JWT bearer tokens |
| **Production Server** | Uvicorn / Nginx | Latest | High-concurrency ASGI workers behind Nginx reverse proxy |
| **Containerization** | Docker & Docker Compose | Latest | Multi-stage build images for frontend and backend |

---

## 4. Domain Data Model & Entity-Relationship Schema

The database model is built for strict traceability, multi-tenant location handling, and append-only auditability.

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
        string part_number "Manufacturer Part Number"
        string revision "Design Rev (e.g. A, B)"
        string name "Technical Part Name"
        string material "Material Specification"
        string lot "Batch / Melt Number"
        string serial "Serial Number"
        int quantity "Standard unit quantity"
        string origin_location FK "Origin facility ID"
        string manufactured_on "YYYYMMDD"
        string status "Registered|In Stock|In Transit|Received|Inspected|Rejected"
        string current_location FK "Current location ID"
        string quality_status "Pending|Passed|Rejected|Rework"
        string drawing_url "Engineering drawing PDF"
        string created_by FK "User ID"
        datetime created_at "Timestamp"
    }

    LOCATIONS {
        string id PK "PLANT-1, WH-CENTRAL, etc."
        string name "Full Facility Name"
        string type "supplier|plant|warehouse|customer|department"
        string address "Physical Address"
        string contact "Contact details"
        boolean active "Active flag"
        datetime created_at "Timestamp"
    }

    SHIPMENTS {
        string id PK "SHP-YYYY-XXXX"
        string challan_number UK "DC/YYYY-YY/XXXX"
        datetime challan_date "Date of issue"
        string from_location FK "Origin location ID"
        string to_location FK "Destination location ID"
        string vehicle_number "Vehicle registration"
        string driver_name "Driver full name"
        string driver_phone "Driver mobile number"
        string transporter "Logistics carrier"
        string gst_number "GSTIN number"
        string eway_bill_number "E-Way bill number"
        string status "Created|Dispatched|In Transit|Received|Verified|Closed"
        string dispatched_by FK "User ID"
        string received_by FK "User ID"
        string challan_pdf_url "PDF challan file path"
        string remarks "Logistics notes"
        datetime created_at "Timestamp"
    }

    SHIPMENT_ITEMS {
        int id PK "Autoincrement"
        string shipment_id FK "Shipment ID"
        string part_id FK "Part ID"
        int quantity_sent "Sent quantity"
        int quantity_received "Received quantity"
        string condition "OK|Damaged|Short"
    }

    SCAN_EVENTS {
        int id PK "Autoincrement"
        string client_event_id UK "UUIDv4 for idempotent sync"
        string part_id FK "Part ID"
        string user_id FK "Operator User ID"
        string action "Scan|Dispatch|Receive|Inspect"
        datetime timestamp "Timestamp of scan"
        string location FK "Facility ID where scanned"
        string gps "Latitude,Longitude"
        string device "phone|handheld"
        string shipment_id FK "Associated shipment ID"
        boolean offline_flag "Was logged offline"
        boolean signature_verified "HMAC signature valid"
        string notes "Remarks"
    }

    AUDIT_LOG {
        int id PK "Autoincrement"
        string event_id UK "UUIDv4"
        string user_id FK "User ID"
        string action "CREATE_PART|DISPATCH|RECEIVE|INSPECT|LOGIN|..."
        string entity_type "part|shipment|user|location"
        string entity_id "Entity Primary Key"
        json before_state "State before mutation"
        json after_state "State after mutation"
        string ip_address "Client IP"
        datetime timestamp "Timestamp"
    }

    ALERTS {
        string id PK "ALT-XXXXXXXX"
        string type "tampered_code|data_mismatch|out_of_sequence|unauthorized"
        string part_id FK "Optional Part ID"
        string shipment_id FK "Optional Shipment ID"
        string message "Human-readable alert"
        string severity "info|warning|critical"
        boolean is_acknowledged "Acknowledged flag"
        string acknowledged_by FK "User ID"
        datetime raised_at "Timestamp"
    }

    USERS {
        string id PK "USR-XXXXX"
        string name "Full Name"
        string username UK "Login Username"
        string password_hash "Bcrypt hash"
        string role "admin|operator|viewer"
        json assigned_locations "Array of facility IDs"
        boolean active "Active flag"
        datetime last_login "Timestamp"
        datetime created_at "Timestamp"
    }
```

### Database Immutability & Integrity Safeguards:
- **Append-Only Tables**: `scan_events` and `audit_log` cannot be altered or deleted. Database-level triggers block `UPDATE` and `DELETE` commands, ensuring evidence integrity for quality audits.
- **Single Source of Truth**: When scanning a part, if physical label fields and central database fields conflict, central database records prevail, and a `data_mismatch` warning is logged automatically.
- **Idempotency**: Every scan event carries a unique `client_event_id` (UUIDv4). Re-submitting the same scan from a reconnected offline device does not duplicate movement records.

---

## 5. Cryptographic Verification & QR Code Security Protocol

To prevent counterfeit parts, unauthorized duplication, or label forgery in the supply chain, the platform implements a standardized cryptographic signing mechanism.

### 5.1 QR Payload Structure
The physical QR label encodes a high-density, pipe-delimited payload conforming to standard `PT1`:

$$\text{Payload Format: } \texttt{PT1|PartID|PartNo|Rev|Name|Material|Lot|Serial|Qty|Origin|Date|HMAC}$$

#### Example Production Payload:
```text
PT1|PRT-2026-000123|SH-4521|B|Drive Shaft Splined|EN8|L-0911|SN-00123|1|PLANT-1|20261120|9F3A2C1D
```

#### Field Matrix:
| Pos | Field Identifier | Description | Validation Constraints | Example |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Version Tag** | Format version identifier | Fixed string `PT1` | `PT1` |
| 2 | **Part ID** | System-unique Part identifier | Format `PRT-YYYY-XXXXXX` | `PRT-2026-000123` |
| 3 | **Part Number** | Engineering drawing / model number | Alphanumeric string | `SH-4521` |
| 4 | **Revision** | Engineering revision code | Single or multi-character | `B` |
| 5 | **Part Name** | Descriptive technical title | Sanitized string | `Drive Shaft Splined` |
| 6 | **Material** | Metallurgical / polymer grade | Industrial grade standard | `EN8 / 42CrMo4` |
| 7 | **Lot / Heat** | Manufacturing batch / melt code | Traceability lot string | `L-0911` |
| 8 | **Serial Number** | Piece serial identifier | Unique per batch | `SN-00123` |
| 9 | **Quantity** | Standard piece count | Positive integer | `1` |
| 10 | **Origin Facility**| Manufacturing plant of origin | Valid Location ID | `PLANT-1` |
| 11 | **Mfg Date** | Production completion date | Format `YYYYMMDD` | `20261120` |
| 12 | **Signature** | Cryptographic authenticity signature | 8-character uppercase hex | `9F3A2C1D` |

### 5.2 Cryptographic Signing & Verification Algorithm

```mermaid
sequenceDiagram
    autonumber
    actor Admin as System Admin
    participant Server as FastAPI Server
    participant QR as Label Generator (Segno)
    actor Operator as Field Operator
    participant Scanner as Mobile Scanner PWA

    Admin->>Server: Register Part (Part Details)
    Server->>Server: Concatenate Fields 1..11 with '|' delimiter
    Server->>Server: Compute HMAC-SHA256(Message, QR_HMAC_SECRET)
    Server->>Server: Extract first 4 bytes (8 hex characters)
    Server->>QR: Generate QR Code (Fields 1..11 + '|' + HMAC)
    QR-->>Admin: Printable 50x30mm Label PDF

    Operator->>Scanner: Scans QR Code on Part
    Scanner->>Server: Submit Raw QR String via /api/scans/lookup
    Server->>Server: Split Raw String by '|'
    Server->>Server: Recompute HMAC over Fields 1..11
    alt Signature Matches & Part Exists in DB
        Server-->>Scanner: 200 OK + Verified Digital Identity Record
    else Signature Mismatch or Malformed
        Server->>Server: Raise Critical Alert ('tampered_code')
        Server-->>Scanner: 400 Bad Request (Invalid / Tampered Code)
    end
```

$$\text{HMAC Hex} = \text{HexEncode}\left(\text{HMAC-SHA256}\left(K, M\right)\right)[0:8]$$
Where $K = \text{Server-Side Secret Key}$ and $M = \text{Fields 1 through 11 joined by } |$.

---

## 6. Detailed Functional Modules & User Interfaces

The platform features two primary user-facing applications: the **Enterprise Admin & Management Portal** and the **Mobile Scanner PWA**.

```
┌────────────────────────────────────────────────────────────────────────┐
│                        MECHANICAL PARTS TRACKER                        │
├──────────────────────────────────┬─────────────────────────────────────┤
│    ENTERPRISE ADMIN PORTAL       │        MOBILE SCANNER PORTAL        │
├──────────────────────────────────┼─────────────────────────────────────┤
│ • Public Industrial Landing Page │ • Dark High-Contrast Viewfinder     │
│ • Secure Authentication & RBAC   │ • Hardware Barcode Scanner Listener │
│ • Operations Control Dashboard   │ • Offline Queue (IndexedDB/Dexie)   │
│ • Master Parts Register & Import │ • Scanned Part Information Page     │
│ • Deep Part Traceability Dossier │ • Outbound Dispatch Workflow        │
│ • Location Inventory Matrix      │ • Inbound Receipt & Verification    │
│ • Consignments & Challan PDF Gen │ • Quality Inspection Logging        │
│ • Real-time Scan Logs & Auditing │ • Staged Batch Consignment Scanning │
│ • System Alert Management        │ • Operator Personal Scan Log        │
│ • Facility & User Management     │ • Real-Time Offline Sync Pill       │
│ • Company & Cryptographic Config │ • Dedicated Read-Only Viewer Mode   │
└──────────────────────────────────┴─────────────────────────────────────┘
```

---

### 6.1 Public Industrial Landing Page (`/`)
An enterprise showcase designed for prospective industrial clients, operations managers, and auditors.
- **Hero Presentation**: High-contrast industrial navy hero section with real-time operational metrics and fast access buttons.
- **Workflow Progression Timeline**: Visual walkthrough of part registration, label issuance, field scanning, transit custody, and quality acceptance.
- **Capabilities Matrix**: Interactive cards detailing zero-trust cryptographic security, multi-facility coordination, delivery challans, and offline resilience.
- **System Architecture Visualizer**: Multi-tier diagram illustrating edge caching, FastAPI core, database isolation, and hardware scanning integration.
- **Security & Compliance Standards**: Highlighting append-only database triggers, HMAC-SHA256 signing, and ISO 9001 / IATF 16949 audit compliance.

---

### 6.2 Authentication & Role-Based Access Control (`/login`)
The platform implements strict role-based access control (RBAC) with tailored authentication methods.

#### User Roles & Privileges:
1. **System Administrator (`admin`)**:
   - Access: Full access to all modules, facilities, and configuration settings.
   - Capabilities: Register parts, issue shipments, manage users/facilities, acknowledge alerts, edit company profiles, view full system audit logs.
2. **Field Operator (`operator`)**:
   - Access: Confined to the Mobile Scanner Portal (`/scan`).
   - Facilities: Restricted strictly to assigned facilities (e.g., Plant 1 or Central Warehouse).
   - Capabilities: Scan QR codes, view scanned part information, record dispatches, perform inbound receiving, log quality inspections.
   - Restrictions: Blocked with HTTP 403 Forbidden from accessing administrative endpoints (`/admin/*`, `/users`, `/settings`).
3. **Compliance Auditor / Viewer (`viewer`)**:
   - Access: Dedicated read-only access to the Admin Portal (`/viewer/dashboard`).
   - Capabilities: View inventory matrix, browse parts registers, inspect shipment reconciliation progress, audit scan histories.
   - Restrictions: All mutation buttons (Register Part, Create Challan, Add User, Add Facility) are completely hidden and protected by backend RBAC.

#### Authentication Methods:
- **Corporate Password Login**: Standard username and alphanumeric password hashed with `bcrypt`.
- **Shop-Floor Numeric PIN**: Rugged mobile terminals support fast 4-digit numeric PIN authentication for operators wearing industrial gloves.
- **Quick Demo Switcher**: One-click preset authentication switcher on the login interface for seamless demonstration across Admin, Viewer, and Operator profiles.

---

### 6.3 Operations Control Center (`/admin/dashboard`)
The central nervous system for plant managers and logistics coordinators.
- **KPI Ribbon (6 Vital Metrics)**:
  1. *Total Active Registered Parts*
  2. *Parts In Stock (Available)*
  3. *Parts In Transit (Active Dispatches)*
  4. *Active Consignments / Challans*
  5. *Quality Rejections / Quarantined*
  6. *Unresolved Security Alerts*
- **7-Day Movement Velocity Chart**: Real-time dual-bar chart visualizing daily inbound vs. outbound component transfers.
- **Stock Status Composition Breakdown**: Proportional distribution meters displaying parts across In Stock, In Transit, Received, and Quality Quarantine.
- **Multi-Facility Matrix Summary**: Instant inventory distribution table across all suppliers, plants, and warehouses.
- **Live WebSocket Scan Feed**: Streaming ticker capturing real-time scans as they occur on the shop floor, indicating timestamp, part number, action, location, and operator.
- **Real-Time Audit Log & Active Alert Drawer**: Immediate notification of anomalies with one-click administrative acknowledgment.

---

### 6.4 Master Parts Register & Bulk Import (`/admin/parts`)
The comprehensive catalog of all serialized components manufactured or handled by the enterprise.
- **Dynamic Search & Filtering**: Multi-parameter search by Part ID, Manufacturer Part Number, Batch/Lot, Current Location, and Lifecycle Status.
- **Single Component Registration Modal**:
  - Two-column technical input form: Part Number, Design Revision, Technical Name, Material Specification, Heat/Lot Number, Serial Number, Quantity, Origin Facility, and Manufacturing Date.
  - Automatic sequential ID assignment (`PRT-YYYY-XXXXXX`).
  - Automatic cryptographic HMAC-SHA256 generation.
- **Bulk CSV / Excel Import Engine**:
  - Drag-and-drop file ingestion supporting `.xlsx`, `.xls`, and `.csv`.
  - Client-side template download (`parts_import_template.csv`).
  - Pre-import validation preview flagging malformed rows, duplicate serials, or missing location references before database commit.
- **Instant Label Printing**: Direct one-click download of individual 50x30mm thermal label PDFs with QR codes and human-readable parameters.

---

### 6.5 Deep Part Detail & Traceability Dossier (`/admin/parts/:id`)
A complete 360-degree technical record of an individual component.
- **Identification & Technical Specifications**: Part number, revision, material grade, lot, serial, quantity, creation date, and registering engineer.
- **Origin vs. Current Custody**: Side-by-side facility comparison showing where the part was manufactured versus its present physical location.
- **Interactive QR Code Preview & Direct Download**: High-resolution rasterization of the signed QR payload with a direct button to print thermal labels.
- **Chronological Movement History Timeline**: Append-only visual timeline showing every state change (Registered $\rightarrow$ Dispatched $\rightarrow$ Received $\rightarrow$ Inspected), including exact timestamps, acting operators, carrier vehicles, and physical locations.
- **Quality Audit Ledger**: Record of metallurgical and dimensional inspections, with measured values, observation remarks, and pass/fail verdicts.
- **Engineering Blueprint & Mill Certificate Attachments**: File vault for uploaded technical drawings, material test reports, and compliance certificates.

---

### 6.6 Multi-Echelon Location Inventory Matrix (`/admin/inventory`)
A visual inventory dashboard organized across the enterprise's physical network.
- **Categorized Facility Cards**: Grouped by facility type (Suppliers, Manufacturing Plants, Warehouses, Internal Departments, Customer Destinations).
- **Stock Status Segmentation**: Per-facility breakdown of components:
  - *In Stock (Available for Use / Dispatch)*
  - *In Transit (Dispatched to this Location)*
  - *Quality Quarantine / Under Inspection*
  - *Rejected / Scrapped / Defective*
- **Facility Contact & Metadata**: Manager name, phone number, physical address, and facility status indicators.

---

### 6.7 Consignments & Delivery Challans (`/admin/shipments`, `/admin/shipments/:id`)
Industrial logistics management for inter-facility transfers and customer deliveries.
- **Consignment Register**: Overview of all active and historic material movements with status badges (`Created`, `Dispatched`, `In Transit`, `Received`, `Verified`, `Closed`).
- **Create Delivery Challan Modal**:
  - Origin and Destination selection.
  - Carrier logistics: Transporter name, Vehicle Registration Number, Driver Name, Driver Mobile Number, Transporter GSTIN, and Government E-Way Bill Number.
  - Multi-part selector: Add individual registered parts currently in stock at the origin location to the shipment manifest.
- **Automated Delivery Challan PDF Generation**:
  - Generates formal, print-ready PDF Delivery Challans adhering to standard industrial logistics layouts using ReportLab.
  - Contains company letterhead, consignor and consignee details, tax identification, transport details, itemized part manifest table, QR verification code, and signature blocks.
- **Real-Time Consignment Delivery Reconciliation**:
  - Live reconciliation progress bar tracking received items vs. dispatched items.
  - Status evaluation: `Fully Reconciled`, `Partially Received`, or `Discrepancy Detected`.
  - Itemized manifest table highlighting damaged quantities, shortages, and receiving inspection notes.

---

### 6.8 Append-Only Scan Audit Logs & Alerts (`/admin/scans`, `/admin/alerts`)
Comprehensive compliance, security, and anomaly oversight.
- **Scan Logs Table (`/admin/scans`)**:
  - Filterable by Part ID, Event Type (Scan, Dispatch, Receive, Inspect), Facility, and Date Range.
  - Device indicator (Mobile Camera vs. Hardware Handheld Scanner).
  - Offline sync indicator displaying whether the event originated from an offline cache.
  - CSV export capability for external auditing.
- **Security Alert Center (`/admin/alerts`)**:
  - Automated anomaly detection flagging:
    - `tampered_code`: Malformed or forged QR codes failing HMAC verification.
    - `data_mismatch`: Scanned QR payload attributes disagreeing with central database records.
    - `out_of_sequence`: Irregular movement sequences (e.g., Receive recorded without prior Dispatch).
    - `unauthorized`: Operators attempting scans at facilities not in their assigned locations.
  - Severity classification: `Critical` (red), `Warning` (amber), `Info` (blue).
  - Administrative acknowledgment workflow recording user ID and resolution timestamp.

---

### 6.9 Facility & User Administration (`/admin/locations`, `/admin/users`)
Enterprise directory and access configuration.
- **Locations Master (`/admin/locations`)**: Register new manufacturing plants, satellite warehouses, supplier docks, or customer sites with address and contact details.
- **User RBAC Management (`/admin/users`)**:
  - Provision user accounts with specific roles (`admin`, `operator`, `viewer`).
  - Configure alphanumeric passwords and numeric 4-digit shop-floor PINs.
  - Multi-facility containment: Assign operators to specific location IDs, restricting where they can execute transactions.

---

### 6.10 Company Profile & Cryptographic Configuration (`/admin/settings`)
Administrative settings governing enterprise branding and cryptographic health.
- **Company Legal Information**: Configures legal business name, registered address, GSTIN, and contact details printed dynamically on Delivery Challans.
- **Cryptographic Engine Telemetry**: Displays the active HMAC-SHA256 algorithm status, secret key health, and signature verification statistics.

---

### 6.11 Dedicated Viewer Portal (`/viewer/dashboard`)
Designed specifically for third-party quality inspectors, external clients, and regulatory auditors.
- Displays an unobtrusive green "Viewer Access (Read-Only)" banner across the interface.
- Provides comprehensive access to view dashboards, browse inventory matrices, inspect part lifecycles, and check shipment reconciliation.
- Completely strips out mutation buttons, modal triggers, and write operations to guarantee an uncompromised audit view.

---

## 7. In-App Mobile Scanner Portal (Shop-Floor PWA)

The Scanner Portal (`/scan`) is a specialized Progressive Web App engineered for high-throughput shop-floor operations.

```
┌────────────────────────────────────────────────────────┐
│ [←] SCANNER PORTAL                    🟢 Pune Plant 1 │
│ 📶 ONLINE (Synced)                      Operator: Suresh│
├────────────────────────────────────────────────────────┤
│                                                        │
│                    ┌──────────────┐                    │
│                    │ ┌          ┐ │                    │
│                    │   [CAMERA]   │                    │
│                    │   ════════   │ ◄── Pulsing Beam   │
│                    │ └          ┘ │                    │
│                    └──────────────┘                    │
│                   [⚡ Torch]  [🔄 Flip]                 │
│                                                        │
│   Ready for Hardware Scanners (USB/Bluetooth HID)     │
│   ───────────────────────────────────────────────────  │
│   [ Enter Part ID Manually: PRT-2026-XXXXXX  ] [Find]  │
├────────────────────────────────────────────────────────┤
│ QUICK ACTIONS:                                         │
│ [ 📦 Staged Batch Scan ]    [ 🕒 My Scan History ]     │
└────────────────────────────────────────────────────────┘
```

---

### 7.1 Viewfinder & Hardware Scanner Listener
- **Camera Viewfinder**:
  - Custom dark UI overlay with illuminated cyan corner brackets and a pulsing animated laser scanning beam.
  - High-framerate scanning powered by `html5-qrcode`.
  - Touch controls to switch between front and rear cameras and toggle the device's LED flashlight/torch.
- **Hardware Keyboard-Wedge Scanner Listener**:
  - Seamlessly captures input from industrial 2D barcode imagers (Zebra, Honeywell, Datalogic) connected via USB or Bluetooth.
  - Detects rapid sequential keystrokes terminating in an `Enter` character.
  - Operates globally across the screen without requiring the operator to tap into an input field.
- **Manual Input Fallback**:
  - Text entry field allowing operators to input or paste Part IDs directly if a physical label is damaged.

---

### 7.2 Offline Operation & Sync Engine
In manufacturing plants with thick concrete walls or warehouses with poor connectivity, network dropouts are common.
- **Dexie.js (IndexedDB) Integration**: When the device detects `navigator.onLine === false`, the scanner does not fail. Movement transactions are committed locally into IndexedDB with an offline flag and a unique UUIDv4 `client_event_id`.
- **Visual Online/Offline Sync Pill**:
  - Displays a green "Online" badge when connected.
  - Transitions to an amber "Offline Mode (X pending)" badge when disconnected.
- **Automatic Background Sync**: As soon as internet connectivity is restored, the client queues and sends pending transactions to `/api/scans/record` without user intervention.

---

### 7.3 Scanned Part Information Page (`/scan/part/:id`)
Immediately upon scanning a valid QR code, the operator is directed to a comprehensive, read-only digital identity record.

#### 8 Comprehensive Technical Sections:
1. **Header & Cryptographic Verification Pill**: Displays Part ID and an illuminated green badge reading `Verified Digital Identity` confirming that the HMAC-SHA256 signature is valid.
2. **Identification & Specifications**: Part Name, Manufacturer Part Number, Revision, Material Specification, Heat/Lot, Serial Number, Quantity, and Manufacturing Date.
3. **Location & Custody**: Highlights the originating plant and current physical location, with an alert if the part is located outside the operator's home plant.
4. **Active Delivery Challan / Transit Status**: If the part is in transit, displays the active Challan Number, Dispatched Date, Transporter, Vehicle Plate Number, and Driver Name/Phone.
5. **Movement History Chronology**: Visual vertical timeline of all past transactions (Dispatches, Inward Receipts, Quality Audits).
6. **Quality Inspection Record**: Displays latest metallurgical and dimensional check results (Passed, Rejected, Rework), inspector name, and notes.
7. **Technical Documents & Label Asset**: Direct links to view engineering drawings and re-download the 50x30mm thermal label PDF.
8. **Sticky Bottom Action Trigger**: A persistent action bar featuring a "Scan Another" button and a "Record Movement Transaction" button (enabled only for authorized operators).

---

### 7.4 Shop-Floor Movement & Quality Transactions

When an operator taps **Record Movement Transaction**, a modal opens offering context-aware workflows:

```
┌───────────────────────────────────────────────┐
│           SELECT MOVEMENT WORKFLOW            │
│           PRT-2026-000123 (Drive Shaft)       │
├───────────────────────────────────────────────┤
│ [ 🚚 Outbound Dispatch                      ] │
│    Transfer part to carrier & delivery challan│
│                                               │
│ [ ✅ Inbound Receipt                         ] │
│    Acknowledge arrival & record condition     │
│                                               │
│ [ 🛡️ Quality Inspection                     ] │
│    Record Pass / Reject / Rework verdict      │
└───────────────────────────────────────────────┘
```

#### 1. Outbound Dispatch Workflow (`/scan/dispatch`):
- Used when shipping a part from the current plant to another plant, warehouse, or customer.
- **Input Fields**: Destination Facility dropdown, Vehicle Registration Number, Driver Name, Driver Phone Number, and Dispatch Remarks/Gate Pass Number.
- Updates part status to `In Transit` and logs a signed dispatch event.

#### 2. Inbound Receipt Workflow (`/scan/receive`):
- Used when a shipment arrives at the destination dock.
- **Physical Condition Verification**: Quick-toggle buttons:
  - `OK` (Conforming delivery)
  - `Damaged` (Physical packaging or component defect flagged)
  - `Short` (Discrepant quantity)
- **Received Quantity**: Numeric input confirming count.
- **Receiving Remarks**: Field for seal numbers and driver verification.
- Updates part status to `Received` (or `In Stock` / `Rejected`) and advances shipment reconciliation.

#### 3. Quality Inspection Workflow (`/scan/inspect`):
- Used by QA inspectors before parts are cleared for assembly or stock.
- **Quality Verdict**:
  - `Passed` (Conforming part $\rightarrow$ Status: `In Stock`)
  - `Rejected` (Non-conforming part $\rightarrow$ Status: `Rejected`)
  - `Rework` (Requires machining/correction $\rightarrow$ Status: `Rework`)
- **Measurements**: Free-text field for dimensional values (e.g., `Dia 45.02mm, Runout 0.005mm`).
- **Observations & Remarks**: Metallurgical, surface finish, or hardness findings.

#### 4. Staged Batch Scanning (`/scan/batch`):
- Used at high-volume dispatch or receiving docks.
- Operators can scan multiple parts sequentially without leaving the camera screen.
- Scanned items populate a live staged manifest table. Once all parts are scanned, the operator submits the batch in a single consolidated transaction.

#### 5. Operator Personal Scan History (`/scan/history`):
- Provides operators with a personal chronological log of all scans performed during their shift, complete with timestamps and quick navigation links.

---

## 8. RESTful API Reference Catalog

The backend exposes a structured, OpenAPI-compliant REST API.

### 8.1 Authentication Endpoints (`/api/auth`)
| Method | Endpoint | Role Required | Request Body / Parameters | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/auth/login` | Public | `{ username, password }` | Authenticates user (password or PIN) and returns JWT Bearer token |
| `GET` | `/auth/me` | Authenticated | None (Bearer Token) | Returns current authenticated user profile and assigned locations |

### 8.2 Parts Management (`/api/parts`)
| Method | Endpoint | Role Required | Request Body / Parameters | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/parts` | Admin, Viewer | `?status=&location=&search=&skip=&limit=` | Returns paginated list of mechanical parts |
| `POST` | `/parts` | Admin | `PartCreate` JSON | Registers a new component, generates ID, and signs QR |
| `GET` | `/parts/{id}` | Authenticated | None | Retrieves comprehensive part dossier, history, and active shipment |
| `PUT` | `/parts/{id}` | Admin | `PartUpdate` JSON | Updates technical parameters and logs audit event |
| `POST` | `/parts/bulk-import` | Admin | Multipart file (`.xlsx`, `.csv`) | Bulk imports parts with schema validation |
| `GET` | `/parts/template/download` | Authenticated | None | Downloads standard CSV import template |
| `GET` | `/parts/{id}/label.pdf` | Authenticated | None | Generates and downloads 50x30mm thermal label PDF |
| `POST` | `/parts/labels/sheet.pdf`| Authenticated | `{ part_ids: [...] }` | Generates multi-part A4 label sheet PDF |

### 8.3 Scanning & Movement Transactions (`/api/scans`)
| Method | Endpoint | Role Required | Request Body / Parameters | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/scans/lookup` | Authenticated | `{ qr_payload: "..." }` | Validates HMAC signature, checks DB, and returns part data |
| `POST` | `/scans/record` | Operator, Admin| `ScanEventCreate` JSON | Records dispatch, receive, inspect, or scan event (idempotent) |
| `GET` | `/scans` | Admin, Viewer | `?part_id=&action=&location=&skip=&limit=`| Returns immutable scan event audit logs |

### 8.4 Consignments & Challans (`/api/shipments`)
| Method | Endpoint | Role Required | Request Body / Parameters | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/shipments` | Admin, Viewer | `?status=&from_loc=&to_loc=` | Returns all delivery challan consignments |
| `POST` | `/shipments` | Admin | `ShipmentCreate` JSON | Creates consignment, bundles parts, and generates Challan No |
| `GET` | `/shipments/{id}` | Authenticated | None | Retrieves shipment details and real-time reconciliation |
| `GET` | `/shipments/{id}/challan.pdf`| Authenticated | None | Generates and downloads formal Delivery Challan PDF |

### 8.5 Facilities & Users (`/api/locations`, `/api/users`)
| Method | Endpoint | Role Required | Request Body / Parameters | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/locations` | Authenticated | None | Returns list of all active facilities |
| `POST` | `/locations` | Admin | `LocationCreate` JSON | Registers a new facility (plant, warehouse, supplier) |
| `GET` | `/users` | Admin | None | Lists all user accounts and assigned facilities |
| `POST` | `/users` | Admin | `UserCreate` JSON | Creates user account with role and assigned locations |
| `PUT` | `/users/{id}` | Admin | `UserUpdate` JSON | Updates user credentials, role, or facility access |

### 8.6 Analytics, Alerts & System (`/api/reports`, `/api/alerts`, `/api/settings`, `/api/ws`)
| Method | Endpoint | Role Required | Request Body / Parameters | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/reports/dashboard-summary`| Authenticated | None | Computes 6 KPI metrics, movement velocity, and status meters |
| `GET` | `/alerts` | Authenticated | `?severity=&acknowledged=` | Returns security and operational anomaly alerts |
| `POST` | `/alerts/{id}/acknowledge`| Admin | None | Acknowledges an active alert |
| `GET` | `/settings` | Authenticated | None | Retrieves company legal info and crypto status |
| `PUT` | `/settings` | Admin | `SettingsUpdate` JSON | Updates company legal information |
| `WS` | `/ws` | Authenticated | WebSocket Protocol | Real-time bi-directional telemetry broadcast channel |
| `GET` | `/health` (or `/api/health`)| Public | None | System health check reporting DB and storage status |

---

## 9. Security, Immutability & Compliance Controls

The platform is designed to withstand rigorous quality audits and security assessments:

### 1. Cryptographic Zero-Trust QR Verification:
- Payloads are signed with server-side HMAC-SHA256 secrets.
- Any unauthorized modification of the part number, material, lot, serial, or origin on the QR label produces an invalid hash, which the backend rejects with HTTP 400 and immediately flags as a `critical` alert.

### 2. Append-Only Ledger Integrity:
- The `scan_events` and `audit_log` tables represent permanent evidentiary records.
- Database triggers and application ORM constraints strictly prohibit `UPDATE` and `DELETE` operations on historical scans.

### 3. Spatial & Facility Containment:
- Operators assigned to specific facilities (e.g., `PLANT-1`) cannot record transactions for parts located at unassigned facilities (e.g., `WH-CENTRAL`).
- Unauthorized facility access attempts are blocked and logged.

### 4. Idempotent Sync Protection:
- Every movement record carries a client-generated UUIDv4 `client_event_id`.
- If an operator reconnects after an offline period and submits queued scans, duplicate network requests are safely deduplicated at the database boundary via unique constraints.

### 5. Transport & Secret Security:
- Passwords are encrypted using modern `bcrypt` key-derivation functions.
- Stateless authentication uses short-lived JWT tokens signed with `HS256`.
- Production deployments run behind Nginx with enforced TLS/HTTPS.

---

## 10. Installation, Configuration & Execution Guide

### 10.1 Prerequisites
- **Python**: Version 3.10+ (Recommended: Python 3.12)
- **Node.js**: Version 18+ (Recommended: Node.js 22 LTS)
- **Package Managers**: `pip` and `npm`
- **Container Runtime** (Optional): Docker Engine and Docker Compose

---

### 10.2 Option A: Docker Compose Deployment (Production Ready)

The repository includes production Dockerfiles and a `docker-compose.yml` file:

```bash
# 1. Clone the repository and enter the directory
cd Tracker

# 2. Build and launch all services in detached mode
docker compose up -d --build

# 3. View running container logs
docker compose logs -f
```

#### Running Endpoints:
- **Web Application (Admin & Scanner)**: `http://localhost:80` (or `http://localhost`)
- **Backend API & Swagger Documentation**: `http://localhost:8001/docs`

---

### 10.3 Option B: Local Development Setup

#### Backend Setup (FastAPI):
```bash
# 1. Navigate to backend directory
cd backend

# 2. Create and activate a Python virtual environment
python -m venv venv
# Windows:
.\venv\Scripts\activate
# Linux/macOS:
source venv/bin/activate

# 3. Install Python dependencies
pip install -r requirements.txt

# 4. Start the FastAPI ASGI server with auto-reload
python -m uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload
```
*The backend automatically seeds initial locations, users, sample parts, and delivery challans on first startup.*

#### Frontend Setup (React + Vite):
```bash
# 1. Navigate to frontend directory
cd frontend

# 2. Install Node dependencies
npm install

# 3. Start Vite development server
npm run dev -- --host 127.0.0.1 --port 5173
```

#### Access Links:
- **Frontend Development Portal**: `http://127.0.0.1:5173`
- **Backend REST API Documentation**: `http://127.0.0.1:8001/docs`
- **Backend Health Check**: `http://127.0.0.1:8001/api/health`

---

### 10.4 Automated Testing & Verification Commands

#### 1. Backend Pytest Suite:
```bash
cd backend
python -m pytest tests -v
```
*Validates 16 automated tests covering authentication, QR HMAC signature generation/verification, part registration, scan logging, and RBAC rules.*

#### 2. Frontend Vitest Suite:
```bash
cd frontend
npm test
```
*Executes 7 unit tests verifying UI component rendering, button states, and utility functions.*

#### 3. Frontend TypeScript & Production Build Verification:
```bash
cd frontend
npx tsc --noEmit
npm run build
```
*Verifies 0 TypeScript compilation errors and builds an optimized production bundle with PWA service worker generation.*

#### 4. End-to-End (E2E) Selenium Verification Suite:
```bash
python scripts/e2e_full_verification.py
```
*Executes a headless Chrome automation suite walking through 9 complete enterprise lifecycle phases (Admin Login, Part Registration, Inventory Matrix, Scanner Lookup, Outbound Dispatch, Inbound Receipt, Quality Inspection, Viewer Mode, and Shipment Challan Verification).*

---

## 11. Demonstration Credentials & Master Data

The database seeds with ready-to-test enterprise profiles:

| Role | Username | Password / PIN | Assigned Location | Description & Primary Capabilities |
| :--- | :--- | :--- | :--- | :--- |
| **System Administrator** | `admin` | `Admin@123` | *All Facilities* | Unrestricted access across Admin Portal, parts creation, challan issuance, users, and settings. |
| **Compliance Auditor** | `viewer` | `Viewer@123` | `PLANT-1`, `WH-CENTRAL` | Read-only access to Admin Portal with green audit banner; all mutation triggers disabled. |
| **Shop-Floor Operator 1** | `operator1` | `1234` *(PIN)* | `PLANT-1` (Bhosari Plant) | Scanner Portal access; dispatches and inspects precision components originating at Plant 1. |
| **Warehouse Operator 2** | `operator2` | `5678` *(PIN)* | `WH-CENTRAL` (Central Warehouse) | Scanner Portal access; receives inbound consignments and logs condition at Central Warehouse. |

### Pre-Configured Facilities:
- `PLANT-1`: Pune Machining Plant 1 (Bhosari Industrial Estate) — Manufacturing Facility
- `PLANT-2`: Pune Forging & Stamping Plant 2 (Chakan MIDC) — Manufacturing Facility
- `WH-CENTRAL`: Central Distribution Warehouse (Wagholi) — Warehouse
- `WH-REGIONAL`: Gujarat Regional Distribution Hub (Sanand) — Warehouse
- `SUPP-STEEL`: Tata Special Steels Ltd (Jamshedpur) — Raw Material Supplier
- `CUST-AUTO`: Bharat Heavy Motors Ltd (Chennai) — Customer Assembly Facility

---

## 12. Project Directory Structure

```
Tracker/
├── .github/
│   └── workflows/
│       └── ci.yml                   # Automated CI test workflow
├── backend/
│   ├── alembic/                     # Database migration revisions
│   ├── app/
│   │   ├── audit.py                 # System audit logging engine
│   │   ├── config.py                # Environment and secret configuration
│   │   ├── database.py              # SQLAlchemy engine & session factory
│   │   ├── main.py                  # FastAPI application entrypoint & middleware
│   │   ├── models.py                # Database models (Parts, Shipments, Scans, etc.)
│   │   ├── notifier.py              # WebSocket broadcast hub
│   │   ├── pdf_generator.py         # ReportLab Challan and Label PDF generators
│   │   ├── qr_payload.py            # HMAC-SHA256 signature generator & validator
│   │   ├── rbac.py                  # JWT authentication & role-based permissions
│   │   ├── schemas.py               # Pydantic request and response DTO schemas
│   │   ├── seed.py                  # Initial master data seeding
│   │   ├── storage.py               # Document & attachment storage adapter
│   │   └── routers/
│   │       ├── alerts.py            # Security & anomaly alerts router
│   │       ├── auth.py              # Authentication router
│   │       ├── locations.py         # Facilities router
│   │       ├── parts.py             # Master parts & labels router
│   │       ├── reports.py           # Dashboard analytics router
│   │       ├── scans.py             # QR lookup & scan event router
│   │       ├── settings.py          # Company settings router
│   │       ├── shipments.py         # Delivery challan & reconciliation router
│   │       └── users.py             # User administration router
│   ├── tests/                       # Automated pytest test suites
│   ├── Dockerfile                   # Python 3.12-slim production container
│   └── requirements.txt             # Backend dependencies
├── frontend/
│   ├── public/                      # Static assets & PWA manifest
│   ├── src/
│   │   ├── api/
│   │   │   └── client.ts            # Typed HTTP API client
│   │   ├── components/
│   │   │   ├── ui/                  # Reusable component library (Buttons, Cards, Modals)
│   │   │   ├── AdminLayout.tsx      # Enterprise Admin collapsible sidebar shell
│   │   │   ├── ViewerLayout.tsx     # Auditor read-only navigation shell
│   │   │   └── AudioFeedback.tsx    # Audio cues for scan success and failure
│   │   ├── context/
│   │   │   └── AuthContext.tsx      # React authentication & location context
│   │   ├── db/
│   │   │   └── indexedDB.ts         # Dexie.js offline queue database
│   │   ├── pages/
│   │   │   ├── Landing.tsx          # Public industrial landing page
│   │   │   ├── Login.tsx            # Enterprise split-layout login page
│   │   │   ├── admin/
│   │   │   │   ├── Alerts.tsx       # Security anomaly alert manager
│   │   │   │   ├── Dashboard.tsx    # Operations Control Center dashboard
│   │   │   │   ├── Inventory.tsx    # Multi-echelon location matrix
│   │   │   │   ├── LabelGenerator.tsx# Batch label sheet generator
│   │   │   │   ├── Locations.tsx    # Facilities manager
│   │   │   │   ├── PartDetail.tsx   # Deep part dossier & movement chronology
│   │   │   │   ├── Parts.tsx        # Master parts register & import
│   │   │   │   ├── ScanLogs.tsx     # Append-only scan event ledger
│   │   │   │   ├── Settings.tsx     # Company profile & cryptographic health
│   │   │   │   ├── ShipmentDetail.tsx# Delivery challan & reconciliation view
│   │   │   │   ├── Shipments.tsx    # Consignments & challan register
│   │   │   │   └── Users.tsx        # User RBAC administration
│   │   │   └── scan/
│   │   │       ├── ActionDispatch.tsx# Outbound dispatch workflow
│   │   │       ├── ActionInspect.tsx # Quality inspection workflow
│   │   │       ├── ActionReceive.tsx # Inbound receipt workflow
│   │   │       ├── BarcodeScanner.tsx# Camera viewfinder & HID scanner listener
│   │   │       ├── BatchScan.tsx     # High-volume staged batch scanner
│   │   │       ├── MyHistory.tsx     # Operator personal scan history
│   │   │       ├── PartInfoPage.tsx  # 8-section Scanned Part Information Page
│   │   │       └── ScanHome.tsx      # Operator mobile scanner portal home
│   │   ├── types/
│   │   │   └── index.ts             # TypeScript domain interfaces
│   │   ├── App.tsx                  # Application routing & protected routes
│   │   ├── index.css                # Industrial design system & Tailwind layer
│   │   └── main.tsx                 # React DOM mount point
│   ├── Dockerfile                   # Multi-stage Node 22 + Nginx container
│   ├── nginx.conf                   # Production Nginx reverse proxy configuration
│   ├── package.json                 # Frontend dependencies & build scripts
│   └── vite.config.ts               # Vite configuration & proxy rules
├── scripts/
│   ├── backup_db.py                 # Automated database backup utility
│   ├── restore_db.py                # Database restoration utility
│   └── e2e_full_verification.py     # 9-Phase Selenium E2E verification test
├── docker-compose.yml               # Multi-container orchestration specification
├── PROJECT_DOCUMENTATION.md         # Master Technical & Operational Manual
└── README.md                        # Quick start guide
```

---

## 13. Summary & Operational Compliance

The **Mechanical Parts Tracking & Traceability Platform** satisfies all criteria of an enterprise industrial application:
- **Traceability**: Seamless tracking from raw component manufacture to final assembly and delivery.
- **Security**: Cryptographically signed QR identities eliminate counterfeit materials.
- **Reliability**: Append-only ledgers and offline-first PWA architecture ensure uninterrupted shop-floor continuity.
- **Usability**: Enterprise ERP visual standards matching SAP Fiori, Siemens, and Oracle NetSuite provide intuitive operational control for management and shop-floor operators alike.
