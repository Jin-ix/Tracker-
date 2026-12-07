export interface User {
  id: string;
  name: string;
  full_name?: string;
  username: string;
  email?: string;
  phone?: string;
  employee_id?: string;
  company_name?: string;
  department?: string;
  designation?: string;
  company_responsibility?: string;
  work_location?: string;
  role: 'admin' | 'staff' | 'operator' | 'viewer';
  account_status?: 'active' | 'suspended';
  assigned_locations: string[];
  active: boolean;
  last_login?: string;
  created_at?: string;
  updated_at?: string;
  /** Set when the account must choose a new password before doing anything else. */
  must_change_password?: boolean;
}

export interface UserDirectoryStats {
  total_users: number;
  admins_used: number;
  admin_limit: number;
  operators: number;
  viewers: number;
  active: number;
  suspended: number;
}

export interface UserActivityLogItem {
  id: number;
  user_id?: string | null;
  user_name?: string | null;
  username?: string | null;
  action: string;
  module: string;
  record_id?: string | null;
  detail?: string | null;
  ip_address?: string | null;
  created_at: string;
}

export interface Location {
  id: string;
  name: string;
  type: 'supplier' | 'plant' | 'warehouse' | 'customer' | 'department';
  address?: string;
  contact?: string;
  active: boolean;
}

export interface Part {
  id: string;
  part_number: string;
  revision: string;
  name: string;
  material: string;
  lot: string;
  serial: string;
  quantity: number;
  origin_location: string;
  manufactured_on: string;
  status: string;
  current_location: string;
  quality_status: string;
  drawing_url?: string;
  created_by: string;
  created_at: string;
  qr_payload?: string;
  history?: ScanEvent[];
  movement_history?: ScanEvent[];
  attachments?: Attachment[];
}

export interface ShipmentItem {
  id: number;
  part_id: string;
  quantity_sent: number;
  quantity_received: number;
  condition: string;
}

export interface Shipment {
  id: string;
  challan_number: string;
  challan_date: string;
  from_location: string;
  to_location: string;
  vehicle_number?: string;
  driver_name?: string;
  driver_phone?: string;
  transporter?: string;
  gst_number?: string;
  eway_bill_number?: string;
  status: string;
  dispatched_by?: string;
  received_by?: string;
  challan_pdf_url?: string;
  remarks?: string;
  created_at: string;
  items?: ShipmentItem[];
  item_count?: number;
}

export interface ScanEvent {
  id: number;
  client_event_id: string;
  part_id: string;
  user_id: string;
  action: string;
  timestamp: string;
  location: string;
  destination?: string;
  vehicle_number?: string;
  driver_name?: string;
  driver_phone?: string;
  condition?: string;
  inspection_result?: string;
  gps?: string;
  device: string;
  shipment_id?: string;
  offline_flag: boolean;
  signature_verified: boolean;
  notes?: string;
  user_name?: string;
  part_name?: string;
}

export interface Attachment {
  id: string;
  part_id?: string;
  shipment_id?: string;
  entity_type?: string;
  entity_id?: string;
  type: string;
  url: string;
  name?: string;
  file_name?: string;
  file_size?: number;
  uploaded_by: string;
  created_at?: string;
}

export interface Alert {
  id: string;
  type: string;
  alert_type?: string;
  part_id?: string;
  shipment_id?: string;
  message: string;
  severity: 'info' | 'warning' | 'error' | 'critical';
  raised_at: string;
  created_at?: string;
  acknowledged_by?: string;
  acknowledged_at?: string;
  is_acknowledged?: boolean;
}

// ── 13-TABLE AUTHORITATIVE ARCHITECTURE TYPES ────────────────────────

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

export interface LabelPrintHistoryEntry {
  id: number;
  part_unit_id: string;
  printed_by: string;
  printed_by_name?: string;
  printed_at: string;
  copy_type: 'Initial' | 'Reprint' | string;
  code_type: string;
  format: string;
  reason?: string;
}

export interface OutstandingDispatch {
  allocation_id: string;
  outward_dc_id: string;
  outward_dc_number: string;
  dispatch_date: string;
  destination_party_id?: string;
  destination_party_name?: string;
  purpose?: string;
  quantity_dispatched: number;
  quantity_returned: number;
  outstanding_quantity: number;
  status: string;
  inward_unit_receipt_id: string;
}

export interface PartUnit {
  id: string;
  uid: string;
  catalog_id: string;
  part_number?: string;
  part_name?: string;
  material?: string;
  revision?: string;
  description?: string;
  serial_number: string;
  lot_number: string;
  quantity?: number;
  client_id?: string;
  client_name?: string;
  supplier_id?: string;
  supplier_name?: string;
  purpose?: string;
  received_date?: string;
  current_status:
    | 'Available'
    | 'In Stock'
    | 'Allocated'
    | 'Dispatched'
    | 'In Transit'
    | 'Received'
    | 'Under Inspection'
    | 'Under Repair'
    | 'Quarantined'
    | 'Lost'
    | 'Retired'
    | 'Delivered'
    | 'Returned'
    | 'Damaged'
    | string;
  current_location_id: string;
  location_name?: string;
  location_type?: string;
  storage_location?: string;
  custodian_id?: string;
  custodian_name?: string;
  qr_payload?: string;
  qr_token?: string;
  qr_generated_at?: string;
  qr_version?: number;
  label_print_count?: number;
  created_by: string;
  created_at: string;
  catalog?: PartCatalog;
  original_receipt?: InwardUnitReceipt;
  inward_receipts?: InwardUnitReceipt[];
  outward_allocations?: OutwardUnitAllocation[];
  outstanding_dispatches?: OutstandingDispatch[];
  label_history?: LabelPrintHistoryEntry[];
  stock_movements?: StockMovement[];
  movement_history?: StockMovement[];
  attachments?: Attachment[];
}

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
  expected_return_date?: string;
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
  source_location_text?: string;
  destination_location_text?: string;
  inward_dc_id?: string;
  outward_dc_id?: string;
  receipt_id?: string;
  allocation_id?: string;
  purpose?: string;
  quantity?: number;
  condition?: string;
  is_adjustment?: boolean;
  adjustment_reason?: string;
  reference_type?: string;
  reference_id?: string;
  before_status?: string;
  after_status?: string;
  performed_by: string;
  performed_by_name?: string;
  timestamp: string;
  notes?: string;
}

export type BulkCodeType = 'QR' | 'DATAMATRIX';
export type BulkPageSize = 'A4' | 'LETTER';
export type BulkOrientation = 'portrait' | 'landscape';

export interface BulkQrPreviewItem {
  id: string;
  uid: string;
  part_number: string;
  revision?: string;
  name: string;
  material?: string | null;
  lot_number?: string | null;
  serial_number?: string | null;
  lot?: string | null;
  serial?: string | null;
  quantity?: number;
  status?: string;
  location_id?: string | null;
  location_name?: string | null;
  qr_payload: string;
  code_type: BulkCodeType;
  qr_data_url: string;
}

export interface BulkQrPreviewResponse {
  items: BulkQrPreviewItem[];
  total: number;
  code_type: BulkCodeType;
  skipped_uids: string[];
}

export interface BulkLabelSheetPdfPayload {
  uids: string[];
  code_type: BulkCodeType;
  page_size: BulkPageSize;
  orientation: BulkOrientation;
  labels_per_row: number;
  labels_per_col: number;
  margin_mm: number;
  gap_mm: number;
  label_height_mm?: number;
  include_part_number: boolean;
  include_serial_lot: boolean;
  label_format?: string;
  reason?: string;
}
