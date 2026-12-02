# Enterprise Mechanical Parts Tracking & Traceability Platform
# Comprehensive Frontend Architecture, Functions & Operational Reference Manual

---

## 1. Executive Summary & System Overview

The **Mechanical Parts Tracking & Traceability Platform** is a full-stack, enterprise-grade industrial ERP and shop-floor execution system. It is engineered specifically for manufacturing plants, aerospace/defense suppliers, industrial warehouses, and quality testing facilities where component-level accountability is legally and operationally mandated.

### 1.1 Core Industrial Philosophy

$$\text{One Physical Unit} \iff \text{One Cryptographic Digital Identity} \iff \text{One Append-Only Chronological Ledger}$$

Unlike standard warehouse or inventory software that manages parts as aggregate fungible counters (e.g., `500 screws in bin B-4`), this platform treats every serialized mechanical part as an indivisible digital entity identified by:
1. **Permanent Serialized UID**: A structured format (`PRT-YYYY-NNNNNN`), permanently assigned upon inward receiving and retained throughout its lifespan, including across multiple return and re-work cycles.
2. **Cryptographic Tamper-Proof 2D QR Code**: Encoded with an HMAC-SHA256 signature calculated from the part's immutable specifications (`PRT|<uid>|<rev>|<lot>|<serial>|<mfg_date>|<sig>`).
3. **Database-Enforced Immutability**: All stock transitions (Inward, Outward, Transfer, Return, Scrap, Adjustment) are written to an append-only ledger (`stock_movements`) protected by native PostgreSQL triggers that reject all `UPDATE` and `DELETE` queries.
4. **Zero-Dummy-Data Compliance**: The platform connects to a normalized PostgreSQL instance configured via environment variables (`backend/.env`).

---

## 2. Technical Stack & Component Specifications

| Architecture Layer | Technology | Version | Purpose & Description |
| :--- | :--- | :--- | :--- |
| **Frontend Framework** | React | 18.3.1 | Single Page Application (SPA) architecture with strict component modularity |
| **Language & Typings** | TypeScript | 5.5.3 | End-to-end strict static typing, interfaces, and DTO contracts |
| **Build & Dev Tooling** | Vite | 6.0.1 | Lightning-fast HMR dev server and optimized Rollup production bundler |
| **Styling Framework** | Tailwind CSS | 3.4.16 | Industrial design system tokens, responsive utilities, enterprise typography |
| **Component Icons** | Lucide React | 0.468.0 | Cohesive industrial engineering and logistics iconography |
| **Charting & Telemetry** | Recharts | 2.15.0 | SVG-based responsive analytics (dispatch velocity, stock distribution, health) |
| **Client Offline DB** | Dexie.js | 4.0.11 | IndexedDB client database for offline shop-floor scan queueing and auto-sync |
| **Optical Scanning Engine**| html5-qrcode | 2.3.8 | Low-latency camera viewfinder supporting QR, DataMatrix, Code 128, Code 39 |
| **Backend Framework** | FastAPI | 0.111.0 | Asynchronous Python ASGI web framework with Pydantic request validation |
| **Database Engine** | PostgreSQL (Supabase) | 16.0 | Normalized 13-table relational schema with trigger-enforced append-only audit |
| **PDF Engine** | ReportLab | 4.2.0 | Automated dynamic Delivery Challan and 50x30mm thermal label generator |

---

## 3. Design System & Visual Hierarchy

The user interface follows an **Industrial Enterprise Design Language** inspired by modern manufacturing ERPs (Siemens Industrial Systems, SAP Fiori, and NetSuite), optimized for high contrast, rapid touch interaction, and legible readouts on shop-floor tablets and mobile devices.

```
                      ENTERPRISE VISUAL HIERARCHY
┌────────────────────────────────────────────────────────────────────────┐
│ DEEP NAVY / SLATE-950 BACKGROUND (#020617 / #0f172a)                   │
│ ┌────────────────────────────────────────────────────────────────────┐ │
│ │ INDUSTRIAL BLUE PRIMARY ACCENTS (#2563eb / #3b82f6)                │ │
│ │ - Active Navigation Tabs, Action Buttons, Selection Rings          │ │
│ └────────────────────────────────────────────────────────────────────┘ │
│ ┌────────────────────────────────────────────────────────────────────┐ │
│ │ CLEAN SURFACE CARDS & DRAWERS (#1e293b / #334155 / border-slate-800│ │
│ │ - Elevated Panels, Data Tables, High-Contrast Forms                │ │
│ └────────────────────────────────────────────────────────────────────┘ │
│ ┌────────────────────────────────────────────────────────────────────┐ │
│ │ STATUS PILL BADGES                                                 │ │
│ │ [OK / Passed]: #10b981 (Emerald)   [Pending / Warning]: #f59e0b    │ │
│ │ [Damaged / Discrepancy]: #ef4444   [In Transit]: #3b82f6           │ │
│ └────────────────────────────────────────────────────────────────────┘ │
└────────────────────────────────────────────────────────────────────────┘
```

### 3.1 Color Palette Tokens
- **Background Deep Navy**: `bg-slate-950` (`#020617`) and `bg-slate-900` (`#0f172a`) — Reduces eye strain under warehouse fluorescent lighting and saves battery on mobile OLED displays.
- **Surface Panels**: `bg-slate-900/90`, `bg-slate-800/80` with `border-slate-800` — High visual separation with subtle rounded corners (`rounded-xl` to `rounded-2xl`).
- **Primary Industrial Blue**: `bg-blue-600` (`#2563eb`), hover `bg-blue-500` (`#3b82f6`), glow `shadow-blue-600/30` — Designates actionable workflows (Inward Receive, Outward Allocate, Search, Submit).
- **Status Indicators**:
  - `OK` / `Passed` / `In Stock`: Green (`bg-emerald-950 text-emerald-400 border-emerald-800`)
  - `Allocated` / `Dispatched`: Blue (`bg-blue-950 text-blue-400 border-blue-800`)
  - `Damaged` / `Rejected` / `Short`: Red (`bg-rose-950 text-rose-400 border-rose-800`)
  - `Pending` / `Under Inspection`: Amber (`bg-amber-950 text-amber-400 border-amber-800`)

### 3.2 Reusable UI Component Library (`frontend/src/components/ui/index.tsx`)
1. **`Button`**: Supports variants (`primary`, `secondary`, `danger`, `ghost`, `outline`), sizes (`sm`, `md`, `lg`), disabled state with visual opacity dimming, and integrated loading spinner.
2. **`Badge`**: Status badge with subtle border, color-matched dot indicator, and formatted uppercase label.
3. **`Card` / `CardHeader` / `CardContent`**: Clean container surface with slate border and subtle drop shadow.
4. **`Input` & `Select`**: Styled form controls with focus rings (`focus:ring-2 focus:ring-blue-500 focus:border-transparent`), placeholder styling, and error message typography.
5. **`Modal`**: Accessible popover dialog with dark backdrop blur (`backdrop-blur-sm bg-black/60`), header title, close button, and scrollable body.
6. **`KpiCard`**: Executive metric card displaying metric label, value, trend percentage, and contextual icon.

---

## 4. Route Architecture & Role-Based Access Control (RBAC)

The application utilizes `react-router-dom` v6 with strict route gating via [`ProtectedRoute.tsx`](file:///e:/Tracker/frontend/src/components/ProtectedRoute.tsx).

```mermaid
graph TD
    User([User Request]) --> Router[React Router v6]
    Router --> Public{Public Route?}
    Public -->|Yes| Landing[/Landing Page '/']
    Public -->|Yes| Login[/Login Page '/login']
    Public -->|No| Protected{Has Valid JWT?}
    Protected -->|No| RedirectLogin[Redirect to /login]
    Protected -->|Yes| RoleCheck{Role Allowed?}
    RoleCheck -->|Staff / Operator| OpsPortal[Operational Staff Hub '/operations/*']
    RoleCheck -->|Staff / Operator| ScannerPortal[Shop-Floor Scanner '/scan/*']
    RoleCheck -->|Admin| AdminPortal[Admin Console '/admin/*']
    RoleCheck -->|Viewer / Auditor| ViewerPortal[Auditor Portal '/viewer/*']
    RoleCheck -->|Unauthorized| RedirectDenied[Redirect to Root]
```

### 4.1 Complete Route Hierarchy & Permission Table

| Route Path | Associated Component | Permitted Roles | Description & Key Workflows |
| :--- | :--- | :--- | :--- |
| `/` | [`Landing.tsx`](file:///e:/Tracker/frontend/src/pages/Landing.tsx) | *Public* | Enterprise product landing page with live feature showcase and direct login CTAs |
| `/login` | [`Login.tsx`](file:///e:/Tracker/frontend/src/pages/Login.tsx) | *Public* | Dual-mode login (Standard Password + 4-Digit Shop-Floor PIN) with quick-demo buttons |
| `/scan/login` | [`Login.tsx`](file:///e:/Tracker/frontend/src/pages/Login.tsx) | *Public* | Direct shortcut to shop-floor scanner authentication |
| `/operations` | [`StaffDashboard.tsx`](file:///e:/Tracker/frontend/src/pages/operations/StaffDashboard.tsx) | `staff`, `operator`, `admin` | **Dual Inward/Outward Gateway**: active plant picker, real-time KPI tiles, quick UID lookup |
| `/operations/inward` | [`InwardOperations.tsx`](file:///e:/Tracker/frontend/src/pages/operations/InwardOperations.tsx) | `staff`, `operator`, `admin` | Inbound DC management, line items, physical unit receipt with condition inspection |
| `/operations/outward` | [`OutwardOperations.tsx`](file:///e:/Tracker/frontend/src/pages/operations/OutwardOperations.tsx) | `staff`, `operator`, `admin` | Outbound DC creation, eligible unit selector, dispatch allocation, PDF Challan print |
| `/operations/labels` | [`LabelGenerator.tsx`](file:///e:/Tracker/frontend/src/pages/admin/LabelGenerator.tsx) | `staff`, `operator`, `admin` | **Operator Thermal Label Generator**: 50×30mm thermal stickers & A4 sheets for serialized parts |
| `/scan` | [`ScanHome.tsx`](file:///e:/Tracker/frontend/src/pages/scan/ScanHome.tsx) | `staff`, `operator`, `admin` | Mobile scanner HUD with optical viewfinder, wedge detector, and offline queue status |
| `/scan/labels` | [`LabelGenerator.tsx`](file:///e:/Tracker/frontend/src/pages/admin/LabelGenerator.tsx) | `staff`, `operator`, `admin` | Direct shortcut to Thermal Label Generator from the mobile shop-floor scanner HUD |
| `/scan/part/:partId` | [`PartInfoPage.tsx`](file:///e:/Tracker/frontend/src/pages/scan/PartInfoPage.tsx) | `staff`, `operator`, `admin` | **Read-Only Part Dossier**: HMAC validation badge, specs, inward receipt, outward DC, movements |
| `/scan/item` | [`ItemDetail.tsx`](file:///e:/Tracker/frontend/src/pages/scan/ItemDetail.tsx) | `staff`, `operator`, `admin` | Mobile scanned item action panel |
| `/scan/receive` | [`ActionReceive.tsx`](file:///e:/Tracker/frontend/src/pages/scan/ActionReceive.tsx) | `staff`, `operator`, `admin` | Mobile quick receive wizard for inward consignments |
| `/scan/dispatch` | [`ActionDispatch.tsx`](file:///e:/Tracker/frontend/src/pages/scan/ActionDispatch.tsx) | `staff`, `operator`, `admin` | Mobile quick dispatch wizard for outbound vehicles |
| `/scan/inspect` | [`ActionInspect.tsx`](file:///e:/Tracker/frontend/src/pages/scan/ActionInspect.tsx) | `staff`, `operator`, `admin` | Mobile quality inspection logging (Passed, Rejected, Short, Damaged) |
| `/scan/batch` | [`BatchScan.tsx`](file:///e:/Tracker/frontend/src/pages/scan/BatchScan.tsx) | `staff`, `operator`, `admin` | Rapid continuous multi-part scanning with audio feedback |
| `/scan/my-history` | [`MyHistory.tsx`](file:///e:/Tracker/frontend/src/pages/scan/MyHistory.tsx) | `staff`, `operator`, `admin` | Session scan activity history for active logged-in operator |
| `/admin` | Redirects to `/admin/dashboard` | `admin` | Admin portal base path |
| `/admin/dashboard` | [`Dashboard.tsx`](file:///e:/Tracker/frontend/src/pages/admin/Dashboard.tsx) | `admin` | Executive telemetry: live KPIs, scan feeds, Recharts stock charts, alert drawer |
| `/admin/parties` | [`BusinessParties.tsx`](file:///e:/Tracker/frontend/src/pages/admin/BusinessParties.tsx) | `admin` | Clients and Vendors directory with GSTIN, contact details, and type filtering |
| `/admin/catalogue` | [`PartCatalogue.tsx`](file:///e:/Tracker/frontend/src/pages/admin/PartCatalogue.tsx) | `admin` | Master engineering part types, revisions, materials, drawing URLs, stock levels |
| `/admin/stock-movements` | [`StockMovementsPage.tsx`](file:///e:/Tracker/frontend/src/pages/admin/StockMovementsPage.tsx) | `admin` | Append-only movement audit ledger showing tamper-free chronological history |
| `/admin/inward-dcs` | [`InwardOperations.tsx`](file:///e:/Tracker/frontend/src/pages/operations/InwardOperations.tsx) | `admin` | Full inward Delivery Challan and receipt management |
| `/admin/outward-dcs` | [`OutwardOperations.tsx`](file:///e:/Tracker/frontend/src/pages/operations/OutwardOperations.tsx) | `admin` | Full outward Delivery Challan and unit allocation management |
| `/admin/parts` | [`Parts.tsx`](file:///e:/Tracker/frontend/src/pages/admin/Parts.tsx) | `admin` | Component inventory catalog and registration |
| `/admin/parts/:id` | [`PartDetail.tsx`](file:///e:/Tracker/frontend/src/pages/admin/PartDetail.tsx) | `admin` | Comprehensive component identity and movement history |
| `/admin/part-units/:partId`| [`PartInfoPage.tsx`](file:///e:/Tracker/frontend/src/pages/scan/PartInfoPage.tsx) | `admin` | Direct link to read-only serialized part unit dossier |
| `/admin/inventory` | [`Inventory.tsx`](file:///e:/Tracker/frontend/src/pages/admin/Inventory.tsx) | `admin` | Multi-facility inventory matrix (Plant-1, Warehouse, Central Store) |
| `/admin/labels` | [`LabelGenerator.tsx`](file:///e:/Tracker/frontend/src/pages/admin/LabelGenerator.tsx) | `admin` | 50x30mm thermal label generator with live QR preview and PDF batch export |
| `/admin/shipments` | [`Shipments.tsx`](file:///e:/Tracker/frontend/src/pages/admin/Shipments.tsx) | `admin` | Consignment register and dispatch tracker |
| `/admin/shipments/:id` | [`ShipmentDetail.tsx`](file:///e:/Tracker/frontend/src/pages/admin/ShipmentDetail.tsx) | `admin` | Consignment manifest, vehicle tracking, line items, and delivery status |
| `/admin/scan-logs` | [`ScanLogs.tsx`](file:///e:/Tracker/frontend/src/pages/admin/ScanLogs.tsx) | `admin` | Immutable optical scan log records with GPS tags and crypto verification |
| `/admin/locations` | [`Locations.tsx`](file:///e:/Tracker/frontend/src/pages/admin/Locations.tsx) | `admin` | Facilities directory (Plants, Warehouses, Suppliers, Customer drop-points) |
| `/admin/users` | [`Users.tsx`](file:///e:/Tracker/frontend/src/pages/admin/Users.tsx) | `admin` | User management, RBAC role assignment, and facility assignment |
| `/admin/alerts` | [`Alerts.tsx`](file:///e:/Tracker/frontend/src/pages/admin/Alerts.tsx) | `admin` | High-priority discrepancy, tamper, and delay alert management |
| `/admin/reports` | [`Reports.tsx`](file:///e:/Tracker/frontend/src/pages/admin/Reports.tsx) | `admin` | Analytical report generator (traceability logs, inventory balance, discrepancies) |
| `/admin/settings` | [`Settings.tsx`](file:///e:/Tracker/frontend/src/pages/admin/Settings.tsx) | `admin` | System configuration, HMAC key status, camera preferences, and API telemetry |
| `/viewer/*` | [`ViewerLayout.tsx`](file:///e:/Tracker/frontend/src/components/ViewerLayout.tsx) | `viewer`, `admin` | Restricted read-only portal for external compliance auditors and customers |

---

## 5. State Management & Offline Queue Architecture

The frontend uses React Context for session and real-time state, combined with Dexie.js for offline persistence.

### 5.1 Authentication Context ([`AuthContext.tsx`](file:///e:/Tracker/frontend/src/context/AuthContext.tsx))
- **`user`**: Holds the authenticated `User` object (ID, username, role, assigned facilities).
- **`token`**: JWT bearer string retrieved from and synced to `localStorage`.
- **`selectedLocation`**: Active facility filter. For field operators assigned to multiple facilities (`assigned_locations: ['PLANT-1', 'WH-CENTRAL']`), this dictates which inward/outward records and eligible units are displayed.
- **Session Lifecycle**: On boot, if a token exists in `localStorage`, it invokes `apiRequest<User>('/auth/me')`. If expired or invalid (HTTP 401), the token is wiped and the user is redirected to `/login`.

### 5.2 Real-time Telemetry Context ([`RealtimeContext.tsx`](file:///e:/Tracker/frontend/src/context/RealtimeContext.tsx))
- Establishes a persistent bi-directional WebSocket connection to `/api/ws` (using `wss://` on HTTPS and `ws://` on HTTP).
- Automatically listens for server-broadcast events:
  - `scan_event`: Dispatched whenever any operator logs a physical scan on the shop floor.
  - `alert`: Dispatched when cryptographic tampering or shipment discrepancies are detected.
- Includes automatic reconnection logic: if the socket drops, it attempts reconnection every 3 seconds.

### 5.3 Offline Client Database ([`indexedDB.ts`](file:///e:/Tracker/frontend/src/db/indexedDB.ts))
Built with **Dexie.js** to guarantee zero data loss in industrial cellular/Wi-Fi dead zones.

```typescript
export interface OfflineScanRecord {
  id?: number;
  client_event_id: string; // UUID v4 for idempotent backend deduplication
  qr_payload?: string;
  part_id?: string;
  action: string;
  location: string;
  device: string;
  destination?: string;
  vehicle_number?: string;
  driver_name?: string;
  driver_phone?: string;
  quantity?: number;
  condition?: string;
  inspection_result?: string;
  notes?: string;
  timestamp: string;
  synced: boolean;
}
```
- **Sync Mechanism**: [`ScanHome.tsx`](file:///e:/Tracker/frontend/src/pages/scan/ScanHome.tsx) tracks `navigator.onLine`. When connectivity is restored, it iterates through all records where `synced == false` and posts them to `/api/scan/batch`. The backend processes each event idempotently using `client_event_id`.

### 5.4 Audio & Haptic Feedback ([`AudioFeedback.ts`](file:///e:/Tracker/frontend/src/components/AudioFeedback.ts))
Provides immediate sensory confirmation in noisy shop-floor environments without requiring external MP3 assets:
- **`playSuccessSound()`**: Synthesizes a dual-frequency upward sine chime (880 Hz $\rightarrow$ 1760 Hz) over 150ms using the Web Audio API and triggers a 100ms haptic vibration (`navigator.vibrate([100])`).
- **`playErrorSound()`**: Synthesizes a low-frequency descending sawtooth buzz (220 Hz $\rightarrow$ 160 Hz) over 350ms and triggers a double error vibration (`navigator.vibrate([200, 100, 200])`).

---

## 6. API Client Layer Reference ([`client.ts`](file:///e:/Tracker/frontend/src/api/client.ts))

The API client abstracts HTTP communication with the backend.

### 6.1 Core Request Wrapper (`apiRequest`)
```typescript
export async function apiRequest<T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T>
```
1. Automatically retrieves JWT token from `localStorage` and injects `Authorization: Bearer <token>`.
2. Sets `Content-Type: application/json`.
3. Handles HTTP 401 Unauthorized by clearing local tokens and redirecting to `/login`.
4. Extracts detailed backend error messages (`err.detail` or `err.message`) for user-facing toasts.

### 6.2 Complete `trackerApi` Method Reference

```typescript
export const trackerApi = {
  // ── BUSINESS PARTIES (Clients & Vendors) ──
  getBusinessParties: (params?: { party_type?: string; search?: string }) =>
    // GET /api/business-parties?party_type=vendor&search=...
    // Returns: BusinessParty[]
  
  createBusinessParty: (data: Partial<BusinessParty>) =>
    // POST /api/business-parties
    // Body: { code, name, type, contact_person, email, phone, address, gst_number }
    // Returns: BusinessParty

  // ── PART CATALOG (Master Part Types) ──
  getPartCatalog: (params?: { search?: string }) =>
    // GET /api/part-catalog?search=...
    // Returns: PartCatalog[] (with live counters: total_units, in_stock_units)

  createPartCatalog: (data: Partial<PartCatalog>) =>
    // POST /api/part-catalog
    // Body: { part_number, name, revision, material, description, uom, min_stock_level, drawing_url }
    // Returns: PartCatalog

  // ── PART UNITS (Serialized Physical Components) ──
  getPartUnits: (params?: { catalog_id?: string; location_id?: string; status?: string; search?: string }) =>
    // GET /api/part-units?...
    // Returns: PartUnit[]

  getPartUnitDossier: (uid: string) =>
    // GET /api/part-units/:uid
    // Returns complete 8-section dossier: { uid, catalog, current_status, inward_receipts, outward_allocations, stock_movements }

  // ── INWARD DELIVERY CHALLANS (Inbound Goods Receipts) ──
  getInwardDCs: (params?: { status?: string; vendor_id?: string; location_id?: string; search?: string }) =>
    // GET /api/inward-dcs?...
    // Returns: InwardDC[] (with discrepancy metrics: total_expected, total_received, discrepancy)

  getInwardDC: (id: string) =>
    // GET /api/inward-dcs/:id
    // Returns: InwardDC with line items and unit receipts

  createInwardDC: (data: any) =>
    // POST /api/inward-dcs
    // Body: { dc_number, vendor_id, receiving_location_id, purpose, vehicle_number, driver_name, items: [{ catalog_id, expected_quantity, item_purpose }] }
    // Returns: InwardDC

  recordInwardReceipt: (dcId: string, data: any) =>
    // POST /api/inward-dcs/:dcId/receipts
    // Body: { inward_dc_item_id, is_return, existing_uid, serial_number, lot_number, condition, inspection_status, inspection_notes }
    // Enforces: generates PRT-YYYY-NNNNNN (or retains existing_uid), writes append-only INWARD/RETURN movement, updates DC balance
    // Returns: InwardUnitReceipt

  // ── OUTWARD DELIVERY CHALLANS (Outbound Dispatches) ──
  getOutwardDCs: (params?: { status?: string; vendor_id?: string; from_location_id?: string; search?: string }) =>
    // GET /api/outward-dcs?...
    // Returns: OutwardDC[]

  getOutwardDC: (id: string) =>
    // GET /api/outward-dcs/:id
    // Returns: OutwardDC with line items and allocated units

  createOutwardDC: (data: any) =>
    // POST /api/outward-dcs
    // Body: { dc_number, vendor_id, client_id, from_location_id, purpose, transporter, vehicle_number, driver_name, driver_phone, items: [...] }
    // Returns: OutwardDC

  getEligibleUnits: (catalogId: string, fromLocationId: string) =>
    // GET /api/outward-dcs/eligible-units/:catalogId?from_location_id=...
    // Enforces: unit must be physically at facility AND have an inward receipt where is_dispatched == false
    // Returns: Array<{ id, uid, serial_number, lot_number, inward_receipt_id, condition, received_date }>

  allocateOutwardUnit: (dcId: string, data: any) =>
    // POST /api/outward-dcs/:dcId/allocations
    // Body: { outward_dc_item_id, part_unit_id, inward_unit_receipt_id }
    // Enforces: flags inward receipt is_dispatched = true, updates unit to 'Allocated', writes OUTWARD stock movement
    // Returns: OutwardUnitAllocation

  // ── STOCK MOVEMENTS (Append-Only Audit Ledger) ──
  getStockMovements: (params?: { movement_type?: string; part_unit_id?: string; location_id?: string }) =>
    // GET /api/stock-movements?...
    // Returns: StockMovement[]

  getStockSummary: () =>
    // GET /api/stock-movements/summary
    // Returns: { total_inward, total_outward, total_transfers, total_returns, active_units }
};
```

---

## 7. Deep-Dive: UI Pages, Workflows & Operational Modals

### 7.1 Operational Staff Hub ([`StaffDashboard.tsx`](file:///e:/Tracker/frontend/src/pages/operations/StaffDashboard.tsx))
- **URL**: `/operations`
- **Access**: Staff, Operator, Admin
- **Purpose**: Serves as the high-efficiency launchpad for shop-floor personnel.
- **Key Features**:
  1. **Active Facility Selector**: Dropdown in the header allowing multi-facility operators to switch active plant context (e.g. `PLANT-1` vs. `WH-CENTRAL`).
  2. **Dual Gateway Cards**:
     - **Inward Receiving Portal**: Displays count of pending inward consignments; links directly to `/operations/inward`.
     - **Outward Dispatch Portal**: Displays count of active dispatches; links directly to `/operations/outward`.
  3. **Direct Part UID Lookup**: High-visibility search bar allowing instant jump to `/scan/part/:uid`.
  4. **Live Operational Metrics**: Real-time summary tiles showing Total Inward, Dispatched, Returns Processed, and Active Stock.
  5. **Recent Facility Ledger**: Mini append-only timeline showing the last 6 stock movements at the current facility with actor name and timestamps.

---

### 7.2 Inward Operations Portal ([`InwardOperations.tsx`](file:///e:/Tracker/frontend/src/pages/operations/InwardOperations.tsx))
- **URL**: `/operations/inward` and `/admin/inward-dcs`
- **Access**: Staff, Operator, Admin
- **Purpose**: End-to-end management of incoming Delivery Challans, physical component unboxing, condition inspection, and individual unit UID generation.
- **Workflows & Sub-components**:
  1. **DC Register Table**:
     - Shows DC Number, Vendor Name, Receiving Facility, Date, Status (`Draft`, `Partial`, `Completed`), and Discrepancy metric.
     - Search bar and status filter dropdown.
  2. **Create Inbound DC Modal**:
     - *Header Inputs*: Inward DC Number, Vendor Selector (auto-populated from `business_parties`), Purpose (e.g., Raw Material, Heat-Treated Batch), Vehicle Number, Driver Name, Transporter, E-Way Bill Number, Remarks.
     - *Dynamic Line Items Form*: Ability to add multiple items, selecting Part Catalog type, Expected Quantity, and Purpose.
     - Submitting creates the `inward_dcs` header and `inward_dc_items` rows in Supabase.
  3. **DC Detail Inspection Drawer**:
     - Slides out when clicking any DC row.
     - Displays supplier metadata, transport info, and receiving facility.
     - Line items table shows `Expected Quantity`, `Received Quantity`, and `Outstanding Balance`.
     - Discrepancy calculation: $\text{Discrepancy} = \text{Expected} - \text{Received}$. Shows green badge when $0$, amber when received $<$ expected.
  4. **Physical Unit Receipt Modal**:
     - Triggered by clicking **"Receive Physical Units"** on any line item.
     - **Mode 1: Fresh Receiving**: Generates a new cryptographic UID (`PRT-YYYY-NNNNNN`), prompts for Physical Serial Number, Lot Number, Condition (`OK`, `Damaged`, `Short`, `Rework`), Inspection Status (`Passed`, `Pending`, `Rejected`), and Quality Inspector Notes.
     - **Mode 2: Return Unit Receiving**: Toggled via "Is this a return of an existing unit?". Preserves the existing permanent UID, updates status to `Returned`, links receipt to the new DC, and logs an immutable `RETURN` movement.
     - Upon submission:
       - Inserts record into `inward_unit_receipts`.
       - Updates line item `received_quantity`.
       - Automatically transitions DC status from `Draft` $\rightarrow$ `Partial` $\rightarrow$ `Completed` when all line items are fulfilled.

---

### 7.3 Outward Operations Portal ([`OutwardOperations.tsx`](file:///e:/Tracker/frontend/src/pages/operations/OutwardOperations.tsx))
- **URL**: `/operations/outward` and `/admin/outward-dcs`
- **Access**: Staff, Operator, Admin
- **Purpose**: Creates outbound delivery consignments, enforces strict physical unit availability, prevents double-dispatching, and generates official PDF Delivery Challans.
- **Workflows & Sub-components**:
  1. **Outward DC Register**:
     - Displays DC Number, Client/Vendor recipient, Dispatch Date, Vehicle Number, Status (`Draft`, `Allocated`, `Dispatched`, `Delivered`), and line item count.
  2. **Create Outward DC Modal**:
     - *Form Inputs*: DC Number, Recipient Party (Clients & Vendors), Dispatch Facility, Purpose (Subcontract Machining, Customer Delivery, Inter-Plant Transfer), Transporter Name, Vehicle Reg Number, Driver Name, Driver Phone, E-Way Bill Number.
     - *Line Items*: Part Catalog selector, Requested Quantity, Item Purpose.
  3. **DC Detail & Allocation Drawer**:
     - Shows manifest details, vehicle information, and line items.
     - Direct button: **"Download PDF Challan"** (invokes `/api/outward-dcs/:id/pdf` to generate an enterprise Delivery Challan formatted with sender/receiver GSTINs, line item tables, and QR verification stamp).
  4. **Eligible Units Allocation Modal**:
     - Triggered by clicking **"Allocate Physical Units"** on an outward line item.
     - Automatically invokes `/api/outward-dcs/eligible-units/:catalogId?from_location_id=:facility`.
     - **Strict Verification Rules**:
       - Unit must be present at the dispatching facility.
       - Unit must have a valid `inward_unit_receipts` record where `is_dispatched == false`.
     - Displays table of verified units: UID, Serial Number, Lot Number, Source Inward Receipt ID, and Receipt Date.
     - Clicking **"Allocate"** links the unit to the outward DC item, sets `is_dispatched = true` on the source inward receipt, marks the unit as `Allocated`, and writes an immutable `OUTWARD` entry to the stock movements ledger.

---

### 7.4 Read-Only Scanned Part Dossier ([`PartInfoPage.tsx`](file:///e:/Tracker/frontend/src/pages/scan/PartInfoPage.tsx))
- **URL**: `/scan/part/:partId` and `/admin/part-units/:partId`
- **Access**: Staff, Operator, Admin
- **Purpose**: Instantaneous 8-section read-only technical dossier displayed when a part's QR code or barcode is scanned anywhere in the facility.
- **Section Breakdown**:
  1. **Cryptographic Verification Badge**:
     - Evaluates the HMAC-SHA256 signature payload. Displays **"HMAC-SHA256 Cryptographically Verified"** with green shield icon or high-severity red tamper alert if signature mismatch occurs.
  2. **Component Header & Live Status**:
     - Serialized UID (`PRT-YYYY-NNNNNN`), Part Name, Engineering Part Number, Revision, and Current Status Badge (`In Stock`, `Allocated`, `In Transit`, `Delivered`, `Returned`, `Damaged`).
  3. **Engineering & Physical Specifications**:
     - Material Grade (e.g. `Aluminium 6061-T6`, `SS 316L`), Lot Number, Serial Number, UOM, and one-click link to view engineering CAD drawings.
  4. **Current Custody & Facility**:
     - Facility Name, Facility Type (Plant, Warehouse, Department), Custodian / Received By, and Facility Address.
  5. **Source Inward Receipt Record**:
     - Delivery Challan Number, Vendor Name, Inward Date, Physical Condition (`OK`, `Damaged`), Inspection Status (`Passed`), and Inspector Remarks.
  6. **Outward Dispatch & Consignment Record**:
     - Active Outward DC Number, Destination Party, Transporter, Vehicle Number, Driver Details, and Dispatch Date (if currently dispatched or allocated).
  7. **Immutable Chronological Movement Ledger**:
     - Complete timeline of every touchpoint in the component's life, rendered in chronological order with movement type badges (`INWARD`, `TRANSFER`, `OUTWARD`, `RETURN`), origin $\rightarrow$ destination, timestamp, and operator username.
  8. **Action Launcher**:
     - Privileged quick-action triggers to initiate transfer or inspection directly from the dossier.

---

### 7.5 Shop-Floor Optical Scanner Portal ([`ScanHome.tsx`](file:///e:/Tracker/frontend/src/pages/scan/ScanHome.tsx))
- **URL**: `/scan`
- **Access**: Staff, Operator, Admin
- **Purpose**: Mobile-optimized viewfinder for rugged Android/iOS tablets, smartphones, and Honeywell/Zebra mobile computers.
- **Features**:
  1. **Optical Viewfinder (`BarcodeScanner.tsx`)**:
     - Powered by `html5-qrcode`.
     - Supports real-time detection of QR Codes, Data Matrix, Code 128, and Code 39.
     - Controls for flashlight/torch toggle and front/rear camera switching.
  2. **Hardware Keyboard-Wedge Scanner Interceptor**:
     - Intercepts keystrokes from USB and Bluetooth barcode scanners without requiring on-screen keyboard focus.
     - Distinguishes hardware scanners from human typing via high-speed keystroke timing heuristic (<30ms between characters).
  3. **Sound & Vibration Feedback**: Instant chime on scan via `AudioFeedback.ts`.
  4. **Offline Queue Sync Indicator**: Shows live count of pending offline records stored in Dexie.js with manual **"Sync Now"** trigger.

---

### 7.6 Enterprise Admin Console Pages

#### 1. Executive Dashboard ([`Dashboard.tsx`](file:///e:/Tracker/frontend/src/pages/admin/Dashboard.tsx))
- **KPI Metrics**: Total Registered Parts, Dispatched Consignments, Verified Scans Today, Active Discrepancy Alerts.
- **Live Scan Telemetry Feed**: Real-time websocket feed showing incoming scans across all facilities with instant sound toggle.
- **Analytical Charts**:
  - *Dispatch Velocity Chart* (Recharts BarChart): 7-day movement trend.
  - *Inventory Distribution Pie* (Recharts PieChart): Breakdown by facility.
- **Active Alerts Drawer**: Direct dismissal and acknowledgment of discrepancy and tamper alerts.

#### 2. Business Parties Master ([`BusinessParties.tsx`](file:///e:/Tracker/frontend/src/pages/admin/BusinessParties.tsx))
- Master directory of all industrial partners.
- Filter by Type: `Client`, `Vendor`, or `Both`.
- Search by Company Name, Code, or GSTIN.
- **Add Business Party Modal**: Form validating Company Code, Legal Name, Entity Type, GSTIN Number, Email, Phone, and Plant Address.

#### 3. Part Catalogue Master ([`PartCatalogue.tsx`](file:///e:/Tracker/frontend/src/pages/admin/PartCatalogue.tsx))
- Engineering part definitions master.
- Displays Part Number, Revision, Material Grade, Description, Min Stock Level, and live calculated counters: `Total Units Serialized` and `In-Stock Units`.
- **Register Part Type Modal**: Allows engineering teams to define new part types with CAD drawing URLs and threshold stock alarms.

#### 4. Append-Only Stock Movements Ledger ([`StockMovementsPage.tsx`](file:///e:/Tracker/frontend/src/pages/admin/StockMovementsPage.tsx))
- Direct view of the immutable `stock_movements` table.
- Filter by Movement Type (`INWARD`, `OUTWARD`, `TRANSFER`, `RETURN`, `SCRAP`, `ADJUSTMENT`) or search by Part UID.
- Displays Timestamp, Unit UID, Part Number, Movement Type, Origin Facility, Destination Facility, Performed By, and Reference Document (DC ID).
- Database triggers guarantee that records here can never be altered or deleted.

#### 5. Label Generator & Thermal Printing ([`LabelGenerator.tsx`](file:///e:/Tracker/frontend/src/pages/admin/LabelGenerator.tsx))
- Generates industrial 50x30mm thermal sticker labels for Zebra and TSC barcode printers.
- Encodes the tamper-proof HMAC-SHA256 signed QR code alongside high-contrast human-readable text (UID, Part No, Rev, Lot, Serial).
- Single-part print and batch printing modes with browser print-dialog integration.

#### 6. Locations & Facilities Management ([`Locations.tsx`](file:///e:/Tracker/frontend/src/pages/admin/Locations.tsx))
- Manages plants, warehouses, supplier hubs, and customer drop points.
- Configures address, facility contact, and operational status.

#### 7. User & RBAC Management ([`Users.tsx`](file:///e:/Tracker/frontend/src/pages/admin/Users.tsx))
- Administrator user directory.
- Assign roles: `admin`, `staff`, `operator`, `viewer`.
- Assign facility permissions: controls which locations appear in the operator's facility selector.

#### 8. Audit & Scan Logs ([`ScanLogs.tsx`](file:///e:/Tracker/frontend/src/pages/admin/ScanLogs.tsx))
- Forensic scan event log capturing every physical scan: Part ID, Operator, Facility, Action (Receive, Dispatch, Inspect), Device Model, IP, GPS latitude/longitude, and cryptographic signature check result.

---

## 8. Optical Scanning & Hardware Wedge Architecture

### 8.1 Viewfinder Engine ([`BarcodeScanner.tsx`](file:///e:/Tracker/frontend/src/components/Scanner/BarcodeScanner.tsx))
The `BarcodeScanner` component wraps `Html5Qrcode` with industrial-grade resilience:
1. **Camera Stream Lifecycle**: Safely starts and stops the camera feed on component mount/unmount to prevent memory leaks and camera lockouts on Android/iOS.
2. **Torch Control**: Queries `html5QrCode.getRunningTrackCapabilities()` to determine if the device has a physical flash LED. Renders a toggle button to illuminate dark warehouse shelving.
3. **Format Support**: Scans QR Codes, Data Matrix (common in aerospace micro-parts), Code 128, and Code 39.
4. **Fallback Manual Entry**: On-screen drawer to manually type a serial number or part ID if a label is oil-stained or physically torn.

### 8.2 Hardware Barcode Scanner (HID Keyboard Wedge)
Shop floors commonly use rugged handheld barcode scanners (e.g., Zebra DS2208, Honeywell Voyager) operating in **HID Keyboard Wedge** mode. These devices send scanned text as rapid keystrokes followed by an `Enter` key.
- `BarcodeScanner.tsx` listens to `window.onkeydown`.
- It tracks the elapsed time between consecutive keystrokes:
  $$\Delta t = t_{\text{current\_key}} - t_{\text{previous\_key}}$$
- If $\Delta t < 35\text{ ms}$, the keystroke is identified as automated hardware input rather than manual keyboard entry. Keystrokes are buffered into `wedgeBufferRef`.
- When an `Enter` key is received and the buffer length $> 3$, `onScan(wedgeBuffer)` is fired immediately, playing the success chime and navigating to the part dossier without requiring the user to tap any input field.

---

## 9. Complete TypeScript Interface Reference ([`frontend/src/types/index.ts`](file:///e:/Tracker/frontend/src/types/index.ts))

Below is the complete TypeScript type definitions file governing all data structures across the platform:

```typescript
// ── USER & SECURITY ──────────────────────────────────────────────────
export interface User {
  id: string;
  name: string;
  username: string;
  role: 'admin' | 'staff' | 'operator' | 'viewer';
  assigned_locations: string[];
  active: boolean;
  last_login?: string;
}

// ── FACILITIES & LOCATIONS ───────────────────────────────────────────
export interface Location {
  id: string;
  name: string;
  type: 'supplier' | 'plant' | 'warehouse' | 'customer' | 'department';
  address?: string;
  contact?: string;
  active: boolean;
}

// ── BUSINESS PARTIES (CLIENTS & VENDORS) ─────────────────────────────
export interface BusinessParty {
  id: string;
  code: string;
  name: string;
  type: 'client' | 'vendor' | 'both';
  contact_person?: string;
  email?: string;
  phone?: string;
  address?: string;
  gst_number?: string;
  active: boolean;
  created_at?: string;
}

// ── PART CATALOG (ENGINEERING MASTER) ────────────────────────────────
export interface PartCatalog {
  id: string;
  part_number: string;
  name: string;
  revision: string;
  material: string;
  description?: string;
  uom: string;
  drawing_url?: string;
  min_stock_level: number;
  total_units?: number;
  in_stock_units?: number;
  created_at?: string;
}

// ── PART UNITS (SERIALIZED PHYSICAL PIECES) ──────────────────────────
export interface PartUnit {
  id: string;
  uid: string; // e.g., 'PRT-2026-000001'
  catalog_id: string;
  serial_number: string;
  lot_number: string;
  current_status: 'In Stock' | 'Allocated' | 'In Transit' | 'Delivered' | 'Returned' | 'Damaged' | 'Under Inspection';
  current_location_id: string;
  location_name?: string;
  location_type?: string;
  qr_payload?: string;
  created_by: string;
  created_at: string;
  catalog?: PartCatalog;
  original_receipt?: InwardUnitReceipt;
  inward_receipts?: InwardUnitReceipt[];
  outward_allocations?: OutwardUnitAllocation[];
  stock_movements?: StockMovement[];
  movement_history?: StockMovement[];
  attachments?: Attachment[];
}

// ── INWARD DELIVERY CHALLANS & RECEIPTS ──────────────────────────────
export interface InwardDCItem {
  id: string;
  inward_dc_id: string;
  catalog_id: string;
  part_number?: string;
  part_name?: string;
  material?: string;
  revision?: string;
  expected_quantity: number;
  received_quantity?: number;
  outstanding_quantity?: number;
  item_purpose?: string;
  remarks?: string;
  receipts?: InwardUnitReceipt[];
}

export interface InwardDC {
  id: string;
  dc_number: string;
  client_id?: string;
  client_name?: string;
  vendor_id: string;
  vendor_name?: string;
  receiving_location_id: string;
  receiving_location_name?: string;
  received_date: string;
  purpose: string;
  status: 'Draft' | 'Partial' | 'Completed' | 'Cancelled';
  vehicle_number?: string;
  driver_name?: string;
  transporter?: string;
  eway_bill_number?: string;
  remarks?: string;
  created_by?: string;
  created_at?: string;
  total_expected?: number;
  total_received?: number;
  discrepancy?: number;
  items?: InwardDCItem[];
}

export interface InwardUnitReceipt {
  id: string;
  receipt_id?: string;
  inward_dc_item_id: string;
  part_unit_id: string;
  uid?: string;
  serial_number?: string;
  lot_number?: string;
  part_number?: string;
  part_name?: string;
  received_date: string;
  condition: 'OK' | 'Damaged' | 'Short' | 'Rework';
  inspection_status: 'Pending' | 'Passed' | 'Rejected';
  inspection_notes?: string;
  inspected_by?: string;
  received_by?: string;
  is_dispatched: boolean;
  created_at?: string;
  part_unit?: PartUnit;
}

// ── OUTWARD DELIVERY CHALLANS & ALLOCATIONS ──────────────────────────
export interface OutwardDCItem {
  id: string;
  outward_dc_id: string;
  catalog_id: string;
  part_number?: string;
  part_name?: string;
  material?: string;
  requested_quantity: number;
  allocated_quantity?: number;
  item_purpose?: string;
  remarks?: string;
  allocations?: OutwardUnitAllocation[];
}

export interface OutwardDC {
  id: string;
  dc_number: string;
  client_id?: string;
  client_name?: string;
  vendor_id: string;
  vendor_name?: string;
  from_location_id: string;
  from_location_name?: string;
  dispatch_date: string;
  purpose: string;
  status: 'Draft' | 'Allocated' | 'Dispatched' | 'Delivered' | 'Cancelled';
  transporter?: string;
  vehicle_number?: string;
  driver_name?: string;
  driver_phone?: string;
  eway_bill_number?: string;
  remarks?: string;
  created_by?: string;
  created_at?: string;
  total_requested?: number;
  total_allocated?: number;
  items?: OutwardDCItem[];
}

export interface OutwardUnitAllocation {
  id: string;
  allocation_id?: string;
  outward_dc_item_id: string;
  part_unit_id: string;
  uid?: string;
  serial_number?: string;
  lot_number?: string;
  part_number?: string;
  part_name?: string;
  inward_unit_receipt_id: string;
  allocated_date: string;
  status: 'Allocated' | 'Dispatched' | 'Delivered' | 'Cancelled';
  allocated_by?: string;
  created_at?: string;
  dc_number?: string;
  client?: string;
  vendor?: string;
  transporter?: string;
  vehicle_number?: string;
  driver_name?: string;
  driver_phone?: string;
  purpose?: string;
  dispatch_date?: string;
}

// ── APPEND-ONLY STOCK MOVEMENT LEDGER ────────────────────────────────
export interface StockMovement {
  id: number;
  part_unit_id: string;
  uid?: string;
  part_number?: string;
  part_name?: string;
  movement_type: 'INWARD' | 'OUTWARD' | 'TRANSFER' | 'RETURN' | 'SCRAP' | 'ADJUSTMENT';
  from_location?: string;
  from_location_id?: string;
  to_location?: string;
  to_location_id?: string;
  reference_type?: string;
  reference_id?: string;
  before_status?: string;
  after_status?: string;
  performed_by: string;
  timestamp: string;
  notes?: string;
}
```

---

## 10. Database Architecture & Supabase Alignment

The backend connects directly to PostgreSQL hosted on **Supabase** (configured via `DATABASE_URL` in `.env`):
- **Connection URI Template**: `postgresql://postgres:<YOUR-DATABASE-PASSWORD>@db.<PROJECT-REF>.supabase.co:5432/postgres?sslmode=require`
- **Configured In**: `backend/.env` and root `.env` (loaded via `backend/app/config.py`).

```mermaid
erDiagram
    users ||--o{ stock_movements : "performs"
    users ||--o{ inward_dcs : "creates"
    users ||--o{ outward_dcs : "creates"
    business_parties ||--o{ inward_dcs : "supplies"
    business_parties ||--o{ outward_dcs : "receives"
    locations ||--o{ inward_dcs : "receives_at"
    locations ||--o{ outward_dcs : "dispatches_from"
    locations ||--o{ part_units : "houses"
    part_catalog ||--o{ part_units : "classifies"
    part_catalog ||--o{ inward_dc_items : "specifies"
    part_catalog ||--o{ outward_dc_items : "specifies"
    inward_dcs ||--o{ inward_dc_items : "contains"
    inward_dc_items ||--o{ inward_unit_receipts : "receives"
    part_units ||--o{ inward_unit_receipts : "instantiates"
    outward_dcs ||--o{ outward_dc_items : "contains"
    outward_dc_items ||--o{ outward_unit_allocations : "allocates"
    part_units ||--o{ outward_unit_allocations : "dispatches"
    inward_unit_receipts ||--o{ outward_unit_allocations : "source_receipt"
    part_units ||--o{ stock_movements : "tracked_by"
```

### 10.1 The 13 Normalized Relational Tables
1. `users`: System users with hashed bcrypt credentials, roles (`admin`, `staff`, `operator`, `viewer`), and assigned plant IDs.
2. `locations`: Facilities directory (`PLANT-1`, `WH-CENTRAL`, `SUPPLIER-A`, etc.).
3. `business_parties`: Client and Vendor partners with GSTIN and addresses.
4. `part_catalog`: Engineering master definitions, CAD drawing URLs, and minimum stock alarms.
5. `part_units`: Individual serialized physical parts with permanent UIDs (`PRT-YYYY-NNNNNN`).
6. `inward_dcs`: Inbound Delivery Challans from suppliers.
7. `inward_dc_items`: Line items specifying catalog parts and expected quantities.
8. `inward_unit_receipts`: Physical receipt records per unit with inspection condition (`OK`, `Damaged`) and dispatch flag (`is_dispatched`).
9. `outward_dcs`: Outbound Delivery Challans for subcontracting or customer delivery.
10. `outward_dc_items`: Outward line items with requested quantities.
11. `outward_unit_allocations`: Specific physical unit assignments linking an outward DC item to a source inward receipt.
12. `stock_movements`: Immutable append-only audit ledger of every inventory change.
13. `attachments`: Technical drawings, material test certificates, and inspection photographs.

### 10.2 PostgreSQL Append-Only Immutability Trigger
To guarantee audit compliance, the database enforces append-only security via this native trigger:
```sql
CREATE OR REPLACE FUNCTION fn_prevent_stock_movements_update_delete()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Table stock_movements is append-only. UPDATE and DELETE operations are strictly forbidden.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_prevent_stock_movements_update_delete
BEFORE UPDATE OR DELETE ON stock_movements
FOR EACH ROW EXECUTE FUNCTION fn_prevent_stock_movements_update_delete();
```

---

## 11. Operational Verification & Review Guide

### 11.1 How to Run the Application
The repository includes a 1-click execution script:
```batch
e:\Tracker\start.bat
```
Alternatively, start the backend and frontend in separate terminals:
```powershell
# Terminal 1: Backend API (FastAPI)
cd e:\Tracker\backend
python -m uvicorn app.main:app --host 127.0.0.1 --port 8001

# Terminal 2: Frontend Client (Vite Dev Server)
cd e:\Tracker\frontend
npm run dev
```
- **Frontend URL**: `http://localhost:5173`
- **Backend API URL**: `http://127.0.0.1:8001`
- **Interactive Swagger Docs**: `http://127.0.0.1:8001/docs`

### 11.2 Default System Credentials

| Role | Username | Password / PIN | Permitted Portals & Actions |
| :--- | :--- | :--- | :--- |
| **System Admin** | `admin` | `admin123` | Full access: `/admin/*`, `/operations/*`, `/scan/*`, `/viewer/*` |
| **Field Operator 1** | `operator1` | `1234` | Assigned to `PLANT-1`: `/operations/*`, `/scan/*` |
| **Field Operator 2** | `operator2` | `1234` | Assigned to `WH-CENTRAL`: `/operations/*`, `/scan/*` |
| **Compliance Viewer** | `viewer` | `viewer123` | Read-only compliance portal: `/viewer/*` |

### 11.3 Step-by-Step Feature Walkthrough for Review

#### Step 1: Sign In & Facility Context
1. Navigate to `http://localhost:5173/login`.
2. Click **"Quick Login: Operator 1 (Plant 1)"** (or type `operator1` / `1234`).
3. You are automatically landed on the **Staff Operations Dashboard** (`/operations`).
4. Notice the header displays `PLANT-1` as the active facility context.

#### Step 2: Inward Goods Receiving Workflow
1. From the dashboard, click **"Inward Operations"** (or navigate to `/operations/inward`).
2. Click **"+ New Inward DC"**.
3. Select a Vendor (e.g. `Apex Industrial Suppliers`), enter a DC Number (e.g. `DC-IN-2026-901`), select a part type, enter Expected Quantity `2`, and submit.
4. Click the newly created DC row to open the inspection drawer.
5. Notice that `Total Expected: 2`, `Total Received: 0`, and `Discrepancy: 2` (highlighted in amber).
6. Click **"Receive Physical Units"** on the line item:
   - Enter Serial Number `SN-REV-101`, Lot Number `LOT-04B`.
   - Select Condition `OK` and Inspection `Passed`.
   - Click **"Confirm & Register Unit"**.
7. The system generates a serialized UID (`PRT-2026-000001`), plays a success chime, updates the received count to `1`, and logs an immutable `INWARD` stock movement.
8. Click the new unit's UID link to view its **Part Dossier** with the green cryptographic signature badge.

#### Step 3: Outward Consignment & Dispatch Workflow
1. Navigate to `/operations/outward`.
2. Click **"+ New Outward DC"**.
3. Select a Client/Vendor, enter DC Number (e.g. `DC-OUT-2026-501`), select the same Part Catalog type, enter Requested Quantity `1`, enter Vehicle `KA-01-AB-1234`, and submit.
4. Click the DC row to view its drawer.
5. Click **"Allocate Physical Units"**:
   - The system checks stock at `PLANT-1` and finds the unit received in Step 2.
   - It verifies that `is_dispatched == false`.
   - Click **"Allocate"**.
6. The unit is linked to the outward DC, its source inward receipt is flagged `is_dispatched = true` (preventing double dispatching), and an immutable `OUTWARD` movement is logged.
7. Click **"Download PDF Challan"** to view the auto-generated industrial delivery challan with QR verification.

#### Step 4: Admin Audit & Append-Only Verification
1. Log out and log in as `admin` (`admin123`).
2. Go to `/admin/stock-movements`.
3. Verify both the `INWARD` and `OUTWARD` movements are present in the append-only ledger with timestamps and user identifiers.
4. Attempting to tamper with or delete any movement record directly in PostgreSQL is blocked by the active trigger.

---

## 12. Automated Test Suites & Code Quality

The frontend and backend contain automated verification test suites:

### 12.1 Frontend TypeScript Verification
```powershell
cd e:\Tracker\frontend
npx tsc --noEmit
```
*Result*: **0 errors**. Strict static typing across all components and pages.

### 12.2 Frontend Unit & Integration Tests (Vitest)
```powershell
cd e:\Tracker\frontend
npm test -- --run
```
*Result*: **7/7 tests passed**. Tests cover:
- Authentication state and token lifecycle.
- Offline IndexedDB scan queueing and deduplication.
- Barcode scanner keystroke buffer handling.
- Discrepancy calculations and condition status logic.

### 12.3 Production Build Verification
```powershell
cd e:\Tracker\frontend
npm run build
```
*Result*: **Clean build in 19.03s** generating production Rollup bundle.

### 12.4 Live Supabase End-to-End Workflow Test
```powershell
cd e:\Tracker
python scripts/test_live_supabase_workflow.py
```
*Result*: **All 10 workflow phases passed against the live Supabase PostgreSQL database**.

---

*Document compiled and verified for full-system technical review of the Mechanical Parts Tracking & Traceability Platform.*
