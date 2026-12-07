"""Request and response schemas.

Input models are strict by design: ``extra="forbid"`` rejects unknown fields (mass-assignment
protection), every string is length-bounded, identifiers follow a fixed format, enumerations
are enforced and quantities are bounded. Response models stay permissive so existing rows
can always be serialised.
"""
import re
from datetime import datetime
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

SAFE_ID = r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$"
DC_NUMBER = r"^[A-Za-z0-9][A-Za-z0-9/_\-.# ]{0,49}$"
ROLES = Literal["admin", "staff", "operator", "viewer"]
CONDITIONS = Literal["OK", "Damaged", "Short"]
INSPECTION_STATUSES = Literal["Pending", "Passed", "Rejected", "Rework"]
INSPECTION_RESULTS = Literal["Pending", "Passed", "Rejected", "Rework"]
PARTY_TYPES = Literal["client", "vendor", "both"]
LOCATION_TYPES = Literal["supplier", "plant", "warehouse", "customer", "department"]
LIFECYCLE_STATUSES = Literal[
    "Registered", "Available", "In Stock", "Allocated", "Dispatched", "In Transit",
    "Received", "Delivered", "Inspected", "Under Inspection", "Under Repair",
    "Quarantined", "Lost", "Retired", "Rejected", "Rework", "Damaged", "Returned",
]
LIFECYCLE_ACTIONS = Literal["status_change", "inspect", "transfer", "adjustment"]
SCAN_ACTIONS = Literal["Scan", "Dispatch", "Receive", "Inspect"]
UID_PATTERN = r"^[A-Z0-9][A-Z0-9_-]{2,49}$"
QTY_MAX = 100000
LIST_MAX = 200


def _safe_url(value: Optional[str]) -> Optional[str]:
    """Only same-origin paths or absolute http(s) URLs; never javascript:, data: or vbscript:."""
    if value is None or value == "":
        return value
    if value.startswith("/") and not value.startswith("//"):
        return value
    if re.match(r"^https?://[^\s/]+", value, re.I):
        return value
    raise ValueError("Must be a relative path or an http(s) URL")


def _status(value: Optional[str]) -> Optional[str]:
    """Accept a lifecycle status in any letter case; store the canonical capitalisation."""
    if value is None:
        return None
    normalized = value.strip().title()
    allowed = LIFECYCLE_STATUSES.__args__  # type: ignore[attr-defined]
    if normalized not in allowed:
        raise ValueError(f"Status must be one of: {', '.join(allowed)}")
    return normalized


def _inspection_result(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    normalized = value.strip().title()
    if normalized not in ("Pending", "Passed", "Rejected", "Rework"):
        raise ValueError("Inspection result must be one of: Pending, Passed, Rejected, Rework")
    return normalized


def _blank_to_none(value):
    return None if value == "" else value


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


# ── AUTH SCHEMAS ─────────────────────────────────────────────────────
class LoginRequest(StrictModel):
    username: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1, max_length=200)

class LoginResponse(BaseModel):
    user: "UserOut"
    must_change_password: bool = False
    token_type: str = "bearer"

class Token(BaseModel):
    access_token: str
    token_type: str
    user: Dict[str, Any]

class ChangePasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    current_password: str = Field(min_length=1, max_length=200)
    new_password: str = Field(min_length=1, max_length=200)

class ForgotPasswordRequest(StrictModel):
    username: str = Field(min_length=1, max_length=100)

class ResetPasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    token: str = Field(min_length=8, max_length=200)
    new_password: str = Field(min_length=1, max_length=200)

EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"
PHONE_PATTERN = r"^[+0-9()\-\s]{7,25}$"
EMP_ID_PATTERN = r"^[A-Za-z0-9._/\-]{2,60}$"
REGISTRABLE_ROLES = Literal["admin", "operator", "viewer"]
ACCOUNT_STATUSES = Literal["active", "suspended"]

class RegisterRequest(StrictModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=150, pattern=EMAIL_PATTERN)
    phone: str = Field(min_length=7, max_length=25, pattern=PHONE_PATTERN)
    password: str = Field(min_length=1, max_length=200)
    confirm_password: str = Field(min_length=1, max_length=200)
    designation: str = Field(min_length=2, max_length=100)
    work_location: str = Field(min_length=2, max_length=150)
    company_name: Optional[str] = Field(default=None, min_length=2, max_length=150)
    department: Optional[str] = Field(default=None, min_length=2, max_length=100)
    employee_id: Optional[str] = Field(default=None, min_length=2, max_length=60, pattern=EMP_ID_PATTERN)
    company_responsibility: Optional[str] = Field(default=None, min_length=2, max_length=200)
    role: REGISTRABLE_ROLES

    @field_validator("email")
    @classmethod
    def _normalize_email(cls, value: str) -> str:
        return value.strip().lower()

    @field_validator("company_name", "department", "company_responsibility", mode="before")
    @classmethod
    def _blank_to_none(cls, value):
        if value is None:
            return None
        cleaned = str(value).strip()
        return cleaned or None

    @field_validator("employee_id", mode="before")
    @classmethod
    def _normalize_emp(cls, value) -> Optional[str]:
        if value is None:
            return None
        cleaned = str(value).strip().upper()
        return cleaned or None

class ProfileUpdateRequest(StrictModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    phone: Optional[str] = Field(default=None, min_length=7, max_length=25, pattern=PHONE_PATTERN)
    department: Optional[str] = Field(default=None, min_length=2, max_length=100)
    designation: Optional[str] = Field(default=None, min_length=2, max_length=100)
    company_responsibility: Optional[str] = Field(default=None, min_length=2, max_length=200)
    work_location: Optional[str] = Field(default=None, min_length=2, max_length=150)

# ── USER SCHEMAS ─────────────────────────────────────────────────────
USERNAME_PATTERN = r"^[a-zA-Z0-9][a-zA-Z0-9._-]{2,49}$"
LOCATION_ID_PATTERN = r"^[A-Za-z0-9][A-Za-z0-9._-]{0,49}$"

def _check_location_ids(value):
    for loc in value:
        if not re.match(SAFE_ID, loc):
            raise ValueError(f"Invalid location id '{loc[:50]}'")
    return sorted(set(value))

class UserBase(StrictModel):
    name: str = Field(min_length=1, max_length=100)
    username: str = Field(pattern=USERNAME_PATTERN)
    role: ROLES
    assigned_locations: List[str] = Field(default_factory=list, max_length=100)

    @field_validator("assigned_locations")
    @classmethod
    def _location_ids(cls, value):
        return _check_location_ids(value)

class UserCreate(UserBase):
    password: str = Field(min_length=1, max_length=200)
    active: bool = True
    full_name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    email: Optional[str] = Field(default=None, min_length=5, max_length=150, pattern=EMAIL_PATTERN)
    phone: Optional[str] = Field(default=None, min_length=7, max_length=25, pattern=PHONE_PATTERN)
    employee_id: Optional[str] = Field(default=None, min_length=2, max_length=60, pattern=EMP_ID_PATTERN)
    company_name: Optional[str] = Field(default=None, min_length=1, max_length=150)
    department: Optional[str] = Field(default=None, min_length=1, max_length=100)
    designation: Optional[str] = Field(default=None, min_length=1, max_length=100)
    company_responsibility: Optional[str] = Field(default=None, min_length=1, max_length=200)
    work_location: Optional[str] = Field(default=None, min_length=1, max_length=150)

    @field_validator("email")
    @classmethod
    def _norm_email(cls, value: Optional[str]) -> Optional[str]:
        return value.strip().lower() if value else value

    @field_validator("employee_id")
    @classmethod
    def _norm_emp(cls, value: Optional[str]) -> Optional[str]:
        return value.strip().upper() if value else value

class UserUpdate(StrictModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    full_name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    email: Optional[str] = Field(default=None, min_length=5, max_length=150, pattern=EMAIL_PATTERN)
    phone: Optional[str] = Field(default=None, min_length=7, max_length=25, pattern=PHONE_PATTERN)
    employee_id: Optional[str] = Field(default=None, min_length=2, max_length=60, pattern=EMP_ID_PATTERN)
    company_name: Optional[str] = Field(default=None, min_length=1, max_length=150)
    department: Optional[str] = Field(default=None, min_length=1, max_length=100)
    designation: Optional[str] = Field(default=None, min_length=1, max_length=100)
    company_responsibility: Optional[str] = Field(default=None, min_length=1, max_length=200)
    work_location: Optional[str] = Field(default=None, min_length=1, max_length=150)
    role: Optional[ROLES] = None
    account_status: Optional[ACCOUNT_STATUSES] = None
    assigned_locations: Optional[List[str]] = Field(default=None, max_length=100)
    active: Optional[bool] = None
    password: Optional[str] = Field(default=None, min_length=1, max_length=200)

    @field_validator("assigned_locations")
    @classmethod
    def _location_ids(cls, value):
        if value is None:
            return value
        return _check_location_ids(value)

    @field_validator("email")
    @classmethod
    def _norm_email(cls, value: Optional[str]) -> Optional[str]:
        return value.strip().lower() if value else value

    @field_validator("employee_id")
    @classmethod
    def _norm_emp(cls, value: Optional[str]) -> Optional[str]:
        return value.strip().upper() if value else value

class UserOut(BaseModel):
    # Output model: no input constraints, so legacy rows can always be read.
    model_config = ConfigDict(from_attributes=True)

    id: str
    username: str
    name: str
    full_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    employee_id: Optional[str] = None
    company_name: Optional[str] = None
    department: Optional[str] = None
    designation: Optional[str] = None
    company_responsibility: Optional[str] = None
    work_location: Optional[str] = None
    role: str
    account_status: str = "active"
    assigned_locations: List[str] = Field(default_factory=list)
    active: bool = True
    last_login: Optional[datetime] = None
    must_change_password: bool = False
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

# ── LOCATION SCHEMAS ─────────────────────────────────────────────────
class LocationCreate(StrictModel):
    id: str = Field(pattern=LOCATION_ID_PATTERN)
    name: str = Field(min_length=1, max_length=100)
    type: LOCATION_TYPES
    address: Optional[str] = Field(default=None, max_length=255)
    contact: Optional[str] = Field(default=None, max_length=100)
    active: bool = True

class LocationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    type: str
    address: Optional[str] = None
    contact: Optional[str] = None
    active: bool = True
    created_at: Optional[datetime] = None

# ── PART SCHEMAS (legacy v1) ────────────────────────────────────────
class PartBase(StrictModel):
    part_number: str = Field(min_length=1, max_length=50)
    revision: str = Field(default="A", min_length=1, max_length=20)
    name: str = Field(min_length=1, max_length=150)
    material: str = Field(min_length=1, max_length=100)
    lot: str = Field(min_length=1, max_length=50)
    serial: str = Field(min_length=1, max_length=50)
    quantity: int = Field(1, ge=1, le=QTY_MAX)
    origin_location: str = Field(pattern=SAFE_ID)
    manufactured_on: str = Field(pattern=r"^\d{8}$") # YYYYMMDD
    drawing_url: Optional[str] = Field(default=None, max_length=255)

    @field_validator("drawing_url")
    @classmethod
    def _url(cls, value):
        return _safe_url(value)

class PartCreate(PartBase):
    id: Optional[str] = Field(default=None, pattern=SAFE_ID)

class PartUpdate(StrictModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=150)
    material: Optional[str] = Field(default=None, min_length=1, max_length=100)
    drawing_url: Optional[str] = Field(default=None, max_length=255)
    quality_status: Optional[str] = Field(default=None, pattern=r"^(Pending|Passed|Rejected|Rework)$")
    status: Optional[str] = Field(default=None, max_length=30)
    current_location: Optional[str] = Field(default=None, pattern=SAFE_ID)

    @field_validator("drawing_url")
    @classmethod
    def _url(cls, value):
        return _safe_url(value)

class PartOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    part_number: str
    revision: str
    name: str
    material: str
    lot: str
    serial: str
    quantity: int
    origin_location: str
    manufactured_on: str
    drawing_url: Optional[str] = None
    status: str
    current_location: str
    quality_status: str
    created_by: str
    created_at: datetime
    qr_payload: Optional[str] = None

# ── SCAN EVENT SCHEMAS ───────────────────────────────────────────────
class ScanEventCreate(StrictModel):
    client_event_id: str = Field(pattern=r"^[A-Za-z0-9\-_.]{8,64}$") # UUID for idempotent sync
    qr_payload: Optional[str] = Field(default=None, max_length=512)
    part_id: Optional[str] = Field(default=None, pattern=SAFE_ID)
    action: str = Field(max_length=20)
    location: str = Field(pattern=SAFE_ID)
    gps: Optional[str] = Field(default=None, max_length=100)
    device: str = Field(default="phone", max_length=20, pattern=r"^[A-Za-z]{1,20}$")
    shipment_id: Optional[str] = Field(default=None, pattern=SAFE_ID)
    offline_flag: bool = False
    notes: Optional[str] = Field(default=None, max_length=500)
    destination: Optional[str] = Field(default=None, pattern=SAFE_ID)
    vehicle_number: Optional[str] = Field(default=None, max_length=50)
    driver_name: Optional[str] = Field(default=None, max_length=100)
    driver_phone: Optional[str] = Field(default=None, max_length=30)
    quantity: Optional[int] = Field(default=None, ge=1, le=QTY_MAX)
    condition: Optional[CONDITIONS] = None
    inspection_result: Optional[str] = Field(default=None, max_length=20)

    @field_validator("action")
    @classmethod
    def _action(cls, value):
        normalized = value.title()
        if normalized not in ("Scan", "Dispatch", "Receive", "Inspect"):
            raise ValueError("Action must be one of: Scan, Dispatch, Receive, Inspect")
        return normalized

    @field_validator("device")
    @classmethod
    def _device(cls, value):
        return value.lower()

    @field_validator("inspection_result")
    @classmethod
    def _result(cls, value):
        return _inspection_result(value)

class QrVerifyRequest(StrictModel):
    qr_payload: str = Field(min_length=1, max_length=512)

class ScanEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    client_event_id: str
    part_id: str
    user_id: str
    action: str
    timestamp: datetime
    location: str
    gps: Optional[str] = None
    device: str
    shipment_id: Optional[str] = None
    offline_flag: bool
    signature_verified: bool
    notes: Optional[str] = None

# ── SHIPMENT SCHEMAS (legacy v1) ────────────────────────────────────
class ShipmentItemCreate(StrictModel):
    part_id: str = Field(pattern=SAFE_ID)
    quantity_sent: int = Field(1, ge=1, le=QTY_MAX)

class ShipmentCreate(StrictModel):
    from_location: str = Field(pattern=SAFE_ID)
    to_location: str = Field(pattern=SAFE_ID)
    vehicle_number: Optional[str] = Field(default=None, max_length=50)
    driver_name: Optional[str] = Field(default=None, max_length=100)
    driver_phone: Optional[str] = Field(default=None, max_length=30)
    transporter: Optional[str] = Field(default=None, max_length=100)
    gst_number: Optional[str] = Field(default=None, max_length=50)
    eway_bill_number: Optional[str] = Field(default=None, max_length=50)
    remarks: Optional[str] = Field(default=None, max_length=500)
    part_ids: List[str] = Field(default_factory=list, max_length=LIST_MAX)

class ShipmentItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    part_id: str
    quantity_sent: int
    quantity_received: int
    condition: str

class ShipmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    challan_number: str
    challan_date: datetime
    from_location: str
    to_location: str
    vehicle_number: Optional[str] = None
    driver_name: Optional[str] = None
    driver_phone: Optional[str] = None
    transporter: Optional[str] = None
    gst_number: Optional[str] = None
    eway_bill_number: Optional[str] = None
    status: str
    dispatched_by: Optional[str] = None
    received_by: Optional[str] = None
    challan_pdf_url: Optional[str] = None
    remarks: Optional[str] = None
    created_at: datetime
    items: List[ShipmentItemOut] = Field(default_factory=list)

# ── ALERT SCHEMAS ────────────────────────────────────────────────────
class AlertOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    type: str
    part_id: Optional[str] = None
    shipment_id: Optional[str] = None
    message: str
    severity: str
    raised_at: datetime
    acknowledged_by: Optional[str] = None
    acknowledged_at: Optional[datetime] = None

# ── AUDIT LOG SCHEMA ─────────────────────────────────────────────────
class AuditLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    actor: str
    action: str
    entity: str
    entity_id: Optional[str] = None
    before: Optional[Dict[str, Any]] = None
    after: Optional[Dict[str, Any]] = None
    timestamp: datetime

# ── 13-TABLE ARCHITECTURE SCHEMAS ────────────────────────────────────

# Business Party Schemas
class BusinessPartyBase(StrictModel):
    code: str = Field(min_length=1, max_length=50, pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]{0,49}$")
    name: str = Field(min_length=1, max_length=150)
    type: PARTY_TYPES = "both"
    contact_person: Optional[str] = Field(default=None, max_length=100)
    email: Optional[str] = Field(default=None, max_length=100, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    phone: Optional[str] = Field(default=None, max_length=50)
    address: Optional[str] = Field(default=None, max_length=255)
    gst_number: Optional[str] = Field(default=None, max_length=20, pattern=r"^[A-Za-z0-9]{0,20}$")
    active: bool = True

    @field_validator("email", mode="before")
    @classmethod
    def _blank(cls, value):
        return _blank_to_none(value)

class BusinessPartyCreate(BusinessPartyBase):
    pass

class BusinessPartyUpdate(StrictModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=150)
    type: Optional[PARTY_TYPES] = None
    contact_person: Optional[str] = Field(default=None, max_length=100)
    email: Optional[str] = Field(default=None, max_length=100, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    phone: Optional[str] = Field(default=None, max_length=50)
    address: Optional[str] = Field(default=None, max_length=255)
    gst_number: Optional[str] = Field(default=None, max_length=20, pattern=r"^[A-Za-z0-9]{0,20}$")
    active: Optional[bool] = None

    @field_validator("email", mode="before")
    @classmethod
    def _blank(cls, value):
        return _blank_to_none(value)

class BusinessPartyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    code: str
    name: str
    type: str
    contact_person: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    gst_number: Optional[str] = None
    active: bool = True
    created_at: Optional[datetime] = None

# Part Catalog Schemas
class PartCatalogBase(StrictModel):
    part_number: str = Field(min_length=1, max_length=50)
    name: str = Field(min_length=1, max_length=150)
    revision: str = Field(default="A", min_length=1, max_length=20)
    material: str = Field(min_length=1, max_length=100)
    description: Optional[str] = Field(default=None, max_length=500)
    uom: str = Field(default="Unit", min_length=1, max_length=20)
    drawing_url: Optional[str] = Field(default=None, max_length=255)
    min_stock_level: int = Field(0, ge=0, le=QTY_MAX)

    @field_validator("drawing_url")
    @classmethod
    def _url(cls, value):
        return _safe_url(value)

class PartCatalogCreate(PartCatalogBase):
    pass

class PartCatalogUpdate(StrictModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=150)
    revision: Optional[str] = Field(default=None, min_length=1, max_length=20)
    material: Optional[str] = Field(default=None, min_length=1, max_length=100)
    description: Optional[str] = Field(default=None, max_length=500)
    uom: Optional[str] = Field(default=None, min_length=1, max_length=20)
    drawing_url: Optional[str] = Field(default=None, max_length=255)
    min_stock_level: Optional[int] = Field(default=None, ge=0, le=QTY_MAX)

    @field_validator("drawing_url")
    @classmethod
    def _url(cls, value):
        return _safe_url(value)

class PartCatalogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    part_number: str
    name: str
    revision: str
    material: str
    description: Optional[str] = None
    uom: str
    drawing_url: Optional[str] = None
    min_stock_level: int
    created_at: Optional[datetime] = None
    total_units: int = 0
    in_stock_units: int = 0

# Part Unit Schemas
class PartUnitCreate(StrictModel):
    catalog_id: Optional[str] = Field(default=None, pattern=SAFE_ID)
    serial_number: str = Field(min_length=1, max_length=50)
    lot_number: str = Field(default="LOT-STD", min_length=1, max_length=50)
    current_status: LIFECYCLE_STATUSES = "Available"
    current_location_id: str = Field(pattern=SAFE_ID)
    uid: Optional[str] = Field(default=None, min_length=3, max_length=50) # Permanent UID (generated if omitted)
    part_number: Optional[str] = Field(default=None, max_length=50)
    part_name: Optional[str] = Field(default=None, max_length=150)
    material: Optional[str] = Field(default="Engineering Alloy", max_length=100)
    revision: Optional[str] = Field(default="A", max_length=20)
    description: Optional[str] = Field(default=None, max_length=500)
    client_id: Optional[str] = Field(default=None, pattern=SAFE_ID)
    supplier_id: Optional[str] = Field(default=None, pattern=SAFE_ID)
    purpose: Optional[str] = Field(default=None, max_length=200)
    received_date: Optional[datetime] = None
    quantity: int = Field(1, ge=1, le=QTY_MAX)
    storage_location: Optional[str] = Field(default=None, max_length=100)
    custodian_name: Optional[str] = Field(default=None, max_length=100)
    inward_dc_id: Optional[str] = Field(default=None, pattern=SAFE_ID)
    inward_dc_number: Optional[str] = Field(default=None, max_length=50)
    remarks: Optional[str] = Field(default=None, max_length=500)

    @field_validator("current_status", mode="before")
    @classmethod
    def _status_norm(cls, value):
        return _status(value)

class PartUnitDispatchRequest(StrictModel):
    outward_dc_id: Optional[str] = Field(default=None, pattern=SAFE_ID)
    create_new_dc: bool = True
    destination_party_id: Optional[str] = Field(default=None, pattern=SAFE_ID)
    destination_location_id: Optional[str] = Field(default=None, pattern=SAFE_ID)
    client_id: Optional[str] = Field(default=None, pattern=SAFE_ID)
    dispatch_date: Optional[datetime] = None
    purpose: Optional[str] = Field(default=None, max_length=200)
    quantity: int = Field(1, ge=1, le=QTY_MAX)
    transporter: Optional[str] = Field(default=None, max_length=100)
    vehicle_number: Optional[str] = Field(default=None, max_length=50)
    driver_name: Optional[str] = Field(default=None, max_length=100)
    driver_phone: Optional[str] = Field(default=None, max_length=50)
    eway_bill_number: Optional[str] = Field(default=None, max_length=50)
    remarks: Optional[str] = Field(default=None, max_length=500)
    inward_unit_receipt_id: Optional[str] = Field(default=None, pattern=SAFE_ID)

class PartUnitReturnRequest(StrictModel):
    outward_allocation_id: Optional[str] = Field(default=None, pattern=SAFE_ID)
    inward_dc_id: Optional[str] = Field(default=None, pattern=SAFE_ID)
    return_dc_number: Optional[str] = Field(default=None, max_length=50)
    received_date: Optional[datetime] = None
    quantity_received: int = Field(1, ge=1, le=QTY_MAX)
    condition: CONDITIONS = "OK"
    resulting_status: Optional[LIFECYCLE_STATUSES] = None
    receiving_location_id: Optional[str] = Field(default=None, pattern=SAFE_ID)
    storage_location: Optional[str] = Field(default=None, max_length=100)
    custodian_name: Optional[str] = Field(default=None, max_length=100)
    remarks: Optional[str] = Field(default=None, max_length=500)
    is_exception: bool = False
    exception_reason: Optional[str] = Field(default=None, max_length=500)

    @field_validator("resulting_status", mode="before")
    @classmethod
    def _status_norm(cls, value):
        return _status(value)

class PartUnitLifecycleRequest(StrictModel):
    action: LIFECYCLE_ACTIONS = "status_change"
    new_status: Optional[LIFECYCLE_STATUSES] = None
    inspection_result: Optional[INSPECTION_RESULTS] = None
    condition: Optional[CONDITIONS] = None
    location_id: Optional[str] = Field(default=None, pattern=SAFE_ID)
    storage_location: Optional[str] = Field(default=None, max_length=100)
    custodian_name: Optional[str] = Field(default=None, max_length=100)
    quantity: Optional[int] = Field(default=None, ge=0, le=QTY_MAX)
    purpose: Optional[str] = Field(default=None, max_length=200)
    reason: Optional[str] = Field(default=None, max_length=500)
    notes: Optional[str] = Field(default=None, max_length=500)

    @field_validator("new_status", mode="before")
    @classmethod
    def _status_norm(cls, value):
        return _status(value)

    @field_validator("inspection_result", mode="before")
    @classmethod
    def _result_norm(cls, value):
        return _inspection_result(value)

class PartUnitOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    uid: str
    serial_number: str
    lot_number: str
    current_status: str
    current_location_id: str
    catalog_id: Optional[str] = None
    qr_token: Optional[str] = None
    qr_payload: Optional[str] = None
    quantity: int = 1
    created_by: str
    created_at: datetime

# Inward DC Schemas
class InwardDCItemCreate(StrictModel):
    catalog_id: str = Field(pattern=SAFE_ID)
    expected_quantity: int = Field(1, ge=1, le=QTY_MAX)
    item_purpose: Optional[str] = Field(default=None, max_length=200)
    remarks: Optional[str] = Field(default=None, max_length=500)

class InwardUnitReceiptCreate(StrictModel):
    inward_dc_item_id: int = Field(ge=1)
    part_unit_id: Optional[str] = Field(default=None, pattern=SAFE_ID)
    serial_number: Optional[str] = Field(default=None, max_length=50)
    lot_number: Optional[str] = Field(default=None, max_length=50)
    condition: CONDITIONS = "OK"
    inspection_status: INSPECTION_STATUSES = "Passed"
    inspection_notes: Optional[str] = Field(default=None, max_length=500)

class InwardUnitReceiptOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    inward_dc_item_id: int
    part_unit_id: str
    received_date: datetime
    condition: str
    inspection_status: str
    inspection_notes: Optional[str] = None
    inspected_by: Optional[str] = None
    received_by: str
    is_dispatched: bool
    created_at: datetime

class InwardDCItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    inward_dc_id: str
    catalog_id: str
    expected_quantity: int
    received_quantity: int = 0
    item_purpose: Optional[str] = None
    remarks: Optional[str] = None
    catalog: Optional[PartCatalogOut] = None
    receipts: List[InwardUnitReceiptOut] = Field(default_factory=list)

class InwardDCCreate(StrictModel):
    dc_number: Optional[str] = Field(default=None, pattern=DC_NUMBER)
    client_id: Optional[str] = Field(default=None, pattern=SAFE_ID)
    vendor_id: Optional[str] = Field(default=None, pattern=SAFE_ID)
    vendor_name: Optional[str] = Field(default=None, max_length=150)
    receiving_location_id: str = Field(pattern=SAFE_ID)
    received_date: Optional[datetime] = None
    purpose: Optional[str] = Field(default=None, max_length=200)
    vehicle_number: Optional[str] = Field(default=None, max_length=50)
    driver_name: Optional[str] = Field(default=None, max_length=100)
    transporter: Optional[str] = Field(default=None, max_length=100)
    eway_bill_number: Optional[str] = Field(default=None, max_length=50)
    remarks: Optional[str] = Field(default=None, max_length=500)
    items: List[InwardDCItemCreate] = Field(default_factory=list, max_length=LIST_MAX)

    @field_validator("vendor_name", mode="before")
    @classmethod
    def _clean_vendor_name(cls, value):
        return _normalize_party_name(value, "Supplying vendor")

    @model_validator(mode="after")
    def _require_vendor(self):
        if not self.vendor_id and not self.vendor_name:
            raise ValueError("Supplying vendor is required.")
        return self

class InwardDCOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    dc_number: str
    client_id: Optional[str] = None
    vendor_id: str
    receiving_location_id: str
    received_date: datetime
    purpose: Optional[str] = None
    status: str
    vehicle_number: Optional[str] = None
    driver_name: Optional[str] = None
    transporter: Optional[str] = None
    eway_bill_number: Optional[str] = None
    remarks: Optional[str] = None
    created_by: str
    created_at: datetime
    client: Optional[BusinessPartyOut] = None
    vendor: Optional[BusinessPartyOut] = None
    items: List[InwardDCItemOut] = Field(default_factory=list)

# Outward DC Schemas
class OutwardDCItemCreate(StrictModel):
    catalog_id: str = Field(pattern=SAFE_ID)
    requested_quantity: int = Field(1, ge=1, le=QTY_MAX)
    item_purpose: Optional[str] = Field(default=None, max_length=200)
    remarks: Optional[str] = Field(default=None, max_length=500)

class OutwardUnitAllocationCreate(StrictModel):
    outward_dc_item_id: int = Field(ge=1)
    part_unit_id: str = Field(pattern=SAFE_ID)
    inward_unit_receipt_id: str = Field(pattern=SAFE_ID)

class OutwardUnitAllocationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    outward_dc_item_id: int
    part_unit_id: str
    inward_unit_receipt_id: str
    allocated_date: datetime
    status: str
    allocated_by: str
    created_at: datetime

class OutwardDCItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    outward_dc_id: str
    catalog_id: str
    requested_quantity: int
    allocated_quantity: int = 0
    item_purpose: Optional[str] = None
    remarks: Optional[str] = None
    catalog: Optional[PartCatalogOut] = None
    allocations: List[OutwardUnitAllocationOut] = Field(default_factory=list)

def _normalize_party_name(value, label: str) -> Optional[str]:
    if value is None:
        return None
    cleaned = re.sub(r"\s+", " ", str(value).strip())
    if not cleaned:
        return None
    if len(cleaned) < 2:
        raise ValueError(f"{label} name must be at least 2 characters.")
    if re.search(r"[<>]", cleaned) or any(ord(ch) < 32 for ch in cleaned):
        raise ValueError(f"{label} name contains invalid characters.")
    return cleaned


class OutwardDCCreate(StrictModel):
    dc_number: Optional[str] = Field(default=None, pattern=DC_NUMBER)
    client_id: Optional[str] = Field(default=None, pattern=SAFE_ID)
    vendor_id: Optional[str] = Field(default=None, pattern=SAFE_ID)
    destination_party_name: Optional[str] = Field(default=None, max_length=150)
    from_location_id: Optional[str] = Field(default=None, pattern=SAFE_ID)
    dispatch_date: Optional[datetime] = None
    expected_return_date: Optional[datetime] = None
    purpose: Optional[str] = Field(default=None, max_length=200)
    transporter: Optional[str] = Field(default=None, max_length=100)
    vehicle_number: Optional[str] = Field(default=None, max_length=50)
    driver_name: Optional[str] = Field(default=None, max_length=100)
    driver_phone: Optional[str] = Field(default=None, max_length=50)
    eway_bill_number: Optional[str] = Field(default=None, max_length=50)
    remarks: Optional[str] = Field(default=None, max_length=500)
    items: List[OutwardDCItemCreate] = Field(default_factory=list, max_length=LIST_MAX)

    @field_validator("destination_party_name", mode="before")
    @classmethod
    def _clean_destination_party(cls, value):
        return _normalize_party_name(value, "Destination party")

    @model_validator(mode="after")
    def _require_destination_party(self):
        if not self.vendor_id and not self.destination_party_name:
            raise ValueError("Destination party is required.")
        return self

class OutwardDCOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    dc_number: str
    client_id: Optional[str] = None
    vendor_id: str
    from_location_id: str
    dispatch_date: datetime
    expected_return_date: Optional[datetime] = None
    purpose: Optional[str] = None
    status: str
    transporter: Optional[str] = None
    vehicle_number: Optional[str] = None
    driver_name: Optional[str] = None
    driver_phone: Optional[str] = None
    eway_bill_number: Optional[str] = None
    remarks: Optional[str] = None
    created_by: str
    created_at: datetime
    client: Optional[BusinessPartyOut] = None
    vendor: Optional[BusinessPartyOut] = None
    items: List[OutwardDCItemOut] = Field(default_factory=list)

# Stock Movement Schemas
class StockMovementOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    part_unit_id: str
    movement_type: str
    from_location_id: Optional[str] = None
    to_location_id: Optional[str] = None
    reference_type: Optional[str] = None
    reference_id: Optional[str] = None
    before_status: Optional[str] = None
    after_status: str
    performed_by: str
    timestamp: datetime
    notes: Optional[str] = None

# Attachment Schemas
class AttachmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    entity_type: str
    entity_id: str
    type: str
    url: str
    file_name: Optional[str] = None
    file_size: Optional[int] = None
    uploaded_by: str
    created_at: datetime


# ── SECURITY LOG SCHEMAS (read-only, admin) ──────────────────────────
class SecurityEvent(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    event_type: str
    outcome: str
    user_id: Optional[str] = None
    username: Optional[str] = None
    ip_address: Optional[str] = None
    resource_type: Optional[str] = None
    resource_id: Optional[str] = None
    detail: Optional[str] = None
    timestamp: datetime

class SecurityEventOut(BaseModel):
    total: int
    items: List[SecurityEvent]

class SecurityEventTypeCount(BaseModel):
    event_type: str
    count: int


def _normalize_uid_list(value: Any) -> List[str]:
    if not isinstance(value, list):
        raise ValueError("uids must be a list")
    cleaned: List[str] = []
    seen: set[str] = set()
    for raw in value:
        uid = str(raw).strip() if raw is not None else ""
        if not uid:
            continue
        if len(uid) > 100:
            raise ValueError("UID length exceeds maximum of 100 characters")
        if uid not in seen:
            seen.add(uid)
            cleaned.append(uid)
    if not cleaned:
        raise ValueError("At least one valid UID must be selected")
    if len(cleaned) > 200:
        raise ValueError("At most 200 UIDs can be processed in a single batch")
    return cleaned


class _BulkUidSelectionBase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    uids: List[str] = Field(min_length=1, max_length=250)
    code_type: Literal["QR", "DATAMATRIX"] = "QR"

    @field_validator("uids", mode="before")
    @classmethod
    def _clean_uids(cls, v: Any) -> List[str]:
        return _normalize_uid_list(v)

    @field_validator("code_type", mode="before")
    @classmethod
    def _norm_code_type(cls, v: Any) -> str:
        return str(v or "QR").strip().upper()


class BulkLabelPreviewRequest(_BulkUidSelectionBase):
    pass


class BulkLabelAuditRequest(_BulkUidSelectionBase):
    label_format: Optional[str] = Field(default="a4_grid", max_length=64)
    operation_type: Literal["browser_print", "pdf_download"] = "browser_print"
    reason: Optional[str] = Field(default=None, max_length=255)

    @field_validator("label_format", "reason", mode="before")
    @classmethod
    def _trim_optional(cls, v: Any) -> Optional[str]:
        if v is None:
            return None
        s = str(v).strip()
        return s or None


class BulkLabelSheetPdfRequest(_BulkUidSelectionBase):
    page_size: Literal["A4", "LETTER"] = "A4"
    orientation: Literal["portrait", "landscape"] = "portrait"
    labels_per_row: int = Field(default=3, ge=1, le=6)
    labels_per_col: int = Field(default=8, ge=1, le=14)
    margin_mm: float = Field(default=10.0, ge=4.0, le=25.0)
    gap_mm: float = Field(default=4.0, ge=0.0, le=15.0)
    label_height_mm: Optional[float] = Field(default=None, ge=24.0, le=90.0)
    include_part_number: bool = True
    include_serial_lot: bool = True
    label_format: Optional[str] = Field(default="a4_grid", max_length=64)
    reason: Optional[str] = Field(default=None, max_length=255)

    @field_validator("page_size", mode="before")
    @classmethod
    def _norm_page_size(cls, v: Any) -> str:
        return str(v or "A4").strip().upper()

    @field_validator("orientation", mode="before")
    @classmethod
    def _norm_orientation(cls, v: Any) -> str:
        return str(v or "portrait").strip().lower()

    @field_validator("label_format", "reason", mode="before")
    @classmethod
    def _trim_optional(cls, v: Any) -> Optional[str]:
        if v is None:
            return None
        s = str(v).strip()
        return s or None

