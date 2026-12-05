import enum
import datetime
from sqlalchemy import (
    Column, String, Integer, DateTime, Boolean, ForeignKey, JSON, Index, UniqueConstraint, event
)
from sqlalchemy.orm import relationship
from app.database import Base

# ── ENUMS ─────────────────────────────────────────────────────────────
class UserRole(str, enum.Enum):
    ADMIN = "admin"
    OPERATOR = "operator"
    STAFF = "staff"
    VIEWER = "viewer"

class AccountStatus(str, enum.Enum):
    ACTIVE = "active"
    SUSPENDED = "suspended"

class BusinessPartyType(str, enum.Enum):
    CLIENT = "client"
    VENDOR = "vendor"
    BOTH = "both"

class MovementType(str, enum.Enum):
    INWARD = "INWARD"
    OUTWARD = "OUTWARD"
    TRANSFER = "TRANSFER"
    STATUS_CHANGE = "STATUS_CHANGE"
    INSPECTION = "INSPECTION"
    RETURN = "RETURN"
    ADJUSTMENT = "ADJUSTMENT"
    SCRAP = "SCRAP"

class PartStatus(str, enum.Enum):
    AVAILABLE = "Available"
    REGISTERED = "Registered"
    IN_STOCK = "In Stock"
    DISPATCHED = "Dispatched"
    IN_TRANSIT = "In Transit"
    RECEIVED = "Received"
    INSPECTED = "Inspected"
    UNDER_INSPECTION = "Under Inspection"
    UNDER_REPAIR = "Under Repair"
    QUARANTINED = "Quarantined"
    LOST = "Lost"
    RETIRED = "Retired"
    REJECTED = "Rejected"
    REWORK = "Rework"
    DAMAGED = "Damaged"
    RETURNED = "Returned"

class QualityStatus(str, enum.Enum):
    PENDING = "Pending"
    PASSED = "Passed"
    REJECTED = "Rejected"
    REWORK = "Rework"

class ShipmentStatus(str, enum.Enum):
    CREATED = "Created"
    DISPATCHED = "Dispatched"
    IN_TRANSIT = "In Transit"
    RECEIVED = "Received"
    VERIFIED = "Verified"
    CLOSED = "Closed"

class ItemCondition(str, enum.Enum):
    OK = "OK"
    DAMAGED = "Damaged"
    SHORT = "Short"

class LocationType(str, enum.Enum):
    SUPPLIER = "supplier"
    PLANT = "plant"
    WAREHOUSE = "warehouse"
    CUSTOMER = "customer"
    DEPARTMENT = "department"

# ── 1. USERS ──────────────────────────────────────────────────────────
class User(Base):
    __tablename__ = "users"

    id = Column(String(50), primary_key=True)
    name = Column(String(100), nullable=False)
    full_name = Column(String(120), nullable=True)
    username = Column(String(50), unique=True, index=True, nullable=False)
    email = Column(String(150), unique=True, index=True, nullable=True)
    phone = Column(String(40), nullable=True)
    employee_id = Column(String(60), unique=True, index=True, nullable=True)
    company_name = Column(String(150), nullable=True)
    department = Column(String(100), nullable=True)
    designation = Column(String(100), nullable=True)
    company_responsibility = Column(String(200), nullable=True)
    work_location = Column(String(150), nullable=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(20), nullable=False, default=UserRole.OPERATOR.value)
    account_status = Column(String(20), nullable=False, default=AccountStatus.ACTIVE.value, server_default="active", index=True)
    assigned_locations = Column(JSON, default=list) # e.g. ["PLANT-1", "WH-CENTRAL"]
    active = Column(Boolean, default=True)
    last_login = Column(DateTime, nullable=True)
    # Session security: tokens carry the version they were issued under; bumping this value
    # invalidates every existing session for the account (password change, role change, ...).
    token_version = Column(Integer, nullable=False, default=0, server_default="0")
    must_change_password = Column(Boolean, nullable=False, default=False, server_default="false")
    password_changed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow, nullable=True)

# ── 2. BUSINESS PARTIES (CLIENTS / VENDORS / BOTH) ───────────────────
class BusinessParty(Base):
    __tablename__ = "business_parties"

    id = Column(String(50), primary_key=True) # e.g. BP-001, CUST-AUTO
    code = Column(String(50), unique=True, index=True, nullable=False)
    name = Column(String(150), nullable=False)
    type = Column(String(20), nullable=False, default=BusinessPartyType.BOTH.value) # client, vendor, both
    contact_person = Column(String(100), nullable=True)
    email = Column(String(100), nullable=True)
    phone = Column(String(50), nullable=True)
    address = Column(String(255), nullable=True)
    gst_number = Column(String(50), nullable=True)
    active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

# ── 3. PART CATALOG (MASTER PART TYPE DEFINITION) ─────────────────────
class PartCatalog(Base):
    __tablename__ = "part_catalog"

    id = Column(String(50), primary_key=True) # e.g. CAT-SH-4521 or SH-4521
    part_number = Column(String(50), unique=True, index=True, nullable=False)
    name = Column(String(150), nullable=False)
    revision = Column(String(20), default="A")
    material = Column(String(100), nullable=False)
    description = Column(String(500), nullable=True)
    uom = Column(String(20), default="Unit")
    drawing_url = Column(String(255), nullable=True)
    min_stock_level = Column(Integer, default=0)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    units = relationship("PartUnit", back_populates="catalog")

# ── 4. PART UNITS (SERIALIZED INDIVIDUAL PHYSICAL PARTS WITH PERMANENT UID) ──
class PartUnit(Base):
    __tablename__ = "part_units"

    id = Column(String(50), primary_key=True, index=True) # Permanent UID, e.g. PRT-2026-000001
    uid = Column(String(50), unique=True, index=True, nullable=False)
    catalog_id = Column(String(50), ForeignKey("part_catalog.id"), nullable=False, index=True)
    serial_number = Column(String(50), nullable=False, index=True)
    lot_number = Column(String(50), nullable=False, index=True)
    description = Column(String(500), nullable=True)
    client_id = Column(String(50), ForeignKey("business_parties.id"), nullable=True, index=True)
    supplier_id = Column(String(50), ForeignKey("business_parties.id"), nullable=True, index=True)
    purpose = Column(String(200), nullable=True)
    received_date = Column(DateTime, nullable=True)
    quantity = Column(Integer, default=1, nullable=False)
    current_status = Column(String(30), nullable=False, default=PartStatus.AVAILABLE.value, index=True)
    current_location_id = Column(String(50), ForeignKey("locations.id"), nullable=False, index=True)
    storage_location = Column(String(100), nullable=True) # Bin / Rack / Bay inside facility
    custodian_id = Column(String(50), ForeignKey("users.id"), nullable=True)
    custodian_name = Column(String(100), nullable=True)
    qr_token = Column(String(120), unique=True, index=True, nullable=True)
    qr_payload = Column(String(500), nullable=True)
    qr_generated_at = Column(DateTime, nullable=True)
    qr_version = Column(String(10), default="PT2", nullable=True)
    created_by = Column(String(50), ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)

    catalog = relationship("PartCatalog", back_populates="units")
    location = relationship("Location", foreign_keys=[current_location_id])
    client = relationship("BusinessParty", foreign_keys=[client_id])
    supplier = relationship("BusinessParty", foreign_keys=[supplier_id])
    creator = relationship("User", foreign_keys=[created_by])
    custodian = relationship("User", foreign_keys=[custodian_id])
    receipts = relationship("InwardUnitReceipt", back_populates="part_unit", order_by="desc(InwardUnitReceipt.created_at)")
    allocations = relationship("OutwardUnitAllocation", back_populates="part_unit", order_by="desc(OutwardUnitAllocation.created_at)")
    movements = relationship("StockMovement", back_populates="part_unit", order_by="desc(StockMovement.timestamp)")
    label_history = relationship("LabelPrintHistory", back_populates="part_unit", order_by="desc(LabelPrintHistory.printed_at)")

class LabelPrintHistory(Base):
    __tablename__ = "label_print_history"

    id = Column(Integer, primary_key=True, autoincrement=True)
    part_unit_id = Column(String(50), ForeignKey("part_units.id"), nullable=False, index=True)
    printed_by = Column(String(50), ForeignKey("users.id"), nullable=False)
    printed_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False, index=True)
    copy_type = Column(String(20), default="Initial", nullable=False) # Initial | Reprint
    code_type = Column(String(20), default="QR", nullable=False) # QR | DataMatrix
    format = Column(String(30), default="50x30mm", nullable=False)
    reason = Column(String(200), nullable=True)

    part_unit = relationship("PartUnit", back_populates="label_history")
    printer = relationship("User", foreign_keys=[printed_by])

# ── 5. LOCATIONS ──────────────────────────────────────────────────────
class Location(Base):
    __tablename__ = "locations"

    id = Column(String(50), primary_key=True) # e.g. "PLANT-1"
    name = Column(String(100), nullable=False)
    type = Column(String(30), nullable=False) # supplier|plant|warehouse|customer|department
    address = Column(String(255), nullable=True)
    contact = Column(String(100), nullable=True)
    active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

# ── 6. INWARD DCS (INWARD DELIVERY CHALLANS) ──────────────────────────
class InwardDC(Base):
    __tablename__ = "inward_dcs"

    id = Column(String(50), primary_key=True) # e.g. IN-DC-2026-0001
    dc_number = Column(String(50), unique=True, index=True, nullable=False) # e.g. IN/2026-27/0001
    client_id = Column(String(50), ForeignKey("business_parties.id"), nullable=True) # Client reference
    vendor_id = Column(String(50), ForeignKey("business_parties.id"), nullable=False) # Supplying vendor
    receiving_location_id = Column(String(50), ForeignKey("locations.id"), nullable=False)
    received_date = Column(DateTime, default=datetime.datetime.utcnow)
    purpose = Column(String(200), nullable=True) # Overall purpose
    status = Column(String(30), default="Completed", index=True) # Draft, Partial, Completed, Cancelled
    vehicle_number = Column(String(50), nullable=True)
    driver_name = Column(String(100), nullable=True)
    transporter = Column(String(100), nullable=True)
    eway_bill_number = Column(String(50), nullable=True)
    remarks = Column(String(500), nullable=True)
    created_by = Column(String(50), ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    client = relationship("BusinessParty", foreign_keys=[client_id])
    vendor = relationship("BusinessParty", foreign_keys=[vendor_id])
    receiving_location = relationship("Location")
    creator = relationship("User")
    items = relationship("InwardDCItem", back_populates="inward_dc", cascade="all, delete-orphan")

# ── 7. INWARD DC ITEMS ────────────────────────────────────────────────
class InwardDCItem(Base):
    __tablename__ = "inward_dc_items"

    id = Column(Integer, primary_key=True, autoincrement=True)
    inward_dc_id = Column(String(50), ForeignKey("inward_dcs.id"), nullable=False, index=True)
    catalog_id = Column(String(50), ForeignKey("part_catalog.id"), nullable=False)
    expected_quantity = Column(Integer, default=1, nullable=False)
    item_purpose = Column(String(200), nullable=True) # Item-level purpose
    remarks = Column(String(500), nullable=True)

    inward_dc = relationship("InwardDC", back_populates="items")
    catalog = relationship("PartCatalog")
    receipts = relationship("InwardUnitReceipt", back_populates="dc_item", cascade="all, delete-orphan")

# ── 8. INWARD UNIT RECEIPTS ───────────────────────────────────────────
class InwardUnitReceipt(Base):
    __tablename__ = "inward_unit_receipts"

    id = Column(String(50), primary_key=True) # e.g. REC-2026-000001
    inward_dc_item_id = Column(Integer, ForeignKey("inward_dc_items.id"), nullable=False, index=True)
    part_unit_id = Column(String(50), ForeignKey("part_units.id"), nullable=False, index=True)
    received_date = Column(DateTime, default=datetime.datetime.utcnow)
    quantity_received = Column(Integer, default=1, nullable=False)
    condition = Column(String(30), default=ItemCondition.OK.value) # OK, Damaged, Short
    inspection_status = Column(String(30), default=QualityStatus.PASSED.value) # Pending, Passed, Rejected, Rework
    inspection_notes = Column(String(500), nullable=True)
    inspected_by = Column(String(50), ForeignKey("users.id"), nullable=True)
    received_by = Column(String(50), ForeignKey("users.id"), nullable=False)
    is_dispatched = Column(Boolean, default=False, nullable=False) # A particular inward receipt must not be dispatched more than once!
    outward_allocation_id = Column(String(50), ForeignKey("outward_unit_allocations.id"), nullable=True, index=True) # Link returns to original dispatch
    from_location_id = Column(String(50), ForeignKey("locations.id"), nullable=True)
    remarks = Column(String(500), nullable=True)
    is_exception = Column(Boolean, default=False, nullable=False)
    exception_reason = Column(String(500), nullable=True)
    exception_approved_by = Column(String(50), ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    dc_item = relationship("InwardDCItem", back_populates="receipts")
    part_unit = relationship("PartUnit", back_populates="receipts")
    receiver = relationship("User", foreign_keys=[received_by])
    inspector = relationship("User", foreign_keys=[inspected_by])
    exception_approver = relationship("User", foreign_keys=[exception_approved_by])
    outward_allocation = relationship("OutwardUnitAllocation", foreign_keys=[outward_allocation_id])
    from_location = relationship("Location", foreign_keys=[from_location_id])

# ── 9. OUTWARD DCS (OUTWARD DELIVERY CHALLANS) ─────────────────────────
class OutwardDC(Base):
    __tablename__ = "outward_dcs"

    id = Column(String(50), primary_key=True) # e.g. OUT-DC-2026-0001
    dc_number = Column(String(50), unique=True, index=True, nullable=False) # e.g. OUT/2026-27/0001
    client_id = Column(String(50), ForeignKey("business_parties.id"), nullable=True) # Client reference
    vendor_id = Column(String(50), ForeignKey("business_parties.id"), nullable=False) # Destination vendor/client
    from_location_id = Column(String(50), ForeignKey("locations.id"), nullable=False)
    dispatch_date = Column(DateTime, default=datetime.datetime.utcnow)
    expected_return_date = Column(DateTime, nullable=True)
    purpose = Column(String(200), nullable=True) # Overall purpose
    status = Column(String(30), default="Dispatched", index=True) # Draft, Dispatched, In Transit, Delivered, Cancelled
    transporter = Column(String(100), nullable=True)
    vehicle_number = Column(String(50), nullable=True)
    driver_name = Column(String(100), nullable=True)
    driver_phone = Column(String(50), nullable=True)
    eway_bill_number = Column(String(50), nullable=True)
    remarks = Column(String(500), nullable=True)
    created_by = Column(String(50), ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    client = relationship("BusinessParty", foreign_keys=[client_id])
    vendor = relationship("BusinessParty", foreign_keys=[vendor_id])
    from_location = relationship("Location")
    creator = relationship("User")
    items = relationship("OutwardDCItem", back_populates="outward_dc", cascade="all, delete-orphan")

# ── 10. OUTWARD DC ITEMS ──────────────────────────────────────────────
class OutwardDCItem(Base):
    __tablename__ = "outward_dc_items"

    id = Column(Integer, primary_key=True, autoincrement=True)
    outward_dc_id = Column(String(50), ForeignKey("outward_dcs.id"), nullable=False, index=True)
    catalog_id = Column(String(50), ForeignKey("part_catalog.id"), nullable=False)
    requested_quantity = Column(Integer, default=1, nullable=False)
    item_purpose = Column(String(200), nullable=True) # Item-level purpose
    remarks = Column(String(500), nullable=True)

    outward_dc = relationship("OutwardDC", back_populates="items")
    catalog = relationship("PartCatalog")
    allocations = relationship("OutwardUnitAllocation", back_populates="dc_item", cascade="all, delete-orphan")

# ── 11. OUTWARD UNIT ALLOCATIONS ──────────────────────────────────────
class OutwardUnitAllocation(Base):
    __tablename__ = "outward_unit_allocations"

    id = Column(String(50), primary_key=True) # e.g. ALC-2026-000001
    outward_dc_item_id = Column(Integer, ForeignKey("outward_dc_items.id"), nullable=False, index=True)
    part_unit_id = Column(String(50), ForeignKey("part_units.id"), nullable=False, index=True)
    inward_unit_receipt_id = Column(String(50), ForeignKey("inward_unit_receipts.id"), nullable=False, index=True)
    allocated_date = Column(DateTime, default=datetime.datetime.utcnow)
    quantity_dispatched = Column(Integer, default=1, nullable=False)
    quantity_returned = Column(Integer, default=0, nullable=False)
    purpose = Column(String(200), nullable=True)
    destination_party_id = Column(String(50), ForeignKey("business_parties.id"), nullable=True)
    destination_location_id = Column(String(50), ForeignKey("locations.id"), nullable=True)
    remarks = Column(String(500), nullable=True)
    status = Column(String(30), default="Dispatched") # Allocated, Dispatched, Partially Returned, Returned, Delivered, Cancelled
    allocated_by = Column(String(50), ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    dc_item = relationship("OutwardDCItem", back_populates="allocations")
    part_unit = relationship("PartUnit", back_populates="allocations")
    inward_receipt = relationship("InwardUnitReceipt", foreign_keys=[inward_unit_receipt_id])
    allocator = relationship("User", foreign_keys=[allocated_by])
    destination_party = relationship("BusinessParty", foreign_keys=[destination_party_id])
    destination_location = relationship("Location", foreign_keys=[destination_location_id])

# ── 12. ATTACHMENTS (MULTI-PICTURE & DOCUMENT VAULT) ─────────────────
class Attachment(Base):
    __tablename__ = "attachments"

    id = Column(String(50), primary_key=True)
    part_id = Column(String(50), ForeignKey("parts.id", ondelete="SET NULL"), nullable=True, index=True)
    shipment_id = Column(String(50), ForeignKey("shipments.id", ondelete="SET NULL"), nullable=True, index=True)
    entity_type = Column(String(50), nullable=False, default="part_unit", index=True) # inward_dc, outward_dc, part_unit, part_catalog
    entity_id = Column(String(50), nullable=False, index=True)
    type = Column(String(30), nullable=False) # photo|certificate|challan|drawing
    url = Column(String(255), nullable=False)
    file_name = Column(String(150), nullable=True)
    file_size = Column(Integer, nullable=True)
    uploaded_by = Column(String(50), ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    part = relationship("Part", back_populates="attachments")

# ── 13. STOCK MOVEMENTS (AUDITABLE LEDGER - STRICTLY APPEND-ONLY) ─────
class StockMovement(Base):
    """APPEND-ONLY TABLE. Updates and Deletions are forbidden."""
    __tablename__ = "stock_movements"

    id = Column(Integer, primary_key=True, autoincrement=True)
    part_unit_id = Column(String(50), ForeignKey("part_units.id"), nullable=False, index=True)
    movement_type = Column(String(30), nullable=False) # INWARD, OUTWARD, TRANSFER, STATUS_CHANGE, INSPECTION, RETURN, ADJUSTMENT
    from_location_id = Column(String(50), ForeignKey("locations.id"), nullable=True)
    to_location_id = Column(String(50), ForeignKey("locations.id"), nullable=True)
    source_location_text = Column(String(150), nullable=True)
    destination_location_text = Column(String(150), nullable=True)
    reference_type = Column(String(30), nullable=True) # inward_dc, outward_dc, inspection, manual, label, return
    reference_id = Column(String(50), nullable=True)
    inward_dc_id = Column(String(50), ForeignKey("inward_dcs.id"), nullable=True)
    outward_dc_id = Column(String(50), ForeignKey("outward_dcs.id"), nullable=True)
    receipt_id = Column(String(50), ForeignKey("inward_unit_receipts.id"), nullable=True)
    allocation_id = Column(String(50), ForeignKey("outward_unit_allocations.id"), nullable=True)
    purpose = Column(String(200), nullable=True)
    quantity = Column(Integer, default=1, nullable=False)
    condition = Column(String(30), nullable=True)
    is_adjustment = Column(Boolean, default=False, nullable=False)
    adjustment_reason = Column(String(300), nullable=True)
    before_status = Column(String(30), nullable=True)
    after_status = Column(String(30), nullable=False)
    performed_by = Column(String(50), ForeignKey("users.id"), nullable=False)
    timestamp = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    notes = Column(String(500), nullable=True)

    part_unit = relationship("PartUnit", back_populates="movements")
    from_location = relationship("Location", foreign_keys=[from_location_id])
    to_location = relationship("Location", foreign_keys=[to_location_id])
    inward_dc = relationship("InwardDC", foreign_keys=[inward_dc_id])
    outward_dc = relationship("OutwardDC", foreign_keys=[outward_dc_id])
    receipt = relationship("InwardUnitReceipt", foreign_keys=[receipt_id])
    allocation = relationship("OutwardUnitAllocation", foreign_keys=[allocation_id])
    performer = relationship("User", foreign_keys=[performed_by])

# ── COMPATIBILITY MODELS (PARTS, SHIPMENTS, SCAN_EVENTS, ALERTS, AUDIT_LOG) ──
class Part(Base):
    __tablename__ = "parts"

    id = Column(String(50), primary_key=True, index=True) # PRT-YYYY-XXXXXX
    part_number = Column(String(50), nullable=False, index=True)
    revision = Column(String(20), default="A")
    name = Column(String(150), nullable=False)
    material = Column(String(100), nullable=False)
    lot = Column(String(50), nullable=False, index=True)
    serial = Column(String(50), nullable=False, index=True)
    quantity = Column(Integer, default=1)
    origin_location = Column(String(50), ForeignKey("locations.id"), nullable=False)
    manufactured_on = Column(String(20), nullable=False) # YYYYMMDD
    status = Column(String(30), nullable=False, default=PartStatus.REGISTERED.value, index=True)
    current_location = Column(String(50), ForeignKey("locations.id"), nullable=False, index=True)
    quality_status = Column(String(30), nullable=False, default=QualityStatus.PENDING.value)
    drawing_url = Column(String(255), nullable=True)
    created_by = Column(String(50), ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    
    scan_events = relationship("ScanEvent", back_populates="part", order_by="desc(ScanEvent.timestamp)")
    attachments = relationship("Attachment", back_populates="part")

class Shipment(Base):
    __tablename__ = "shipments"

    id = Column(String(50), primary_key=True)
    challan_number = Column(String(50), unique=True, index=True, nullable=False)
    challan_date = Column(DateTime, default=datetime.datetime.utcnow)
    from_location = Column(String(50), ForeignKey("locations.id"), nullable=False)
    to_location = Column(String(50), ForeignKey("locations.id"), nullable=False)
    vehicle_number = Column(String(50), nullable=True)
    driver_name = Column(String(100), nullable=True)
    driver_phone = Column(String(30), nullable=True)
    transporter = Column(String(100), nullable=True)
    gst_number = Column(String(50), nullable=True)
    eway_bill_number = Column(String(50), nullable=True)
    status = Column(String(30), nullable=False, default=ShipmentStatus.CREATED.value, index=True)
    dispatched_by = Column(String(50), ForeignKey("users.id"), nullable=True)
    received_by = Column(String(50), ForeignKey("users.id"), nullable=True)
    challan_pdf_url = Column(String(255), nullable=True)
    remarks = Column(String(500), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    items = relationship("ShipmentItem", back_populates="shipment", cascade="all, delete-orphan")

class ShipmentItem(Base):
    __tablename__ = "shipment_items"

    id = Column(Integer, primary_key=True, autoincrement=True)
    shipment_id = Column(String(50), ForeignKey("shipments.id"), nullable=False, index=True)
    part_id = Column(String(50), ForeignKey("parts.id"), nullable=False, index=True)
    quantity_sent = Column(Integer, default=1)
    quantity_received = Column(Integer, default=0)
    condition = Column(String(30), default=ItemCondition.OK.value)

    shipment = relationship("Shipment", back_populates="items")
    part = relationship("Part")

class ScanEvent(Base):
    """APPEND-ONLY TABLE. Updates and Deletions are forbidden."""
    __tablename__ = "scan_events"

    id = Column(Integer, primary_key=True, autoincrement=True)
    client_event_id = Column(String(50), unique=True, index=True, nullable=False)
    part_id = Column(String(50), ForeignKey("parts.id"), nullable=False, index=True)
    user_id = Column(String(50), ForeignKey("users.id"), nullable=False)
    action = Column(String(30), nullable=False)
    timestamp = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    location = Column(String(50), ForeignKey("locations.id"), nullable=False)
    gps = Column(String(100), nullable=True)
    device = Column(String(20), default="phone")
    shipment_id = Column(String(50), ForeignKey("shipments.id"), nullable=True)
    offline_flag = Column(Boolean, default=False)
    signature_verified = Column(Boolean, default=True)
    notes = Column(String(500), nullable=True)

    part = relationship("Part", back_populates="scan_events")
    user = relationship("User")

class Alert(Base):
    __tablename__ = "alerts"

    id = Column(String(50), primary_key=True)
    type = Column(String(50), nullable=False, index=True)
    part_id = Column(String(50), ForeignKey("parts.id", ondelete="SET NULL"), nullable=True, index=True)
    part_unit_id = Column(String(50), ForeignKey("part_units.id", ondelete="SET NULL"), nullable=True, index=True)
    shipment_id = Column(String(50), ForeignKey("shipments.id", ondelete="SET NULL"), nullable=True, index=True)
    message = Column(String(500), nullable=False)
    severity = Column(String(20), default="warning")
    raised_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    acknowledged_by = Column(String(50), ForeignKey("users.id"), nullable=True)
    acknowledged_at = Column(DateTime, nullable=True)

class AuditLog(Base):
    """APPEND-ONLY TABLE. Updates and Deletions are forbidden."""
    __tablename__ = "audit_log"

    id = Column(Integer, primary_key=True, autoincrement=True)
    actor = Column(String(50), nullable=False)
    action = Column(String(50), nullable=False)
    entity = Column(String(50), nullable=False)
    entity_id = Column(String(50), nullable=True)
    before = Column(JSON, nullable=True)
    after = Column(JSON, nullable=True)
    timestamp = Column(DateTime, default=datetime.datetime.utcnow, index=True)

class SystemSetting(Base):
    __tablename__ = "system_settings"

    key = Column(String(50), primary_key=True)
    value = Column(JSON, nullable=False)
    description = Column(String(255), nullable=True)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow)


# ── SECURITY TABLES ──────────────────────────────────────────────────
class SecurityLog(Base):
    """APPEND-ONLY TABLE. Updates and Deletions are forbidden."""
    __tablename__ = "security_log"
    __table_args__ = (
        Index("ix_security_log_lookup", "event_type", "username", "timestamp"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    event_type = Column(String(50), nullable=False, index=True)
    outcome = Column(String(20), nullable=False) # success | failure | denied
    user_id = Column(String(50), nullable=True, index=True)
    username = Column(String(100), nullable=True)
    ip_address = Column(String(64), nullable=True, index=True)
    resource_type = Column(String(50), nullable=True) # HTTP method for API events, or entity name
    resource_id = Column(String(200), nullable=True) # request path, or entity id
    detail = Column(String(500), nullable=True)
    timestamp = Column(DateTime, default=datetime.datetime.utcnow, index=True)

class PasswordReset(Base):
    __tablename__ = "password_resets"

    id = Column(String(50), primary_key=True)
    user_id = Column(String(50), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = Column(String(64), unique=True, index=True, nullable=False) # SHA-256 of the one-time token
    requested_by = Column(String(50), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    purpose = Column(String(20), nullable=False, default="admin_reset") # admin_reset | self_request
    expires_at = Column(DateTime, nullable=False)
    used_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

class RevokedToken(Base):
    """Individual access tokens revoked by logout; expired rows are safe to prune."""
    __tablename__ = "revoked_tokens"

    jti = Column(String(64), primary_key=True)
    user_id = Column(String(50), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    expires_at = Column(DateTime, nullable=False, index=True)
    revoked_at = Column(DateTime, default=datetime.datetime.utcnow)


class UserActivityLog(Base):
    """APPEND-ONLY TABLE. User operational & authentication activity trail."""
    __tablename__ = "user_activity_logs"
    __table_args__ = (
        Index("ix_user_activity_lookup", "user_id", "module", "created_at"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(String(50), nullable=True, index=True)
    action = Column(String(80), nullable=False, index=True)
    module = Column(String(80), nullable=False, index=True)
    record_id = Column(String(100), nullable=True)
    detail = Column(String(500), nullable=True)
    ip_address = Column(String(64), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)

    user = relationship(
        "User",
        primaryjoin="UserActivityLog.user_id == User.id",
        foreign_keys="[UserActivityLog.user_id]",
        viewonly=True,
    )


class RolePermission(Base):
    """Maintainable RBAC role-to-permission mapping."""
    __tablename__ = "role_permissions"
    __table_args__ = (
        UniqueConstraint("role", "permission", name="uq_role_permission"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    role = Column(String(20), nullable=False, index=True)
    permission = Column(String(100), nullable=False)
    description = Column(String(255), nullable=True)

# ── ORM EVENT LISTENERS ENFORCING APPEND-ONLY RULES ───────────────────
@event.listens_for(ScanEvent, "before_update")
def block_scanevent_update(mapper, connection, target):
    raise PermissionError("Table 'scan_events' is strictly append-only. UPDATE operations are forbidden.")

@event.listens_for(ScanEvent, "before_delete")
def block_scanevent_delete(mapper, connection, target):
    raise PermissionError("Table 'scan_events' is strictly append-only. DELETE operations are forbidden.")

@event.listens_for(AuditLog, "before_update")
def block_auditlog_update(mapper, connection, target):
    raise PermissionError("Table 'audit_log' is strictly append-only. UPDATE operations are forbidden.")

@event.listens_for(AuditLog, "before_delete")
def block_auditlog_delete(mapper, connection, target):
    raise PermissionError("Table 'audit_log' is strictly append-only. DELETE operations are forbidden.")

@event.listens_for(StockMovement, "before_update")
def block_stockmovement_update(mapper, connection, target):
    raise PermissionError("Table 'stock_movements' is strictly append-only. UPDATE operations are forbidden.")

@event.listens_for(StockMovement, "before_delete")
def block_stockmovement_delete(mapper, connection, target):
    raise PermissionError("Table 'stock_movements' is strictly append-only. DELETE operations are forbidden.")

@event.listens_for(SecurityLog, "before_update")
def block_securitylog_update(mapper, connection, target):
    raise PermissionError("Table 'security_log' is strictly append-only. UPDATE operations are forbidden.")

@event.listens_for(SecurityLog, "before_delete")
def block_securitylog_delete(mapper, connection, target):
    raise PermissionError("Table 'security_log' is strictly append-only. DELETE operations are forbidden.")

@event.listens_for(UserActivityLog, "before_update")
def block_user_activity_update(mapper, connection, target):
    raise PermissionError("Table 'user_activity_logs' is strictly append-only. UPDATE operations are forbidden.")

@event.listens_for(UserActivityLog, "before_delete")
def block_user_activity_delete(mapper, connection, target):
    raise PermissionError("Table 'user_activity_logs' is strictly append-only. DELETE operations are forbidden.")
