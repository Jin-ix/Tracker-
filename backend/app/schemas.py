from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
from datetime import datetime

# Auth Schemas
class Token(BaseModel):
    access_token: str
    token_type: str
    user: Dict[str, Any]

class LoginRequest(BaseModel):
    username: str
    password: str # Password or 4-6 digit PIN

# User Schemas
class UserBase(BaseModel):
    name: str
    username: str
    role: str # admin | operator | viewer
    assigned_locations: List[str] = []
    active: bool = True

class UserCreate(UserBase):
    password: str # or PIN

class UserUpdate(BaseModel):
    name: Optional[str] = None
    role: Optional[str] = None
    assigned_locations: Optional[List[str]] = None
    active: Optional[bool] = None
    password: Optional[str] = None

class UserOut(UserBase):
    id: str
    last_login: Optional[datetime] = None
    created_at: datetime
    class Config:
        from_attributes = True

# Location Schemas
class LocationBase(BaseModel):
    id: str
    name: str
    type: str # supplier|plant|warehouse|customer|department
    address: Optional[str] = None
    contact: Optional[str] = None
    active: bool = True

class LocationCreate(LocationBase):
    pass

class LocationOut(LocationBase):
    created_at: datetime
    class Config:
        from_attributes = True

# Part Schemas
class PartBase(BaseModel):
    part_number: str
    revision: str = "A"
    name: str
    material: str
    lot: str
    serial: str
    quantity: int = Field(1, gt=0)
    origin_location: str
    manufactured_on: str # YYYYMMDD
    drawing_url: Optional[str] = None

class PartCreate(PartBase):
    id: Optional[str] = None # Auto-generated if not provided, e.g. PRT-2026-000123

class PartUpdate(BaseModel):
    name: Optional[str] = None
    material: Optional[str] = None
    drawing_url: Optional[str] = None
    quality_status: Optional[str] = None
    status: Optional[str] = None
    current_location: Optional[str] = None

class PartOut(PartBase):
    id: str
    status: str
    current_location: str
    quality_status: str
    created_by: str
    created_at: datetime
    qr_payload: Optional[str] = None
    class Config:
        from_attributes = True

# Scan Event Schemas
class ScanEventCreate(BaseModel):
    client_event_id: str # UUID for idempotent sync
    qr_payload: Optional[str] = None
    part_id: Optional[str] = None
    action: str # Scan, Dispatch, Receive, Inspect
    location: str
    gps: Optional[str] = None
    device: str = "phone" # phone | handheld
    shipment_id: Optional[str] = None
    offline_flag: bool = False
    notes: Optional[str] = None
    # Action specific payload fields
    destination: Optional[str] = None
    vehicle_number: Optional[str] = None
    driver_name: Optional[str] = None
    driver_phone: Optional[str] = None
    quantity: Optional[int] = None
    condition: Optional[str] = None # OK, Damaged, Short
    inspection_result: Optional[str] = None # Passed, Rejected, Rework

class ScanEventOut(BaseModel):
    id: int
    client_event_id: str
    part_id: str
    user_id: str
    action: str
    timestamp: datetime
    location: str
    gps: Optional[str]
    device: str
    shipment_id: Optional[str]
    offline_flag: bool
    signature_verified: bool
    notes: Optional[str]
    class Config:
        from_attributes = True

# Shipment Schemas
class ShipmentItemCreate(BaseModel):
    part_id: str
    quantity_sent: int = Field(1, gt=0)

class ShipmentCreate(BaseModel):
    from_location: str
    to_location: str
    vehicle_number: Optional[str] = None
    driver_name: Optional[str] = None
    driver_phone: Optional[str] = None
    transporter: Optional[str] = None
    gst_number: Optional[str] = None
    eway_bill_number: Optional[str] = None
    remarks: Optional[str] = None
    part_ids: List[str] = []

class ShipmentItemOut(BaseModel):
    id: int
    part_id: str
    quantity_sent: int
    quantity_received: int
    condition: str
    class Config:
        from_attributes = True

class ShipmentOut(BaseModel):
    id: str
    challan_number: str
    challan_date: datetime
    from_location: str
    to_location: str
    vehicle_number: Optional[str]
    driver_name: Optional[str]
    driver_phone: Optional[str]
    transporter: Optional[str]
    gst_number: Optional[str]
    eway_bill_number: Optional[str]
    status: str
    dispatched_by: Optional[str]
    received_by: Optional[str]
    challan_pdf_url: Optional[str]
    remarks: Optional[str]
    created_at: datetime
    items: List[ShipmentItemOut] = []
    class Config:
        from_attributes = True

# Alert Schemas
class AlertOut(BaseModel):
    id: str
    type: str
    part_id: Optional[str]
    shipment_id: Optional[str]
    message: str
    severity: str
    raised_at: datetime
    acknowledged_by: Optional[str]
    acknowledged_at: Optional[datetime]
    class Config:
        from_attributes = True

# Audit Log Schema
class AuditLogOut(BaseModel):
    id: int
    actor: str
    action: str
    entity: str
    entity_id: Optional[str]
    before: Optional[Dict[str, Any]]
    after: Optional[Dict[str, Any]]
    timestamp: datetime
    class Config:
        from_attributes = True

# ── 13-TABLE ARCHITECTURE SCHEMAS ────────────────────────────────────

# Business Party Schemas
class BusinessPartyBase(BaseModel):
    code: str
    name: str
    type: str = "both" # client | vendor | both
    contact_person: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    gst_number: Optional[str] = None
    active: bool = True

class BusinessPartyCreate(BusinessPartyBase):
    pass

class BusinessPartyUpdate(BaseModel):
    name: Optional[str] = None
    type: Optional[str] = None
    contact_person: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    gst_number: Optional[str] = None
    active: Optional[bool] = None

class BusinessPartyOut(BusinessPartyBase):
    id: str
    created_at: datetime
    class Config:
        from_attributes = True

# Part Catalog Schemas
class PartCatalogBase(BaseModel):
    part_number: str
    name: str
    revision: str = "A"
    material: str
    description: Optional[str] = None
    uom: str = "Unit"
    drawing_url: Optional[str] = None
    min_stock_level: int = Field(0, ge=0)

class PartCatalogCreate(PartCatalogBase):
    pass

class PartCatalogUpdate(BaseModel):
    name: Optional[str] = None
    revision: Optional[str] = None
    material: Optional[str] = None
    description: Optional[str] = None
    uom: Optional[str] = None
    drawing_url: Optional[str] = None
    min_stock_level: Optional[int] = None

class PartCatalogOut(PartCatalogBase):
    id: str
    created_at: datetime
    total_units: int = 0
    in_stock_units: int = 0
    class Config:
        from_attributes = True

# Part Unit Schemas
class PartUnitBase(BaseModel):
    catalog_id: Optional[str] = None
    serial_number: str
    lot_number: str = "LOT-STD"
    current_status: str = "Available"
    current_location_id: str

class PartUnitCreate(PartUnitBase):
    uid: Optional[str] = None # Permanent UID (generated if omitted)
    part_number: Optional[str] = None
    part_name: Optional[str] = None
    material: Optional[str] = "Engineering Alloy"
    revision: Optional[str] = "A"
    description: Optional[str] = None
    client_id: Optional[str] = None
    supplier_id: Optional[str] = None
    purpose: Optional[str] = None
    received_date: Optional[datetime] = None
    quantity: int = Field(1, gt=0)
    storage_location: Optional[str] = None
    custodian_name: Optional[str] = None
    inward_dc_id: Optional[str] = None
    inward_dc_number: Optional[str] = None
    remarks: Optional[str] = None

class PartUnitDispatchRequest(BaseModel):
    outward_dc_id: Optional[str] = None
    create_new_dc: bool = True
    destination_party_id: Optional[str] = None
    destination_location_id: Optional[str] = None
    client_id: Optional[str] = None
    dispatch_date: Optional[datetime] = None
    purpose: Optional[str] = None
    quantity: int = Field(1, gt=0)
    transporter: Optional[str] = None
    vehicle_number: Optional[str] = None
    driver_name: Optional[str] = None
    driver_phone: Optional[str] = None
    eway_bill_number: Optional[str] = None
    remarks: Optional[str] = None
    inward_unit_receipt_id: Optional[str] = None

class PartUnitReturnRequest(BaseModel):
    outward_allocation_id: Optional[str] = None
    inward_dc_id: Optional[str] = None
    return_dc_number: Optional[str] = None
    received_date: Optional[datetime] = None
    quantity_received: int = Field(1, gt=0)
    condition: str = "OK" # OK | Damaged | Short
    resulting_status: Optional[str] = None # Available | Received | Under Inspection | Under Repair | Quarantined
    receiving_location_id: Optional[str] = None
    storage_location: Optional[str] = None
    custodian_name: Optional[str] = None
    remarks: Optional[str] = None
    is_exception: bool = False
    exception_reason: Optional[str] = None

class PartUnitLifecycleRequest(BaseModel):
    action: str = "status_change" # status_change | inspect | transfer | adjustment
    new_status: Optional[str] = None
    inspection_result: Optional[str] = None # Passed | Rejected | Rework
    condition: Optional[str] = None
    location_id: Optional[str] = None
    storage_location: Optional[str] = None
    custodian_name: Optional[str] = None
    quantity: Optional[int] = None
    purpose: Optional[str] = None
    reason: Optional[str] = None
    notes: Optional[str] = None

class PartUnitOut(PartUnitBase):
    id: str
    uid: str
    qr_token: Optional[str] = None
    qr_payload: Optional[str] = None
    quantity: int = 1
    created_by: str
    created_at: datetime
    catalog: Optional[PartCatalogOut] = None
    class Config:
        from_attributes = True

# Inward DC Schemas
class InwardDCItemCreate(BaseModel):
    catalog_id: str
    expected_quantity: int = Field(1, gt=0)
    item_purpose: Optional[str] = None
    remarks: Optional[str] = None

class InwardUnitReceiptCreate(BaseModel):
    inward_dc_item_id: int
    part_unit_id: Optional[str] = None
    serial_number: Optional[str] = None
    lot_number: Optional[str] = None
    condition: str = "OK" # OK, Damaged, Short
    inspection_status: str = "Passed" # Pending, Passed, Rejected, Rework
    inspection_notes: Optional[str] = None

class InwardUnitReceiptOut(BaseModel):
    id: str
    inward_dc_item_id: int
    part_unit_id: str
    received_date: datetime
    condition: str
    inspection_status: str
    inspection_notes: Optional[str]
    inspected_by: Optional[str]
    received_by: str
    is_dispatched: bool
    created_at: datetime
    class Config:
        from_attributes = True

class InwardDCItemOut(BaseModel):
    id: int
    inward_dc_id: str
    catalog_id: str
    expected_quantity: int
    received_quantity: int = 0
    item_purpose: Optional[str] = None
    remarks: Optional[str] = None
    catalog: Optional[PartCatalogOut] = None
    receipts: List[InwardUnitReceiptOut] = []
    class Config:
        from_attributes = True

class InwardDCCreate(BaseModel):
    dc_number: Optional[str] = None # Auto-generated if omitted
    client_id: Optional[str] = None
    vendor_id: str
    receiving_location_id: str
    received_date: Optional[datetime] = None
    purpose: Optional[str] = None
    vehicle_number: Optional[str] = None
    driver_name: Optional[str] = None
    transporter: Optional[str] = None
    eway_bill_number: Optional[str] = None
    remarks: Optional[str] = None
    items: List[InwardDCItemCreate] = []

class InwardDCOut(BaseModel):
    id: str
    dc_number: str
    client_id: Optional[str]
    vendor_id: str
    receiving_location_id: str
    received_date: datetime
    purpose: Optional[str]
    status: str
    vehicle_number: Optional[str]
    driver_name: Optional[str]
    transporter: Optional[str]
    eway_bill_number: Optional[str]
    remarks: Optional[str]
    created_by: str
    created_at: datetime
    client: Optional[BusinessPartyOut] = None
    vendor: Optional[BusinessPartyOut] = None
    items: List[InwardDCItemOut] = []
    class Config:
        from_attributes = True

# Outward DC Schemas
class OutwardDCItemCreate(BaseModel):
    catalog_id: str
    requested_quantity: int = Field(1, gt=0)
    item_purpose: Optional[str] = None
    remarks: Optional[str] = None

class OutwardUnitAllocationCreate(BaseModel):
    outward_dc_item_id: int
    part_unit_id: str
    inward_unit_receipt_id: str

class OutwardUnitAllocationOut(BaseModel):
    id: str
    outward_dc_item_id: int
    part_unit_id: str
    inward_unit_receipt_id: str
    allocated_date: datetime
    status: str
    allocated_by: str
    created_at: datetime
    class Config:
        from_attributes = True

class OutwardDCItemOut(BaseModel):
    id: int
    outward_dc_id: str
    catalog_id: str
    requested_quantity: int
    allocated_quantity: int = 0
    item_purpose: Optional[str] = None
    remarks: Optional[str] = None
    catalog: Optional[PartCatalogOut] = None
    allocations: List[OutwardUnitAllocationOut] = []
    class Config:
        from_attributes = True

class OutwardDCCreate(BaseModel):
    dc_number: Optional[str] = None
    client_id: Optional[str] = None
    vendor_id: str
    from_location_id: str
    dispatch_date: Optional[datetime] = None
    expected_return_date: Optional[datetime] = None
    purpose: Optional[str] = None
    transporter: Optional[str] = None
    vehicle_number: Optional[str] = None
    driver_name: Optional[str] = None
    driver_phone: Optional[str] = None
    eway_bill_number: Optional[str] = None
    remarks: Optional[str] = None
    items: List[OutwardDCItemCreate] = []

class OutwardDCOut(BaseModel):
    id: str
    dc_number: str
    client_id: Optional[str]
    vendor_id: str
    from_location_id: str
    dispatch_date: datetime
    expected_return_date: Optional[datetime] = None
    purpose: Optional[str]
    status: str
    transporter: Optional[str]
    vehicle_number: Optional[str]
    driver_name: Optional[str]
    driver_phone: Optional[str]
    eway_bill_number: Optional[str]
    remarks: Optional[str]
    created_by: str
    created_at: datetime
    client: Optional[BusinessPartyOut] = None
    vendor: Optional[BusinessPartyOut] = None
    items: List[OutwardDCItemOut] = []
    class Config:
        from_attributes = True

# Stock Movement Schemas
class StockMovementOut(BaseModel):
    id: int
    part_unit_id: str
    movement_type: str
    from_location_id: Optional[str]
    to_location_id: Optional[str]
    reference_type: Optional[str]
    reference_id: Optional[str]
    before_status: Optional[str]
    after_status: str
    performed_by: str
    timestamp: datetime
    notes: Optional[str]
    class Config:
        from_attributes = True

# Attachment Schemas
class AttachmentOut(BaseModel):
    id: str
    entity_type: str
    entity_id: str
    type: str
    url: str
    file_name: Optional[str]
    file_size: Optional[int]
    uploaded_by: str
    created_at: datetime
    class Config:
        from_attributes = True

