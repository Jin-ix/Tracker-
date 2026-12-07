import uuid
import datetime
from fastapi import APIRouter, Depends, HTTPException, Request, status, Query, Response
from sqlalchemy import func, or_, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload
from typing import List, Optional, Dict, Any
from app.database import get_db
from app.models import (
    PartUnit, PartCatalog, Location, User, BusinessParty, InwardUnitReceipt,
    InwardDCItem, InwardDC, OutwardUnitAllocation, OutwardDCItem, OutwardDC,
    StockMovement, Attachment, LabelPrintHistory, Alert, PartStatus
)
from app.schemas import (
    PartUnitCreate, PartUnitOut, PartUnitDispatchRequest,
    PartUnitReturnRequest, PartUnitLifecycleRequest,
    BulkLabelPreviewRequest, BulkLabelAuditRequest, BulkLabelSheetPdfRequest,
)
from app.rbac import get_current_user, require_admin, require_staff_or_admin, check_location_permission, can_read_record, scope_to_user_locations
from app.audit import log_audit
from app.config import settings
from app.qr_payload import generate_qr_token, build_secure_qr_payload
from app.pdf_generator import (
    generate_single_label_pdf, generate_qr_image_bytes,
    generate_qr_data_url, generate_label_sheet_pdf,
)
from app.realtime import manager
from app.security.ids import clean_search, normalize_uid, safe_filename_part
from app.security.logging import (
    EVENT_DISPATCH, EVENT_QR_LOOKUP_FAILED, EVENT_RETURN, EVENT_SCAN_RECORDED, log_security_event,
)
from app.security.rate_limit import rate_limit

router = APIRouter(prefix="/part-units", tags=["part-units"])

VALID_LIFECYCLE_STATUSES = {
    "Available", "In Stock", "Dispatched", "In Transit", "Received",
    "Under Inspection", "Under Repair", "Quarantined", "Lost", "Retired",
    "Rejected", "Rework", "Damaged", "Returned", "Inspected", "Registered"
}
DISPATCH_ELIGIBLE_STATUSES = {"Available", "In Stock", "Received", "Inspected", "Registered"}
VALID_MOVEMENT_TYPES = {"INWARD", "OUTWARD", "TRANSFER", "STATUS_CHANGE", "INSPECTION", "RETURN", "ADJUSTMENT", "SCRAP"}


def _new_id(prefix: str) -> str:
    return f"{prefix}-{datetime.datetime.utcnow().strftime('%y%m%d%H%M%S')}-{uuid.uuid4().hex[:6].upper()}"


# Fixed lock id used to serialise UID allocation across concurrent requests on PostgreSQL.
_UID_LOCK_ID = 42712026


def generate_uid(db: Session) -> str:
    """Allocate the next sequential UID.

    On PostgreSQL an advisory transaction lock serialises concurrent allocations, so two
    requests can never compute the same next number. The database unique constraint on
    ``part_units.uid`` remains the final guarantee on every database engine.
    """
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(:lock_id)"), {"lock_id": _UID_LOCK_ID})
    current_year = datetime.datetime.utcnow().year
    prefix = f"PRT-{current_year}-"
    latest = (
        db.query(PartUnit)
        .filter(PartUnit.uid.like(f"{prefix}%"))
        .order_by(PartUnit.uid.desc())
        .first()
    )
    if latest:
        try:
            seq = int(latest.uid.split("-")[-1]) + 1
        except Exception:
            seq = 1
    else:
        seq = 1
    # Ensure non-collision
    while db.query(PartUnit).filter((PartUnit.uid == f"{prefix}{seq:06d}") | (PartUnit.id == f"{prefix}{seq:06d}")).first():
        seq += 1
    return f"{prefix}{seq:06d}"


def _get_scoped_unit(db: Session, user: User, identifier: str, allow_token: bool = False, hide: bool = True) -> PartUnit:
    """Fetch a unit by UID/id (or QR token) and enforce the caller's facility scope.

    For reads (``hide=True``) a unit outside a staff member's assigned facilities is reported
    as not found, so the answer does not reveal that the record exists. For mutations the
    caller gets an explicit authorization error instead.
    """
    from app.security.ids import is_safe_id

    if not is_safe_id(identifier):
        raise HTTPException(status_code=422, detail="Invalid part identifier.")
    filters = [(PartUnit.uid == identifier), (PartUnit.id == identifier)]
    if allow_token:
        filters.append(PartUnit.qr_token == identifier)
    unit = db.query(PartUnit).filter(or_(*filters)).first()
    if not unit:
        log_security_event(EVENT_QR_LOOKUP_FAILED, "failure", user=user, detail="unknown part identifier")
        raise HTTPException(status_code=404, detail=f"No mechanical part unit found for UID: {identifier[:50]}")
    if not can_read_record(user, unit.current_location_id):
        if hide:
            raise HTTPException(status_code=404, detail=f"No mechanical part unit found for UID: {identifier[:50]}")
        raise HTTPException(
            status_code=403,
            detail="You are not authorized to operate on this part unit at another facility.",
        )
    return unit


def _ensure_default_party(db: Session) -> str:
    """Finds an active BusinessParty when auto-creating internal DCs if user omitted one."""
    party = db.query(BusinessParty).filter(BusinessParty.active == True).first()
    if party:
        return party.id
    party_id = "BP-INTERNAL"
    existing = db.query(BusinessParty).filter(BusinessParty.id == party_id).first()
    if existing:
        return existing.id
    internal = BusinessParty(
        id=party_id,
        code="INT-OPS",
        name="Internal Operations / Facility Stock",
        type="both",
        active=True,
        created_at=datetime.datetime.utcnow(),
    )
    db.add(internal)
    db.flush()
    return internal.id


def _record_label_print(
    db: Session,
    unit: PartUnit,
    user: User,
    code_type: str = "QR",
    label_format: str = "50x30mm",
    reason: Optional[str] = None,
) -> LabelPrintHistory:
    prior_count = db.query(LabelPrintHistory).filter(LabelPrintHistory.part_unit_id == unit.id).count()
    copy_type = "Initial" if prior_count == 0 else "Reprint"
    entry = LabelPrintHistory(
        part_unit_id=unit.id,
        printed_by=user.id,
        printed_at=datetime.datetime.utcnow(),
        copy_type=copy_type,
        code_type=code_type.upper(),
        format=label_format,
        reason=reason,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    log_audit(
        db,
        user.id,
        f"PRINT_LABEL_{copy_type.upper()}",
        "PartUnit",
        unit.uid,
        after={"copy_type": copy_type, "code_type": code_type, "format": label_format, "reason": reason},
    )
    return entry


@router.get("", response_model=List[Dict[str, Any]])
def list_part_units(
    catalog_id: Optional[str] = Query(None, max_length=64),
    status: Optional[str] = Query(None, max_length=30),
    location_id: Optional[str] = Query(None, max_length=64),
    search: Optional[str] = Query(None, max_length=100, description="Search UID, Part Number, Part Name, Serial or Lot"),
    skip: int = Query(0, ge=0, le=1000000),
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    query = scope_to_user_locations(
        db.query(PartUnit).outerjoin(PartCatalog, PartUnit.catalog_id == PartCatalog.id), user, PartUnit.current_location_id
    )
    if catalog_id:
        query = query.filter(PartUnit.catalog_id == catalog_id)
    if status:
        query = query.filter(PartUnit.current_status == status)
    if location_id:
        query = query.filter(PartUnit.current_location_id == location_id)
    if search:
        s = f"%{clean_search(search)}%"
        query = query.filter(
            or_(
                PartUnit.uid.ilike(s, escape="\\"),
                PartUnit.serial_number.ilike(s, escape="\\"),
                PartUnit.lot_number.ilike(s, escape="\\"),
                PartUnit.storage_location.ilike(s, escape="\\"),
                PartCatalog.part_number.ilike(s, escape="\\"),
                PartCatalog.name.ilike(s, escape="\\"),
            )
        )

    units = query.order_by(PartUnit.created_at.desc()).offset(skip).limit(limit).all()
    out = []
    for u in units:
        cat = u.catalog
        loc = u.location
        label_count = db.query(LabelPrintHistory).filter(LabelPrintHistory.part_unit_id == u.id).count()
        out.append({
            "id": u.id,
            "uid": u.uid,
            "catalog_id": u.catalog_id,
            "part_number": cat.part_number if cat else "",
            "part_name": cat.name if cat else "",
            "material": cat.material if cat else "",
            "revision": cat.revision if cat else "",
            "description": u.description or (cat.description if cat else ""),
            "serial_number": u.serial_number,
            "lot_number": u.lot_number,
            "quantity": u.quantity,
            "current_status": u.current_status,
            "current_location_id": u.current_location_id,
            "location_name": loc.name if loc else u.current_location_id,
            "storage_location": u.storage_location,
            "custodian_name": u.custodian_name,
            "client_id": u.client_id,
            "client_name": u.client.name if u.client else None,
            "supplier_id": u.supplier_id,
            "supplier_name": u.supplier.name if u.supplier else None,
            "purpose": u.purpose,
            "received_date": str(u.received_date)[:19] if u.received_date else None,
            # The QR token and signed payload are only returned for an individual record
            # (dossier / registration), never in bulk listings.
            "qr_version": u.qr_version or "PT2",
            "qr_generated_at": str(u.qr_generated_at)[:19] if u.qr_generated_at else None,
            "label_print_count": label_count,
            "created_by": u.created_by,
            "created_at": u.created_at,
        })
    return out


@router.post("", response_model=Dict[str, Any], status_code=status.HTTP_201_CREATED)
@router.post("/register", response_model=Dict[str, Any], status_code=status.HTTP_201_CREATED)
def create_part_unit(
    unit_in: PartUnitCreate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_staff_or_admin),
):
    rate_limit("part-unit-create", 120, 60, key="user")(request, user)
    if not check_location_permission(user, unit_in.current_location_id):
        raise HTTPException(
            status_code=403,
            detail=f"User '{user.username}' is not authorized to register parts at facility '{unit_in.current_location_id}'",
        )

    loc = db.query(Location).filter(Location.id == unit_in.current_location_id).first()
    if not loc:
        raise HTTPException(status_code=400, detail=f"Location '{unit_in.current_location_id}' does not exist")

    # Resolve or auto-create PartCatalog
    catalog = None
    if unit_in.catalog_id:
        catalog = db.query(PartCatalog).filter(
            (PartCatalog.id == unit_in.catalog_id) | (PartCatalog.part_number == unit_in.catalog_id)
        ).first()
    if not catalog and unit_in.part_number:
        catalog = db.query(PartCatalog).filter(PartCatalog.part_number == unit_in.part_number.strip()).first()
        if not catalog and unit_in.part_name:
            clean_pn = unit_in.part_number.strip().upper()
            cat_id = f"CAT-{clean_pn}"
            if db.query(PartCatalog).filter(PartCatalog.id == cat_id).first():
                cat_id = f"CAT-{clean_pn}-{uuid.uuid4().hex[:4].upper()}"
            catalog = PartCatalog(
                id=cat_id,
                part_number=clean_pn,
                name=unit_in.part_name.strip(),
                revision=(unit_in.revision or "A").strip(),
                material=(unit_in.material or "Engineering Alloy").strip(),
                description=unit_in.description,
                uom="Unit",
                min_stock_level=0,
                created_at=datetime.datetime.utcnow(),
            )
            db.add(catalog)
            db.flush()
    if not catalog:
        raise HTTPException(
            status_code=400,
            detail="Valid catalog_id or part_number + part_name is required to register a part unit.",
        )

    if unit_in.uid and unit_in.uid.strip():
        try:
            uid = normalize_uid(unit_in.uid)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc))
    else:
        uid = generate_uid(db)
    existing = db.query(PartUnit).filter((PartUnit.uid == uid) | (PartUnit.id == uid)).first()
    if existing:
        raise HTTPException(
            status_code=409,
            detail=f"UID '{uid}' already exists. Every physical part must have a unique permanent UID.",
        )

    if unit_in.quantity < 1:
        raise HTTPException(status_code=400, detail="Quantity must be at least 1.")

    if unit_in.client_id and not db.query(BusinessParty).filter(BusinessParty.id == unit_in.client_id).first():
        raise HTTPException(status_code=400, detail=f"Invalid client_id '{unit_in.client_id}'")
    if unit_in.supplier_id and not db.query(BusinessParty).filter(BusinessParty.id == unit_in.supplier_id).first():
        raise HTTPException(status_code=400, detail=f"Invalid supplier_id '{unit_in.supplier_id}'")

    now = datetime.datetime.utcnow()
    qr_token = generate_qr_token()
    qr_payload = build_secure_qr_payload(qr_token, settings.QR_HMAC_SECRET)

    unit_status = unit_in.current_status or "Available"
    if unit_status not in VALID_LIFECYCLE_STATUSES:
        raise HTTPException(status_code=400, detail=f"Invalid status '{unit_status}'")

    unit = PartUnit(
        id=uid,
        uid=uid,
        catalog_id=catalog.id,
        serial_number=unit_in.serial_number.strip(),
        lot_number=(unit_in.lot_number or "LOT-STD").strip(),
        description=unit_in.description or catalog.description,
        client_id=unit_in.client_id,
        supplier_id=unit_in.supplier_id,
        purpose=unit_in.purpose,
        received_date=unit_in.received_date or now,
        quantity=unit_in.quantity,
        current_status=unit_status,
        current_location_id=unit_in.current_location_id,
        storage_location=unit_in.storage_location,
        custodian_id=user.id,
        custodian_name=unit_in.custodian_name or user.name,
        qr_token=qr_token,
        qr_payload=qr_payload,
        qr_generated_at=now,
        qr_version="PT2",
        created_by=user.id,
        created_at=now,
    )
    db.add(unit)
    db.flush()

    # Optional / Auto-linked Inward DC & InwardUnitReceipt so dispatch lineage is always valid
    in_dc = None
    in_dc_item = None
    receipt = None

    if unit_in.inward_dc_id:
        in_dc = db.query(InwardDC).filter(
            (InwardDC.id == unit_in.inward_dc_id) | (InwardDC.dc_number == unit_in.inward_dc_id)
        ).first()
        if not in_dc:
            raise HTTPException(status_code=400, detail=f"Inward DC '{unit_in.inward_dc_id}' not found")
        if not check_location_permission(user, in_dc.receiving_location_id):
            raise HTTPException(status_code=403, detail="Not authorized to attach units to an Inward DC at another facility.")
    elif unit_in.inward_dc_number or unit_in.supplier_id:
        dc_num = (
            unit_in.inward_dc_number.strip()
            if unit_in.inward_dc_number and unit_in.inward_dc_number.strip()
            else f"IN/REG/{now.strftime('%y%m%d')}/{uuid.uuid4().hex[:4].upper()}"
        )
        in_dc = db.query(InwardDC).filter(InwardDC.dc_number == dc_num).first()
        if not in_dc:
            vendor_id = unit_in.supplier_id or _ensure_default_party(db)
            in_dc = InwardDC(
                id=_new_id("IN-DC"),
                dc_number=dc_num,
                client_id=unit_in.client_id,
                vendor_id=vendor_id,
                receiving_location_id=unit_in.current_location_id,
                received_date=unit_in.received_date or now,
                purpose=unit_in.purpose or "Part Registration & Initial Inward",
                status="Completed",
                remarks=unit_in.remarks or f"Registered physical unit {uid}",
                created_by=user.id,
                created_at=now,
            )
            db.add(in_dc)
            db.flush()

    if in_dc:
        in_dc_item = (
            db.query(InwardDCItem)
            .filter(InwardDCItem.inward_dc_id == in_dc.id, InwardDCItem.catalog_id == catalog.id)
            .first()
        )
        if not in_dc_item:
            in_dc_item = InwardDCItem(
                inward_dc_id=in_dc.id,
                catalog_id=catalog.id,
                expected_quantity=unit_in.quantity,
                item_purpose=unit_in.purpose,
                remarks=unit_in.remarks,
            )
            db.add(in_dc_item)
            db.flush()

        rec_id = _new_id("REC")
        receipt = InwardUnitReceipt(
            id=rec_id,
            inward_dc_item_id=in_dc_item.id,
            part_unit_id=unit.id,
            received_date=unit_in.received_date or now,
            quantity_received=unit_in.quantity,
            condition="OK",
            inspection_status="Passed",
            received_by=user.id,
            inspected_by=user.id,
            is_dispatched=False,
            remarks=unit_in.remarks or f"Initial inward receipt for {uid}",
            created_at=now,
        )
        db.add(receipt)
        db.flush()

    movement = StockMovement(
        part_unit_id=uid,
        movement_type="INWARD",
        to_location_id=unit_in.current_location_id,
        source_location_text=unit.supplier.name if unit.supplier else "External / Manufacturing",
        destination_location_text=f"{loc.name}{f' ({unit.storage_location})' if unit.storage_location else ''}",
        reference_type="inward_dc" if in_dc else "part_registration",
        reference_id=in_dc.dc_number if in_dc else uid,
        inward_dc_id=in_dc.id if in_dc else None,
        receipt_id=receipt.id if receipt else None,
        purpose=unit.purpose or "Initial Registration",
        quantity=unit.quantity,
        condition="OK",
        before_status=None,
        after_status=unit.current_status,
        performed_by=user.id,
        timestamp=now,
        notes=unit_in.remarks or f"Initial registration of permanent UID {uid} (Qty: {unit.quantity})",
    )
    db.add(movement)
    try:
        db.commit()
    except IntegrityError:
        # The unique constraint is the final guard against duplicate UIDs under concurrency.
        db.rollback()
        raise HTTPException(status_code=409, detail=f"UID '{uid}' already exists. Please retry with another UID.")
    db.refresh(unit)

    # The QR token is deliberately not written to the audit trail.
    log_audit(
        db,
        user.id,
        "REGISTER_UNIT",
        "PartUnit",
        unit.uid,
        after={"uid": unit.uid, "serial": unit.serial_number, "quantity": unit.quantity},
    )
    log_security_event(
        "inward_created", "success", user=user, request=request, resource_type="PartUnit", resource_id=unit.uid
    )

    return {
        "id": unit.id,
        "uid": unit.uid,
        "catalog_id": unit.catalog_id,
        "part_number": catalog.part_number,
        "part_name": catalog.name,
        "material": catalog.material,
        "revision": catalog.revision,
        "description": unit.description,
        "serial_number": unit.serial_number,
        "lot_number": unit.lot_number,
        "quantity": unit.quantity,
        "client_id": unit.client_id,
        "supplier_id": unit.supplier_id,
        "purpose": unit.purpose,
        "received_date": str(unit.received_date)[:19] if unit.received_date else None,
        "inward_dc_id": in_dc.id if in_dc else None,
        "inward_dc_number": in_dc.dc_number if in_dc else None,
        "current_status": unit.current_status,
        "current_location_id": unit.current_location_id,
        "storage_location": unit.storage_location,
        "custodian_name": unit.custodian_name,
        "qr_token": unit.qr_token,
        "qr_payload": unit.qr_payload,
        "qr_generated_at": str(unit.qr_generated_at)[:19] if unit.qr_generated_at else None,
        "qr_version": unit.qr_version,
        "created_by": unit.created_by,
        "created_at": unit.created_at,
    }


def _unit_to_label_data(unit: PartUnit) -> Dict[str, Any]:
    catalog = unit.catalog
    return {
        "id": unit.uid,
        "uid": unit.uid,
        "part_number": catalog.part_number if catalog else unit.uid,
        "revision": catalog.revision if catalog else "A",
        "name": catalog.name if catalog else "Mechanical Part",
        "material": catalog.material if catalog else None,
        "lot_number": unit.lot_number,
        "serial_number": unit.serial_number,
        "lot": unit.lot_number,
        "serial": unit.serial_number,
        "quantity": unit.quantity or 1,
        "status": unit.current_status,
        "location_id": unit.current_location_id,
        "location_name": unit.location.name if unit.location else None,
        "qr_payload": unit.qr_payload or unit.uid,
    }


def _resolve_authorized_units_for_labels(
    db: Session,
    user: User,
    uids: List[str],
) -> tuple[List[PartUnit], List[str]]:
    """Fetch requested PartUnits in order, enforcing facility scope and ensuring signed QR payloads."""
    ordered_uids: List[str] = []
    seen: set[str] = set()
    for raw in uids:
        uid = normalize_uid(raw) if raw else ""
        if uid and uid not in seen:
            seen.add(uid)
            ordered_uids.append(uid)

    if not ordered_uids:
        raise HTTPException(status_code=400, detail="At least one valid UID must be selected")

    units = (
        db.query(PartUnit)
        .options(joinedload(PartUnit.catalog), joinedload(PartUnit.location))
        .filter(PartUnit.uid.in_(ordered_uids))
        .all()
    )
    by_uid = {u.uid: u for u in units}

    authorized: List[PartUnit] = []
    skipped: List[str] = []
    forbidden_count = 0
    needs_commit = False
    now = datetime.datetime.utcnow()

    for uid in ordered_uids:
        unit = by_uid.get(uid)
        if not unit:
            skipped.append(uid)
            continue
        if not can_read_record(user, unit.current_location_id):
            forbidden_count += 1
            skipped.append(uid)
            continue
        if not unit.qr_token or not unit.qr_payload:
            unit.qr_token = unit.qr_token or generate_qr_token()
            unit.qr_payload = build_secure_qr_payload(unit.qr_token, settings.QR_HMAC_SECRET)
            unit.qr_generated_at = unit.qr_generated_at or now
            unit.qr_version = "PT2"
            needs_commit = True
        authorized.append(unit)

    if needs_commit:
        db.commit()

    if not authorized:
        if forbidden_count > 0:
            raise HTTPException(
                status_code=403,
                detail="Access denied to the selected part records for your facility scope",
            )
        raise HTTPException(status_code=404, detail="No matching part UIDs were found")

    return authorized, skipped


def _record_bulk_label_audit(
    db: Session,
    user: User,
    units: List[PartUnit],
    code_type: str = "QR",
    label_format: str = "a4_grid",
    operation_type: str = "browser_print",
    reason: Optional[str] = None,
) -> Dict[str, Any]:
    """Persist one LabelPrintHistory row per printed unit and a single batch AuditLog event."""
    now = datetime.datetime.utcnow()
    unit_ids = [u.id for u in units]
    prior_rows = (
        db.query(LabelPrintHistory.part_unit_id, func.count(LabelPrintHistory.id))
        .filter(LabelPrintHistory.part_unit_id.in_(unit_ids))
        .group_by(LabelPrintHistory.part_unit_id)
        .all()
    )
    prior_counts = {part_unit_id: count for part_unit_id, count in prior_rows}

    entries: List[LabelPrintHistory] = []
    printed_uids: List[str] = []
    normalized_code = code_type.upper()
    fmt = label_format or "a4_grid"

    for unit in units:
        copy_type = "Initial" if prior_counts.get(unit.id, 0) == 0 else "Reprint"
        printed_uids.append(unit.uid)
        entries.append(
            LabelPrintHistory(
                part_unit_id=unit.id,
                printed_by=user.id,
                printed_at=now,
                copy_type=copy_type,
                code_type=normalized_code,
                format=fmt,
                reason=reason,
            )
        )

    db.add_all(entries)
    db.commit()

    audit_summary = {
        "printed_uids": printed_uids,
        "label_count": len(printed_uids),
        "code_type": normalized_code,
        "format": fmt,
        "operation_type": operation_type,
        "reason": reason,
        "printed_at": now.isoformat(),
    }
    log_audit(
        db,
        user.id,
        "PRINT_BULK_QR_LABELS",
        "PartUnitBatch",
        f"batch_{len(printed_uids)}",
        after=audit_summary,
    )
    return audit_summary


@router.post("/bulk-labels/preview", response_model=Dict[str, Any])
def preview_bulk_qr_labels(
    payload: BulkLabelPreviewRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_staff_or_admin),
):
    """Render bulk label preview metadata and QR/DataMatrix images without recording print audit logs."""
    rate_limit("bulk-label-preview", 60, 60, key="user")(request, user)
    units, skipped_uids = _resolve_authorized_units_for_labels(db, user, payload.uids)

    items = []
    for unit in units:
        info = _unit_to_label_data(unit)
        info["code_type"] = payload.code_type
        info["qr_data_url"] = generate_qr_data_url(info["qr_payload"], payload.code_type)
        items.append(info)

    return {
        "items": items,
        "total": len(items),
        "code_type": payload.code_type,
        "skipped_uids": skipped_uids,
    }


@router.post("/bulk-labels/audit", response_model=Dict[str, Any])
def record_bulk_qr_print_audit(
    payload: BulkLabelAuditRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_staff_or_admin),
):
    """Record print audit history when the user confirms a bulk browser print or export."""
    rate_limit("bulk-label-audit", 60, 60, key="user")(request, user)
    units, skipped_uids = _resolve_authorized_units_for_labels(db, user, payload.uids)
    summary = _record_bulk_label_audit(
        db,
        user,
        units,
        code_type=payload.code_type,
        label_format=payload.label_format or "a4_grid",
        operation_type=payload.operation_type,
        reason=payload.reason,
    )
    return {
        "status": "recorded",
        "skipped_uids": skipped_uids,
        **summary,
    }


@router.post("/bulk-label-sheet.pdf")
def generate_bulk_part_unit_label_sheet(
    payload: BulkLabelSheetPdfRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_staff_or_admin),
):
    """Generate a printable multi-page A4/Letter PDF label sheet for selected PartUnits and log audit once."""
    rate_limit("bulk-label-pdf", 30, 60, key="user")(request, user)
    units, _ = _resolve_authorized_units_for_labels(db, user, payload.uids)

    sheet_items = []
    for unit in units:
        info = _unit_to_label_data(unit)
        sheet_items.append({"part": info, "qr_payload": info["qr_payload"]})

    pdf_bytes = generate_label_sheet_pdf(
        items=sheet_items,
        labels_per_row=payload.labels_per_row,
        labels_per_col=payload.labels_per_col,
        code_type=payload.code_type,
        page_size=payload.page_size,
        orientation=payload.orientation,
        margin_mm=payload.margin_mm,
        gap_mm=payload.gap_mm,
        label_height_mm=payload.label_height_mm,
        include_part_number=payload.include_part_number,
        include_serial_lot=payload.include_serial_lot,
    )

    label_fmt = payload.label_format or f"{payload.page_size}_{payload.orientation}_{payload.labels_per_row}col"
    _record_bulk_label_audit(
        db,
        user,
        units,
        code_type=payload.code_type,
        label_format=label_fmt,
        operation_type="pdf_download",
        reason=payload.reason,
    )

    stamp = datetime.datetime.utcnow().strftime("%Y%m%d_%H%M%S")
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f"attachment; filename=tracker_qr_labels_{len(units)}_{stamp}.pdf",
            "X-Label-Count": str(len(units)),
        },
    )


@router.get("/{uid}", response_model=Dict[str, Any])
def get_part_unit_traceability_dossier(
    uid: str,
    request: Request,
    movement_type: Optional[str] = Query(None, max_length=30),
    search: Optional[str] = Query(None, max_length=100),
    sort: str = Query("desc", pattern="^(asc|desc)$"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Authoritative UID traceability view: retrieves catalog info, current status & custody,
    outstanding dispatches, all inward/outward DCs, attachments, label history, and filtered/sorted movements."""
    rate_limit("part-dossier", 120, 60, key="ip+user")(request, user)
    unit = _get_scoped_unit(db, user, uid, allow_token=True)
    if movement_type and movement_type.upper() not in VALID_MOVEMENT_TYPES:
        raise HTTPException(status_code=422, detail=f"movement_type must be one of {sorted(VALID_MOVEMENT_TYPES)}")

    catalog = unit.catalog
    location = unit.location
    creator = unit.creator

    # Inward Receipts History
    receipts_data = []
    for rec in unit.receipts:
        dc_item = rec.dc_item
        in_dc = dc_item.inward_dc if dc_item else None
        receipts_data.append({
            "receipt_id": rec.id,
            "dc_number": in_dc.dc_number if in_dc else "N/A",
            "inward_dc_id": in_dc.id if in_dc else "N/A",
            "received_date": str(rec.received_date)[:19] if rec.received_date else "",
            "quantity_received": getattr(rec, "quantity_received", 1) or 1,
            "condition": rec.condition,
            "inspection_status": rec.inspection_status,
            "inspection_notes": rec.inspection_notes or "",
            "inspector": rec.inspector.name if rec.inspector else "N/A",
            "received_by": rec.receiver.name if rec.receiver else rec.received_by,
            "client": in_dc.client.name if in_dc and in_dc.client else None,
            "vendor": in_dc.vendor.name if in_dc and in_dc.vendor else None,
            "purpose": in_dc.purpose if in_dc else None,
            "is_dispatched": rec.is_dispatched,
            "outward_allocation_id": rec.outward_allocation_id,
            "is_exception": rec.is_exception,
            "exception_reason": rec.exception_reason,
            "remarks": rec.remarks,
        })

    # Outward Allocations History & Outstanding calculation
    allocations_data = []
    outstanding_dispatches = []
    total_allocated_qty = 0
    total_returned_qty = 0
    for alc in unit.allocations:
        dc_item = alc.dc_item
        out_dc = dc_item.outward_dc if dc_item else None
        disp_qty = getattr(alc, "quantity_dispatched", 1) or 1
        ret_qty = getattr(alc, "quantity_returned", 0) or 0
        out_qty = max(0, disp_qty - ret_qty)
        if alc.status != "Cancelled":
            total_allocated_qty += disp_qty
            total_returned_qty += ret_qty

        row = {
            "allocation_id": alc.id,
            "dc_number": out_dc.dc_number if out_dc else "N/A",
            "outward_dc_id": out_dc.id if out_dc else "N/A",
            "dispatch_date": str(out_dc.dispatch_date)[:19] if out_dc and out_dc.dispatch_date else str(alc.allocated_date)[:19],
            "allocated_date": str(alc.allocated_date)[:19] if alc.allocated_date else "",
            "status": alc.status,
            "quantity_dispatched": disp_qty,
            "quantity_returned": ret_qty,
            "outstanding_quantity": out_qty,
            "client": out_dc.client.name if out_dc and out_dc.client else None,
            "vendor": out_dc.vendor.name if out_dc and out_dc.vendor else (alc.destination_party.name if alc.destination_party else None),
            "destination_location": alc.destination_location.name if alc.destination_location else None,
            "transporter": out_dc.transporter if out_dc else None,
            "vehicle_number": out_dc.vehicle_number if out_dc else None,
            "driver_name": out_dc.driver_name if out_dc else None,
            "driver_phone": out_dc.driver_phone if out_dc else None,
            "purpose": alc.purpose or (out_dc.purpose if out_dc else None),
            "source_receipt_id": alc.inward_unit_receipt_id,
            "remarks": alc.remarks,
            "allocated_by": alc.allocator.name if alc.allocator else alc.allocated_by,
        }
        allocations_data.append(row)
        if out_qty > 0 and alc.status != "Cancelled":
            outstanding_dispatches.append(row)

    # Stock Movements (filtered & sorted)
    m_query = db.query(StockMovement).filter(StockMovement.part_unit_id == unit.id)
    if movement_type:
        m_query = m_query.filter(StockMovement.movement_type == movement_type.upper())
    if search:
        pat = f"%{clean_search(search)}%"
        m_query = m_query.filter(
            or_(
                StockMovement.notes.ilike(pat, escape="\\"),
                StockMovement.reference_id.ilike(pat, escape="\\"),
                StockMovement.purpose.ilike(pat, escape="\\"),
                StockMovement.source_location_text.ilike(pat, escape="\\"),
                StockMovement.destination_location_text.ilike(pat, escape="\\"),
                StockMovement.adjustment_reason.ilike(pat, escape="\\"),
            )
        )
    m_query = m_query.order_by(
        StockMovement.timestamp.asc() if sort == "asc" else StockMovement.timestamp.desc(),
        StockMovement.id.asc() if sort == "asc" else StockMovement.id.desc(),
    )

    movements_data = []
    for m in m_query.all():
        movements_data.append({
            "id": m.id,
            "movement_type": m.movement_type,
            "from_location": m.source_location_text or (m.from_location.name if m.from_location else m.from_location_id),
            "to_location": m.destination_location_text or (m.to_location.name if m.to_location else m.to_location_id),
            "from_location_id": m.from_location_id,
            "to_location_id": m.to_location_id,
            "reference_type": m.reference_type,
            "reference_id": m.reference_id,
            "inward_dc_id": m.inward_dc_id,
            "outward_dc_id": m.outward_dc_id,
            "receipt_id": m.receipt_id,
            "allocation_id": m.allocation_id,
            "purpose": m.purpose,
            "quantity": getattr(m, "quantity", 1) or 1,
            "condition": m.condition,
            "is_adjustment": getattr(m, "is_adjustment", False),
            "adjustment_reason": m.adjustment_reason,
            "before_status": m.before_status,
            "after_status": m.after_status,
            "performed_by": m.performer.name if m.performer else m.performed_by,
            "performed_by_id": m.performed_by,
            "timestamp": str(m.timestamp)[:19] if m.timestamp else "",
            "notes": m.notes or "",
        })

    # Attachments (multiple photos / documents)
    attachments = db.query(Attachment).filter(
        ((Attachment.entity_type == "part_unit") & (Attachment.entity_id == unit.id))
        | (Attachment.part_id == unit.id)
    ).order_by(Attachment.created_at.desc()).all()
    attachments_data = [
        {
            "id": a.id,
            "file_name": a.file_name,
            "url": a.url,
            "type": a.type,
            "uploaded_by": a.uploaded_by,
            "created_at": str(a.created_at)[:19],
        }
        for a in attachments
    ]

    # Label Print History
    label_history_data = [
        {
            "id": lh.id,
            "printed_by": lh.printer.name if lh.printer else lh.printed_by,
            "printed_by_id": lh.printed_by,
            "printed_at": str(lh.printed_at)[:19],
            "copy_type": lh.copy_type,
            "code_type": lh.code_type,
            "format": lh.format,
            "reason": lh.reason,
        }
        for lh in unit.label_history
    ]

    original_receipt = receipts_data[-1] if receipts_data else None
    net_outstanding = max(0, total_allocated_qty - total_returned_qty)
    available_qty = max(0, (unit.quantity or 1) - net_outstanding) if unit.current_status not in ["Dispatched", "In Transit"] or (unit.quantity or 1) > 1 else 0

    return {
        "id": unit.id,
        "uid": unit.uid,
        "serial_number": unit.serial_number,
        "lot_number": unit.lot_number,
        "description": unit.description or (catalog.description if catalog else ""),
        "quantity": unit.quantity or 1,
        "available_quantity": available_qty,
        "outstanding_dispatched_quantity": net_outstanding,
        "client_id": unit.client_id,
        "client_name": unit.client.name if unit.client else (original_receipt["client"] if original_receipt else None),
        "supplier_id": unit.supplier_id,
        "supplier_name": unit.supplier.name if unit.supplier else (original_receipt["vendor"] if original_receipt else None),
        "purpose": unit.purpose or (original_receipt["purpose"] if original_receipt else None),
        "received_date": str(unit.received_date)[:19] if unit.received_date else (original_receipt["received_date"] if original_receipt else str(unit.created_at)[:19]),
        "current_status": unit.current_status,
        "current_location_id": unit.current_location_id,
        "location_name": location.name if location else unit.current_location_id,
        "location_type": location.type if location else "plant",
        "location_address": location.address if location else None,
        "storage_location": unit.storage_location or "Main Store",
        "custodian_id": unit.custodian_id,
        "custodian_name": unit.custodian_name or (unit.custodian.name if unit.custodian else (creator.name if creator else unit.created_by)),
        "qr_token": unit.qr_token,
        "qr_payload": unit.qr_payload,
        "qr_generated_at": str(unit.qr_generated_at)[:19] if unit.qr_generated_at else None,
        "qr_version": unit.qr_version or "PT2",
        "created_at": str(unit.created_at)[:19],
        "registered_by": creator.name if creator else unit.created_by,
        "catalog": {
            "id": catalog.id if catalog else "",
            "part_number": catalog.part_number if catalog else "",
            "name": catalog.name if catalog else "",
            "revision": catalog.revision if catalog else "A",
            "material": catalog.material if catalog else "",
            "description": catalog.description if catalog else "",
            "drawing_url": catalog.drawing_url if catalog else None,
        },
        "original_receipt": original_receipt,
        "inward_receipts": receipts_data,
        "outward_allocations": allocations_data,
        "outstanding_dispatches": outstanding_dispatches,
        "stock_movements": movements_data,
        "movement_history": movements_data,
        "attachments": attachments_data,
        "label_history": label_history_data,
    }


@router.get("/{uid}/outstanding-dispatches", response_model=List[Dict[str, Any]])
def get_outstanding_dispatches(
    uid: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    unit = _get_scoped_unit(db, user, uid)

    results = []
    for alc in unit.allocations:
        if alc.status == "Cancelled":
            continue
        disp = getattr(alc, "quantity_dispatched", 1) or 1
        ret = getattr(alc, "quantity_returned", 0) or 0
        outstanding = max(0, disp - ret)
        if outstanding > 0:
            dc_item = alc.dc_item
            out_dc = dc_item.outward_dc if dc_item else None
            results.append({
                "allocation_id": alc.id,
                "outward_dc_id": out_dc.id if out_dc else None,
                "dc_number": out_dc.dc_number if out_dc else "N/A",
                "dispatch_date": str(out_dc.dispatch_date)[:19] if out_dc and out_dc.dispatch_date else str(alc.allocated_date)[:19],
                "purpose": alc.purpose or (out_dc.purpose if out_dc else None),
                "vendor_id": out_dc.vendor_id if out_dc else None,
                "vendor_name": out_dc.vendor.name if out_dc and out_dc.vendor else (alc.destination_party.name if alc.destination_party else None),
                "from_location_id": out_dc.from_location_id if out_dc else unit.current_location_id,
                "quantity_dispatched": disp,
                "quantity_returned": ret,
                "outstanding_quantity": outstanding,
                "status": alc.status,
            })
    return results


def _claim_dispatch_capacity(db: Session, unit: PartUnit, requested_qty: int) -> bool:
    """Atomically reserve dispatch capacity for a unit.

    A single conditional UPDATE succeeds only if the quantity already out on open
    allocations plus ``requested_qty`` still fits within the unit's quantity. Because the
    check and the write are one statement, two concurrent requests can never both reserve
    the same capacity, on PostgreSQL and on SQLite alike.
    """
    from sqlalchemy import func, select

    open_allocated = (
        select(
            func.coalesce(
                func.sum(
                    OutwardUnitAllocation.quantity_dispatched - OutwardUnitAllocation.quantity_returned
                ),
                0,
            )
        )
        .where(
            OutwardUnitAllocation.part_unit_id == PartUnit.id,
            OutwardUnitAllocation.status != "Cancelled",
        )
        .correlate(PartUnit.__table__)
        .scalar_subquery()
    )
    claimed = (
        db.query(PartUnit)
        .filter(PartUnit.id == unit.id, open_allocated + requested_qty <= PartUnit.quantity)
        .update({"current_status": "Dispatched"}, synchronize_session=False)
    )
    return claimed == 1


@router.post("/{uid}/dispatch", response_model=Dict[str, Any], status_code=status.HTTP_201_CREATED)
async def dispatch_part_unit_by_qr(
    uid: str,
    req: PartUnitDispatchRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_staff_or_admin),
):
    """QR-driven atomic Outward / Dispatch workflow. Blocks double dispatch."""
    rate_limit("dispatch", 120, 60, key="user")(request, user)
    unit = (
        db.query(PartUnit)
        .filter(PartUnit.id == _get_scoped_unit(db, user, uid, hide=False).id)
        .with_for_update()
        .first()
    )
    if not unit:
        raise HTTPException(status_code=404, detail=f"Part unit '{uid}' not found")

    if not check_location_permission(user, unit.current_location_id):
        raise HTTPException(
            status_code=403,
            detail=f"User '{user.username}' is not authorized to dispatch from facility '{unit.current_location_id}'",
        )

    if unit.current_status in ["Lost", "Retired", "Quarantined", "Rejected"]:
        raise HTTPException(
            status_code=400,
            detail=f"Part '{unit.uid}' has status '{unit.current_status}' and cannot be dispatched.",
        )

    # Calculate active dispatched quantity across open allocations
    active_dispatched = sum(
        max(0, (getattr(a, "quantity_dispatched", 1) or 1) - (getattr(a, "quantity_returned", 0) or 0))
        for a in unit.allocations
        if a.status != "Cancelled"
    )
    total_qty = unit.quantity or 1
    available_qty = max(0, total_qty - active_dispatched)

    if unit.current_status in ["Dispatched", "In Transit"] and available_qty <= 0:
        raise HTTPException(
            status_code=400,
            detail=f"Part '{unit.uid}' is already dispatched / in transit. Duplicate dispatch is not permitted.",
        )

    req_qty = req.quantity or 1
    if req_qty < 1:
        raise HTTPException(status_code=400, detail="Dispatch quantity must be at least 1.")
    if req_qty > available_qty:
        raise HTTPException(
            status_code=400,
            detail=f"Requested dispatch quantity ({req_qty}) exceeds available quantity ({available_qty}) for '{unit.uid}'.",
        )

    # Atomic reservation: fails when another request has meanwhile taken the remaining quantity.
    if not _claim_dispatch_capacity(db, unit, req_qty):
        raise HTTPException(
            status_code=409,
            detail=f"Part '{unit.uid}' has no remaining quantity to dispatch. It may have been dispatched by another request.",
        )

    now = datetime.datetime.utcnow()
    catalog = unit.catalog
    from_loc_id = unit.current_location_id

    # 1. Resolve or create OutwardDC
    out_dc = None
    if req.outward_dc_id:
        out_dc = db.query(OutwardDC).filter(
            (OutwardDC.id == req.outward_dc_id) | (OutwardDC.dc_number == req.outward_dc_id)
        ).first()
        if not out_dc:
            raise HTTPException(status_code=404, detail=f"Outward DC '{req.outward_dc_id}' not found")
        if not check_location_permission(user, out_dc.from_location_id):
            raise HTTPException(status_code=403, detail="Not authorized to dispatch units on an Outward DC at another facility.")
    else:
        party_id = req.destination_party_id or _ensure_default_party(db)
        party = db.query(BusinessParty).filter(BusinessParty.id == party_id).first()
        if not party:
            raise HTTPException(status_code=400, detail=f"Destination party '{party_id}' not found")

        from app.routers.outward_dcs import generate_outward_dc_number
        dc_num = generate_outward_dc_number(db)
        out_dc = OutwardDC(
            id=_new_id("OUT-DC"),
            dc_number=dc_num,
            client_id=req.client_id or unit.client_id,
            vendor_id=party_id,
            from_location_id=from_loc_id,
            dispatch_date=req.dispatch_date or now,
            purpose=req.purpose or "QR Dispatch Transaction",
            status="Dispatched",
            transporter=req.transporter,
            vehicle_number=req.vehicle_number,
            driver_name=req.driver_name,
            driver_phone=req.driver_phone,
            eway_bill_number=req.eway_bill_number,
            remarks=req.remarks,
            created_by=user.id,
            created_at=now,
        )
        db.add(out_dc)
        db.flush()

    out_dc_item = (
        db.query(OutwardDCItem)
        .filter(OutwardDCItem.outward_dc_id == out_dc.id, OutwardDCItem.catalog_id == unit.catalog_id)
        .first()
    )
    if not out_dc_item:
        out_dc_item = OutwardDCItem(
            outward_dc_id=out_dc.id,
            catalog_id=unit.catalog_id,
            requested_quantity=req_qty,
            item_purpose=req.purpose,
            remarks=req.remarks,
        )
        db.add(out_dc_item)
        db.flush()

    # 2. Resolve or create source InwardUnitReceipt (locking with FOR UPDATE)
    receipt = None
    if req.inward_unit_receipt_id:
        receipt = (
            db.query(InwardUnitReceipt)
            .filter(InwardUnitReceipt.id == req.inward_unit_receipt_id)
            .with_for_update()
            .first()
        )
        if not receipt or receipt.part_unit_id != unit.id:
            raise HTTPException(status_code=400, detail="Invalid source inward receipt for this unit")
        if receipt.is_dispatched and total_qty == 1:
            raise HTTPException(status_code=400, detail=f"Receipt '{receipt.id}' has already been dispatched")
    else:
        receipt = (
            db.query(InwardUnitReceipt)
            .filter(InwardUnitReceipt.part_unit_id == unit.id, InwardUnitReceipt.is_dispatched == False)
            .order_by(InwardUnitReceipt.received_date.desc())
            .with_for_update()
            .first()
        )
        if not receipt:
            # Create an auto-origin receipt if part was manually registered without an external DC
            default_party_id = unit.supplier_id or _ensure_default_party(db)
            auto_in_dc = InwardDC(
                id=_new_id("IN-DC-AUTO"),
                dc_number=f"IN/AUTO/{uuid.uuid4().hex[:8].upper()}",
                client_id=unit.client_id,
                vendor_id=default_party_id,
                receiving_location_id=from_loc_id,
                received_date=unit.received_date or unit.created_at or now,
                purpose="Auto-origin receipt for direct registration",
                status="Completed",
                created_by=unit.created_by,
                created_at=now,
            )
            db.add(auto_in_dc)
            db.flush()
            auto_in_item = InwardDCItem(
                inward_dc_id=auto_in_dc.id,
                catalog_id=unit.catalog_id,
                expected_quantity=total_qty,
                item_purpose=unit.purpose,
            )
            db.add(auto_in_item)
            db.flush()
            receipt = InwardUnitReceipt(
                id=_new_id("REC"),
                inward_dc_item_id=auto_in_item.id,
                part_unit_id=unit.id,
                received_date=unit.received_date or now,
                quantity_received=total_qty,
                condition="OK",
                inspection_status="Passed",
                received_by=unit.created_by,
                is_dispatched=False,
                created_at=now,
            )
            db.add(receipt)
            db.flush()

    alloc_id = _new_id("ALC")
    allocation = OutwardUnitAllocation(
        id=alloc_id,
        outward_dc_item_id=out_dc_item.id,
        part_unit_id=unit.id,
        inward_unit_receipt_id=receipt.id,
        allocated_date=req.dispatch_date or now,
        quantity_dispatched=req_qty,
        quantity_returned=0,
        purpose=req.purpose or out_dc.purpose,
        destination_party_id=req.destination_party_id or out_dc.vendor_id,
        destination_location_id=req.destination_location_id,
        remarks=req.remarks,
        status="Dispatched",
        allocated_by=user.id,
        created_at=now,
    )
    db.add(allocation)

    if available_qty - req_qty <= 0:
        # Single-statement guard: the source receipt can be marked dispatched only once.
        marked = (
            db.query(InwardUnitReceipt)
            .filter(InwardUnitReceipt.id == receipt.id, InwardUnitReceipt.is_dispatched == False)  # noqa: E712
            .update({"is_dispatched": True}, synchronize_session=False)
        )
        if marked != 1:
            db.rollback()
            raise HTTPException(status_code=409, detail=f"Receipt '{receipt.id}' has already been dispatched by another request.")
        receipt.is_dispatched = True

    before_status = unit.current_status
    new_remaining = available_qty - req_qty
    unit.current_status = "Dispatched" if new_remaining <= 0 else "Dispatched"
    dest_name = (
        allocation.destination_party.name
        if allocation.destination_party
        else (out_dc.vendor.name if out_dc.vendor else req.destination_location_id or "External Vendor/Client")
    )
    if req.destination_location_id:
        dest_loc = db.query(Location).filter(Location.id == req.destination_location_id).first()
        if dest_loc:
            dest_name = f"{dest_loc.name} ({dest_loc.id})"
    unit.custodian_name = dest_name
    out_dc.status = "Dispatched"

    movement = StockMovement(
        part_unit_id=unit.id,
        movement_type="OUTWARD",
        from_location_id=from_loc_id,
        to_location_id=req.destination_location_id,
        source_location_text=unit.location.name if unit.location else from_loc_id,
        destination_location_text=dest_name,
        reference_type="outward_dc",
        reference_id=out_dc.dc_number,
        outward_dc_id=out_dc.id,
        allocation_id=allocation.id,
        receipt_id=receipt.id,
        purpose=req.purpose or out_dc.purpose,
        quantity=req_qty,
        condition="OK",
        before_status=before_status,
        after_status=unit.current_status,
        performed_by=user.id,
        timestamp=req.dispatch_date or now,
        notes=req.remarks or f"Dispatched {req_qty} unit(s) on {out_dc.dc_number} to {dest_name}",
    )
    db.add(movement)
    db.commit()
    db.refresh(unit)

    log_audit(
        db,
        user.id,
        "QR_DISPATCH_UNIT",
        "PartUnit",
        unit.uid,
        before={"status": before_status},
        after={"status": unit.current_status, "outward_dc": out_dc.dc_number, "quantity": req_qty},
    )
    log_security_event(
        EVENT_DISPATCH, "success", user=user, request=request, resource_type="PartUnit", resource_id=unit.uid,
        detail=f"quantity={req_qty} dc={out_dc.dc_number}",
    )
    await manager.broadcast({
        "type": "stock_movement",
        "uid": unit.uid,
        "movement_type": "OUTWARD",
        "status": unit.current_status,
    }, location_id=from_loc_id)

    return {
        "status": "success",
        "uid": unit.uid,
        "allocation_id": allocation.id,
        "outward_dc_id": out_dc.id,
        "dc_number": out_dc.dc_number,
        "quantity_dispatched": req_qty,
        "current_status": unit.current_status,
        "destination": dest_name,
        "message": f"Part {unit.uid} dispatched on DC {out_dc.dc_number}",
    }


@router.post("/{uid}/return", response_model=Dict[str, Any], status_code=status.HTTP_201_CREATED)
async def return_part_unit_by_qr(
    uid: str,
    req: PartUnitReturnRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_staff_or_admin),
):
    """QR-driven atomic Return / Inward Receipt workflow supporting partial returns, multiple returns, and authorized over-return exceptions."""
    rate_limit("return", 120, 60, key="user")(request, user)
    unit = (
        db.query(PartUnit)
        .filter(PartUnit.id == _get_scoped_unit(db, user, uid, hide=False).id)
        .with_for_update()
        .first()
    )
    if not unit:
        raise HTTPException(status_code=404, detail=f"Part unit '{uid}' not found")

    receiving_loc_id = req.receiving_location_id or unit.current_location_id
    if not check_location_permission(user, receiving_loc_id):
        raise HTTPException(
            status_code=403,
            detail=f"User '{user.username}' is not authorized to receive returns at facility '{receiving_loc_id}'",
        )

    loc = db.query(Location).filter(Location.id == receiving_loc_id).first()
    if not loc:
        raise HTTPException(status_code=400, detail=f"Receiving location '{receiving_loc_id}' not found")

    if req.quantity_received < 1:
        raise HTTPException(status_code=400, detail="Received return quantity must be at least 1.")

    # Resolve original outward allocation
    alloc = None
    if req.outward_allocation_id:
        alloc = (
            db.query(OutwardUnitAllocation)
            .filter(
                OutwardUnitAllocation.id == req.outward_allocation_id,
                OutwardUnitAllocation.part_unit_id == unit.id,
            )
            .with_for_update()
            .first()
        )
        if not alloc:
            raise HTTPException(status_code=404, detail=f"Outward allocation '{req.outward_allocation_id}' not found for '{unit.uid}'")
    else:
        alloc = (
            db.query(OutwardUnitAllocation)
            .filter(
                OutwardUnitAllocation.part_unit_id == unit.id,
                OutwardUnitAllocation.status != "Cancelled",
                OutwardUnitAllocation.quantity_dispatched > OutwardUnitAllocation.quantity_returned,
            )
            .order_by(OutwardUnitAllocation.created_at.desc())
            .with_for_update()
            .first()
        )

    if not alloc and not req.is_exception:
        raise HTTPException(
            status_code=400,
            detail=f"No outstanding outward dispatch found for '{unit.uid}'. Select an active outward transaction or record an authorized exception.",
        )

    outstanding = max(0, (getattr(alloc, "quantity_dispatched", 1) or 1) - (getattr(alloc, "quantity_returned", 0) or 0)) if alloc else 0
    if req.quantity_received > outstanding:
        if not req.is_exception:
            raise HTTPException(
                status_code=400,
                detail=f"Cannot receive {req.quantity_received} unit(s): only {outstanding} unit(s) outstanding against this dispatch. An authorized exception is required.",
            )
        if not req.exception_reason or not req.exception_reason.strip():
            raise HTTPException(
                status_code=400,
                detail="An exception reason must be documented when receiving more than the outstanding dispatched quantity.",
            )

    now = datetime.datetime.utcnow()

    # Resolve or create Return Inward DC
    in_dc = None
    if req.inward_dc_id:
        in_dc = db.query(InwardDC).filter(
            (InwardDC.id == req.inward_dc_id) | (InwardDC.dc_number == req.inward_dc_id)
        ).first()
        if not in_dc:
            raise HTTPException(status_code=404, detail=f"Inward DC '{req.inward_dc_id}' not found")
        if not check_location_permission(user, in_dc.receiving_location_id):
            raise HTTPException(status_code=403, detail="Not authorized to record returns on an Inward DC at another facility.")
    else:
        dc_num = req.return_dc_number.strip() if req.return_dc_number and req.return_dc_number.strip() else None
        if dc_num:
            in_dc = db.query(InwardDC).filter(InwardDC.dc_number == dc_num).first()
            if in_dc and not check_location_permission(user, in_dc.receiving_location_id):
                raise HTTPException(status_code=403, detail="Not authorized to record returns on an Inward DC at another facility.")
        if not in_dc:
            if not dc_num:
                dc_num = f"IN/RET/{now.strftime('%y%m%d')}/{uuid.uuid4().hex[:5].upper()}"
            vendor_id = (
                alloc.destination_party_id
                if alloc and alloc.destination_party_id
                else (alloc.dc_item.outward_dc.vendor_id if alloc and alloc.dc_item and alloc.dc_item.outward_dc else unit.supplier_id or _ensure_default_party(db))
            )
            in_dc = InwardDC(
                id=_new_id("IN-DC-RET"),
                dc_number=dc_num,
                client_id=unit.client_id,
                vendor_id=vendor_id,
                receiving_location_id=receiving_loc_id,
                received_date=req.received_date or now,
                purpose=f"Return Receipt{(f' (Ref Dispatch {alloc.dc_item.outward_dc.dc_number})' if alloc and alloc.dc_item and alloc.dc_item.outward_dc else '')}",
                status="Completed",
                remarks=req.remarks,
                created_by=user.id,
                created_at=now,
            )
            db.add(in_dc)
            db.flush()

    in_dc_item = (
        db.query(InwardDCItem)
        .filter(InwardDCItem.inward_dc_id == in_dc.id, InwardDCItem.catalog_id == unit.catalog_id)
        .first()
    )
    if not in_dc_item:
        in_dc_item = InwardDCItem(
            inward_dc_id=in_dc.id,
            catalog_id=unit.catalog_id,
            expected_quantity=req.quantity_received,
            item_purpose="Return Inward Receipt",
            remarks=req.remarks,
        )
        db.add(in_dc_item)
        db.flush()

    rec_id = _new_id("REC")
    insp_status = "Passed" if req.condition == "OK" else "Pending"
    receipt = InwardUnitReceipt(
        id=rec_id,
        inward_dc_item_id=in_dc_item.id,
        part_unit_id=unit.id,
        received_date=req.received_date or now,
        quantity_received=req.quantity_received,
        condition=req.condition,
        inspection_status=insp_status,
        inspection_notes=req.remarks,
        inspected_by=user.id if insp_status == "Passed" else None,
        received_by=user.id,
        is_dispatched=False,
        outward_allocation_id=alloc.id if alloc else None,
        from_location_id=alloc.dc_item.outward_dc.from_location_id if alloc and alloc.dc_item and alloc.dc_item.outward_dc else unit.current_location_id,
        remarks=req.remarks,
        is_exception=req.is_exception,
        exception_reason=req.exception_reason,
        exception_approved_by=user.id if req.is_exception else None,
        created_at=now,
    )
    db.add(receipt)
    db.flush()

    # Update allocation cumulative returned qty
    if alloc:
        alloc.quantity_returned = (getattr(alloc, "quantity_returned", 0) or 0) + req.quantity_received
        if alloc.quantity_returned >= (getattr(alloc, "quantity_dispatched", 1) or 1):
            alloc.status = "Returned"
        else:
            alloc.status = "Partially Returned"

    before_status = unit.current_status
    if req.resulting_status and req.resulting_status in VALID_LIFECYCLE_STATUSES:
        after_status = req.resulting_status
    elif req.condition == "Damaged":
        after_status = "Quarantined"
    elif req.condition == "Short":
        after_status = "Under Inspection"
    else:
        after_status = "Available"

    unit.current_status = after_status
    unit.current_location_id = receiving_loc_id
    if req.storage_location:
        unit.storage_location = req.storage_location
    unit.custodian_id = user.id
    unit.custodian_name = req.custodian_name or user.name

    source_text = (
        alloc.destination_party.name
        if alloc and alloc.destination_party
        else (in_dc.vendor.name if in_dc.vendor else "External Party")
    )
    dest_text = f"{loc.name}{f' ({unit.storage_location})' if unit.storage_location else ''}"

    movement = StockMovement(
        part_unit_id=unit.id,
        movement_type="RETURN",
        to_location_id=receiving_loc_id,
        source_location_text=source_text,
        destination_location_text=dest_text,
        reference_type="inward_dc",
        reference_id=in_dc.dc_number,
        inward_dc_id=in_dc.id,
        outward_dc_id=alloc.dc_item.outward_dc.id if alloc and alloc.dc_item and alloc.dc_item.outward_dc else None,
        receipt_id=receipt.id,
        allocation_id=alloc.id if alloc else None,
        purpose=in_dc.purpose or "Return Receipt",
        quantity=req.quantity_received,
        condition=req.condition,
        is_adjustment=req.is_exception,
        adjustment_reason=req.exception_reason if req.is_exception else None,
        before_status=before_status,
        after_status=after_status,
        performed_by=user.id,
        timestamp=req.received_date or now,
        notes=(
            f"Returned {req.quantity_received} unit(s) on {in_dc.dc_number} ({req.condition})"
            + (f" [EXCEPTION: {req.exception_reason}]" if req.is_exception else "")
            + (f" — {req.remarks}" if req.remarks else "")
        ),
    )
    db.add(movement)

    if req.is_exception:
        db.add(
            Alert(
                id=f"ALT-{uuid.uuid4().hex[:8].upper()}",
                type="return_exception",
                part_unit_id=unit.id,
                message=f"Return over-quantity exception on {unit.uid}: received {req.quantity_received} vs {outstanding} outstanding. Reason: {req.exception_reason}",
                severity="warning",
                raised_at=now,
            )
        )

    db.commit()
    db.refresh(unit)

    log_audit(
        db,
        user.id,
        "QR_RETURN_RECEIPT",
        "PartUnit",
        unit.uid,
        before={"status": before_status},
        after={
            "status": after_status,
            "inward_dc": in_dc.dc_number,
            "receipt_id": receipt.id,
            "outward_allocation_id": alloc.id if alloc else None,
            "quantity_received": req.quantity_received,
            "is_exception": req.is_exception,
        },
    )
    log_security_event(
        EVENT_RETURN, "success", user=user, request=request, resource_type="PartUnit", resource_id=unit.uid,
        detail=f"quantity={req.quantity_received} dc={in_dc.dc_number} exception={req.is_exception}",
    )
    await manager.broadcast({
        "type": "stock_movement",
        "uid": unit.uid,
        "movement_type": "RETURN",
        "status": unit.current_status,
    }, location_id=receiving_loc_id)

    remaining_outstanding = max(0, (getattr(alloc, "quantity_dispatched", 1) or 1) - (getattr(alloc, "quantity_returned", 0) or 0)) if alloc else 0
    return {
        "status": "success",
        "uid": unit.uid,
        "receipt_id": receipt.id,
        "inward_dc_id": in_dc.id,
        "dc_number": in_dc.dc_number,
        "outward_allocation_id": alloc.id if alloc else None,
        "quantity_received": req.quantity_received,
        "remaining_outstanding": remaining_outstanding,
        "allocation_status": alloc.status if alloc else None,
        "current_status": unit.current_status,
        "current_location_id": unit.current_location_id,
        "is_exception": req.is_exception,
        "message": f"Return receipt {receipt.id} recorded for {unit.uid} ({req.quantity_received} unit(s))",
    }


@router.post("/{uid}/lifecycle", response_model=Dict[str, Any])
async def update_part_unit_lifecycle(
    uid: str,
    req: PartUnitLifecycleRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_staff_or_admin),
):
    """Handles inspections, location transfers, status transitions, and traceable stock adjustments without overwriting history."""
    rate_limit("lifecycle", 240, 60, key="user")(request, user)
    unit = (
        db.query(PartUnit)
        .filter(PartUnit.id == _get_scoped_unit(db, user, uid, hide=False).id)
        .with_for_update()
        .first()
    )
    if not unit:
        raise HTTPException(status_code=404, detail=f"Part unit '{uid}' not found")

    target_loc_id = req.location_id or unit.current_location_id
    if not check_location_permission(user, unit.current_location_id) and not check_location_permission(user, target_loc_id):
        raise HTTPException(status_code=403, detail="Not authorized for this facility")

    now = datetime.datetime.utcnow()
    before_status = unit.current_status
    from_loc_id = unit.current_location_id
    action = req.action.lower()
    movement_type = "STATUS_CHANGE"
    is_adj = False
    qty = req.quantity if req.quantity is not None else (unit.quantity or 1)

    if action == "inspect":
        movement_type = "INSPECTION"
        verdict = (req.inspection_result or "Passed").title()
        if verdict == "Passed":
            unit.current_status = req.new_status or "Available"
        elif verdict == "Rejected":
            unit.current_status = req.new_status or "Quarantined"
        elif verdict == "Rework":
            unit.current_status = req.new_status or "Under Repair"
        else:
            unit.current_status = req.new_status or "Under Inspection"
    elif action == "transfer":
        movement_type = "TRANSFER"
        if req.location_id:
            if not db.query(Location).filter(Location.id == req.location_id).first():
                raise HTTPException(status_code=400, detail=f"Location '{req.location_id}' not found")
            unit.current_location_id = req.location_id
        if req.storage_location is not None:
            unit.storage_location = req.storage_location
        if req.custodian_name is not None:
            unit.custodian_name = req.custodian_name
        if req.new_status and req.new_status in VALID_LIFECYCLE_STATUSES:
            unit.current_status = req.new_status
    elif action == "adjustment":
        movement_type = "ADJUSTMENT"
        is_adj = True
        if not req.reason or not req.reason.strip():
            raise HTTPException(status_code=400, detail="A documented adjustment reason is required.")
        if req.quantity is not None:
            if req.quantity < 0:
                raise HTTPException(status_code=400, detail="Quantity cannot be negative.")
            unit.quantity = req.quantity
        if req.new_status:
            if req.new_status not in VALID_LIFECYCLE_STATUSES:
                raise HTTPException(status_code=400, detail=f"Invalid status '{req.new_status}'")
            unit.current_status = req.new_status
    else:
        if not req.new_status or req.new_status not in VALID_LIFECYCLE_STATUSES:
            raise HTTPException(status_code=400, detail=f"Valid new_status required. Allowed: {sorted(VALID_LIFECYCLE_STATUSES)}")
        unit.current_status = req.new_status
        if req.storage_location is not None:
            unit.storage_location = req.storage_location
        if req.custodian_name is not None:
            unit.custodian_name = req.custodian_name

    movement = StockMovement(
        part_unit_id=unit.id,
        movement_type=movement_type,
        from_location_id=from_loc_id,
        to_location_id=unit.current_location_id,
        source_location_text=from_loc_id,
        destination_location_text=f"{unit.current_location_id}{f' / {unit.storage_location}' if unit.storage_location else ''}",
        reference_type=action,
        reference_id=unit.uid,
        purpose=req.purpose or f"Lifecycle {action}",
        quantity=qty,
        condition=req.condition or (req.inspection_result if action == "inspect" else None),
        is_adjustment=is_adj,
        adjustment_reason=req.reason,
        before_status=before_status,
        after_status=unit.current_status,
        performed_by=user.id,
        timestamp=now,
        notes=req.notes or req.reason or f"{action.title()} updated status to {unit.current_status}",
    )
    db.add(movement)
    db.commit()
    db.refresh(unit)

    log_audit(
        db,
        user.id,
        f"UNIT_{movement_type}",
        "PartUnit",
        unit.uid,
        before={"status": before_status, "location": from_loc_id},
        after={"status": unit.current_status, "location": unit.current_location_id, "quantity": unit.quantity},
    )
    log_security_event(
        EVENT_SCAN_RECORDED, "success", user=user, request=request, resource_type="PartUnit", resource_id=unit.uid,
        detail=f"lifecycle action={action}",
    )
    await manager.broadcast({
        "type": "stock_movement",
        "uid": unit.uid,
        "movement_type": movement_type,
        "status": unit.current_status,
    }, location_id=unit.current_location_id)

    return {
        "status": "success",
        "uid": unit.uid,
        "movement_type": movement_type,
        "before_status": before_status,
        "current_status": unit.current_status,
        "current_location_id": unit.current_location_id,
        "storage_location": unit.storage_location,
        "custodian_name": unit.custodian_name,
        "quantity": unit.quantity,
    }


@router.get("/{uid}/qr.png")
def get_part_unit_qr_png(
    uid: str,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Returns crisp QR image preview (does not record a thermal label print event)."""
    rate_limit("qr-image", 120, 60, key="user")(request, user)
    unit = _get_scoped_unit(db, user, uid)
    buf = generate_qr_image_bytes(unit.qr_payload or unit.uid)
    return Response(content=buf.getvalue(), media_type="image/png")


@router.get("/{uid}/label-history", response_model=List[Dict[str, Any]])
def get_label_print_history(
    uid: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    unit = _get_scoped_unit(db, user, uid)
    return [
        {
            "id": lh.id,
            "part_unit_id": lh.part_unit_id,
            "printed_by": lh.printer.name if lh.printer else lh.printed_by,
            "printed_by_id": lh.printed_by,
            "printed_at": str(lh.printed_at)[:19],
            "copy_type": lh.copy_type,
            "code_type": lh.code_type,
            "format": lh.format,
            "reason": lh.reason,
        }
        for lh in unit.label_history
    ]


@router.get("/{uid}/label.pdf")
def get_part_unit_label_pdf(
    uid: str,
    request: Request,
    width_mm: float = Query(50.0, ge=20, le=150),
    height_mm: float = Query(30.0, ge=10, le=100),
    code_type: str = Query("QR", pattern=r"^(?i:qr|datamatrix)$"),
    reason: Optional[str] = Query(None, max_length=200),
    db: Session = Depends(get_db),
    user: User = Depends(require_staff_or_admin),
):
    # PDF rendering is comparatively expensive: bound how often one account can request it.
    rate_limit("label-pdf", 60, 60, key="user")(request, user)
    unit = _get_scoped_unit(db, user, uid)

    # Ensure opaque signed PT2 payload exists
    if not unit.qr_token:
        unit.qr_token = generate_qr_token()
        unit.qr_payload = build_secure_qr_payload(unit.qr_token, settings.QR_HMAC_SECRET)
        unit.qr_generated_at = datetime.datetime.utcnow()
        unit.qr_version = "PT2"
        db.commit()

    # Record print/reprint event
    _record_label_print(
        db,
        unit,
        user,
        code_type=code_type,
        label_format=f"{int(width_mm)}x{int(height_mm)}mm",
        reason=reason,
    )

    catalog = unit.catalog
    part_data = {
        "id": unit.uid,
        "part_number": catalog.part_number if catalog else unit.uid,
        "revision": catalog.revision if catalog else "A",
        "name": catalog.name if catalog else "Mechanical Part",
        "material": catalog.material if catalog else "Steel",
        "lot": unit.lot_number,
        "serial": unit.serial_number,
        "quantity": unit.quantity or 1,
        "origin_location": unit.current_location_id,
        "manufactured_on": unit.created_at.strftime("%Y%m%d") if unit.created_at else "20261101",
    }
    pdf_bytes = generate_single_label_pdf(
        part_data=part_data,
        qr_payload=unit.qr_payload or unit.uid,
        width_mm=width_mm,
        height_mm=height_mm,
        code_type=code_type,
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=label_{safe_filename_part(unit.uid)}.pdf"},
    )
