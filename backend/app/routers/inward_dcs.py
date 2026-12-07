import datetime
from fastapi import APIRouter, Depends, HTTPException, Request, status, Query
from sqlalchemy import text
from sqlalchemy.orm import Session
from typing import List, Optional, Dict, Any
from app.database import get_db
from app.models import (
    InwardDC, InwardDCItem, InwardUnitReceipt, PartCatalog, PartUnit,
    BusinessParty, Location, User, StockMovement, PartStatus, ItemCondition, QualityStatus,
    OutwardUnitAllocation
)
from app.schemas import InwardDCCreate, InwardDCOut, InwardUnitReceiptCreate, InwardUnitReceiptOut
from app.rbac import get_current_user, require_staff_or_admin, check_location_permission, can_read_record, scope_to_user_locations
from app.audit import log_audit
from app.config import settings
from app.qr_payload import generate_qr_token, build_secure_qr_payload
from app.routers.business_parties import resolve_or_create_business_party
from app.security.ids import clean_search
from app.security.logging import EVENT_INWARD_CREATED, EVENT_RETURN, log_security_event
from app.security.rate_limit import rate_limit

router = APIRouter(prefix="/inward-dcs", tags=["inward-dcs"])

def generate_inward_dc_number(db: Session) -> str:
    now = datetime.datetime.utcnow()
    fy = f"{now.year % 100:02d}-{(now.year + 1) % 100:02d}"
    prefix = f"IN/{fy}/"
    latest = db.query(InwardDC).filter(InwardDC.dc_number.like(f"{prefix}%")).order_by(InwardDC.dc_number.desc()).first()
    if latest:
        try:
            seq = int(latest.dc_number.split("/")[-1]) + 1
        except Exception:
            seq = 1
    else:
        seq = 1
    return f"{prefix}{seq:04d}"

@router.get("", response_model=List[Dict[str, Any]])
def list_inward_dcs(
    status_filter: Optional[str] = Query(None, alias="status", max_length=30),
    vendor_id: Optional[str] = Query(None, max_length=64),
    location_id: Optional[str] = Query(None, max_length=64),
    search: Optional[str] = Query(None, max_length=100, description="Search DC number or remarks"),
    skip: int = Query(0, ge=0, le=1000000),
    limit: int = Query(50, ge=1, le=500),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    query = scope_to_user_locations(db.query(InwardDC), user, InwardDC.receiving_location_id)
    if status_filter:
        query = query.filter(InwardDC.status == status_filter)
    if vendor_id:
        query = query.filter(InwardDC.vendor_id == vendor_id)
    if location_id:
        query = query.filter(InwardDC.receiving_location_id == location_id)
    if search:
        s = f"%{clean_search(search)}%"
        query = query.filter(
            (InwardDC.dc_number.ilike(s, escape="\\")) | (InwardDC.purpose.ilike(s, escape="\\")) | (InwardDC.remarks.ilike(s, escape="\\"))
        )
    
    dcs = query.order_by(InwardDC.received_date.desc()).offset(skip).limit(limit).all()
    out = []
    for dc in dcs:
        total_expected = sum(itm.expected_quantity for itm in dc.items)
        total_received = sum(len(itm.receipts) for itm in dc.items)
        out.append({
            "id": dc.id,
            "dc_number": dc.dc_number,
            "client_id": dc.client_id,
            "client_name": dc.client.name if dc.client else None,
            "vendor_id": dc.vendor_id,
            "vendor_name": dc.vendor.name if dc.vendor else "Unknown Vendor",
            "receiving_location_id": dc.receiving_location_id,
            "receiving_location_name": dc.receiving_location.name if dc.receiving_location else dc.receiving_location_id,
            "received_date": str(dc.received_date)[:10],
            "purpose": dc.purpose,
            "status": dc.status,
            "total_items": len(dc.items),
            "total_expected": total_expected,
            "total_received": total_received,
            "discrepancy": total_expected - total_received,
            "vehicle_number": dc.vehicle_number,
            "driver_name": dc.driver_name,
            "created_by": dc.creator.name if dc.creator else dc.created_by,
            "created_at": dc.created_at
        })
    return out

@router.post("", response_model=Dict[str, Any], status_code=status.HTTP_201_CREATED)
def create_inward_dc(
    dc_in: InwardDCCreate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_staff_or_admin)
):
    rate_limit("inward-dc-create", 60, 60, key="user")(request, user)
    if not check_location_permission(user, dc_in.receiving_location_id):
        raise HTTPException(status_code=403, detail="You are not authorized to create inward transactions at this facility.")

    vendor = resolve_or_create_business_party(
        db,
        dc_in.vendor_id,
        dc_in.vendor_name,
        user.id,
        default_type="vendor",
        source="inward_dc",
        required_label="Supplying vendor",
    )

    if dc_in.client_id:
        client = db.query(BusinessParty).filter(BusinessParty.id == dc_in.client_id).first()
        if not client:
            raise HTTPException(status_code=400, detail="Invalid client selected")

    dc_num = dc_in.dc_number.strip() if dc_in.dc_number else generate_inward_dc_number(db)
    existing = db.query(InwardDC).filter(InwardDC.dc_number == dc_num).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"Inward DC number '{dc_num}' already exists")

    dc_id = f"IN-DC-{datetime.datetime.utcnow().strftime('%Y%m%d%H%M%S%f')}"
    dc = InwardDC(
        id=dc_id,
        dc_number=dc_num,
        client_id=dc_in.client_id,
        vendor_id=vendor.id,
        receiving_location_id=dc_in.receiving_location_id,
        received_date=dc_in.received_date or datetime.datetime.utcnow(),
        purpose=dc_in.purpose or "Raw Material / Component Inward",
        status="Draft",
        vehicle_number=dc_in.vehicle_number,
        driver_name=dc_in.driver_name,
        transporter=dc_in.transporter,
        eway_bill_number=dc_in.eway_bill_number,
        remarks=dc_in.remarks,
        created_by=user.id,
        created_at=datetime.datetime.utcnow()
    )
    db.add(dc)
    db.flush()

    # Add items
    for itm_in in dc_in.items:
        catalog = db.query(PartCatalog).filter(PartCatalog.id == itm_in.catalog_id).first()
        if not catalog:
            catalog = db.query(PartCatalog).filter(PartCatalog.part_number == itm_in.catalog_id).first()
        if not catalog:
            raise HTTPException(status_code=400, detail=f"Invalid part catalog '{itm_in.catalog_id}'")

        item = InwardDCItem(
            inward_dc_id=dc.id,
            catalog_id=catalog.id,
            expected_quantity=itm_in.expected_quantity,
            item_purpose=itm_in.item_purpose,
            remarks=itm_in.remarks
        )
        db.add(item)

    db.commit()
    db.refresh(dc)

    log_audit(db, user.id, "CREATE_INWARD_DC", "InwardDC", dc.id, after={"dc_number": dc.dc_number, "vendor_id": vendor.id})
    log_security_event(EVENT_INWARD_CREATED, "success", user=user, request=request, resource_type="InwardDC", resource_id=dc.id,
                        detail=f"dc_number={dc.dc_number} items={len(dc.items)}")
    return {
        "id": dc.id,
        "dc_number": dc.dc_number,
        "vendor_id": dc.vendor_id,
        "vendor_name": vendor.name,
        "receiving_location_id": dc.receiving_location_id,
        "status": dc.status,
        "message": "Inward DC created successfully",
        "items": [{"id": itm.id, "catalog_id": itm.catalog_id, "expected_quantity": itm.expected_quantity} for itm in dc.items]
    }

@router.get("/{dc_id}", response_model=Dict[str, Any])
def get_inward_dc_detail(
    dc_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    dc = db.query(InwardDC).filter((InwardDC.id == dc_id) | (InwardDC.dc_number == dc_id)).first()
    if not dc or not can_read_record(user, dc.receiving_location_id):
        raise HTTPException(status_code=404, detail="Inward DC not found")
    
    items_out = []
    total_expected = 0
    total_received = 0

    for itm in dc.items:
        cat = itm.catalog
        receipts = []
        for rec in itm.receipts:
            unit = rec.part_unit
            receipts.append({
                "receipt_id": rec.id,
                "part_unit_id": rec.part_unit_id,
                "serial_number": unit.serial_number if unit else "",
                "lot_number": unit.lot_number if unit else "",
                "received_date": str(rec.received_date)[:19] if rec.received_date else "",
                "condition": rec.condition,
                "inspection_status": rec.inspection_status,
                "inspection_notes": rec.inspection_notes or "",
                "inspector": rec.inspector.name if rec.inspector else "N/A",
                "received_by": rec.receiver.name if rec.receiver else rec.received_by,
                "is_dispatched": rec.is_dispatched
            })
        
        rec_count = len(receipts)
        total_expected += itm.expected_quantity
        total_received += rec_count

        items_out.append({
            "id": itm.id,
            "catalog_id": itm.catalog_id,
            "part_number": cat.part_number if cat else "",
            "part_name": cat.name if cat else "",
            "material": cat.material if cat else "",
            "revision": cat.revision if cat else "",
            "expected_quantity": itm.expected_quantity,
            "received_quantity": rec_count,
            "outstanding_quantity": max(0, itm.expected_quantity - rec_count),
            "item_purpose": itm.item_purpose,
            "remarks": itm.remarks,
            "receipts": receipts
        })

    return {
        "id": dc.id,
        "dc_number": dc.dc_number,
        "client_id": dc.client_id,
        "client_name": dc.client.name if dc.client else None,
        "vendor_id": dc.vendor_id,
        "vendor_name": dc.vendor.name if dc.vendor else "Unknown Vendor",
        "receiving_location_id": dc.receiving_location_id,
        "receiving_location_name": dc.receiving_location.name if dc.receiving_location else dc.receiving_location_id,
        "received_date": str(dc.received_date)[:10],
        "purpose": dc.purpose,
        "status": dc.status,
        "vehicle_number": dc.vehicle_number,
        "driver_name": dc.driver_name,
        "transporter": dc.transporter,
        "eway_bill_number": dc.eway_bill_number,
        "remarks": dc.remarks,
        "created_by": dc.creator.name if dc.creator else dc.created_by,
        "created_at": dc.created_at,
        "total_expected": total_expected,
        "total_received": total_received,
        "discrepancy": total_expected - total_received,
        "items": items_out
    }

@router.post("/{dc_id}/receipts", response_model=Dict[str, Any], status_code=status.HTTP_201_CREATED)
def record_inward_unit_receipt(
    dc_id: str,
    rec_in: InwardUnitReceiptCreate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_staff_or_admin)
):
    """Record an individual unit receipt under an Inward DC.
    Actual inward quantity is derived from individual receipt records.
    A physical unit may be received again after being returned (retains same UID, creates new receipt event)."""
    rate_limit("inward-receipt", 120, 60, key="user")(request, user)
    if db.bind is not None and db.bind.dialect.name == "sqlite":
        # Auth lookup above opened a WAL read snapshot; close it and acquire a write lock
        # immediately so concurrent receipts for the same DC line are serialized strictly.
        db.commit()
        db.execute(text("BEGIN IMMEDIATE"))
    dc = db.query(InwardDC).filter((InwardDC.id == dc_id) | (InwardDC.dc_number == dc_id)).first()
    if not dc:
        raise HTTPException(status_code=404, detail="Inward DC not found")
    
    if not check_location_permission(user, dc.receiving_location_id):
        raise HTTPException(status_code=403, detail="Not authorized to process inward receipts at this facility.")

    # Lock the line item first, then count, so concurrent receipts for the same line are
    # serialised and cannot push the received quantity above the expected quantity.
    item = (
        db.query(InwardDCItem)
        .filter(InwardDCItem.id == rec_in.inward_dc_item_id, InwardDCItem.inward_dc_id == dc.id)
        .with_for_update()
        .first()
    )
    if not item:
        raise HTTPException(status_code=400, detail="Inward DC line item not found")

    existing_item_receipts = db.query(InwardUnitReceipt).filter(InwardUnitReceipt.inward_dc_item_id == item.id).count()
    if existing_item_receipts >= item.expected_quantity:
        raise HTTPException(
            status_code=400,
            detail=f"Inward DC line item already received full expected quantity ({existing_item_receipts}/{item.expected_quantity})."
        )

    catalog = item.catalog

    # Case A: Existing unit (either existing in DB or a returned unit)
    if rec_in.part_unit_id:
        unit = (
            db.query(PartUnit)
            .filter((PartUnit.id == rec_in.part_unit_id) | (PartUnit.uid == rec_in.part_unit_id))
            .with_for_update()
            .first()
        )
        if not unit:
            raise HTTPException(status_code=404, detail=f"Part unit '{rec_in.part_unit_id}' not found")
        if unit.catalog_id != item.catalog_id:
            raise HTTPException(
                status_code=400,
                detail=f"Unit '{unit.uid}' belongs to catalog '{unit.catalog_id}', not line item catalog '{item.catalog_id}'."
            )
        if unit.current_status in ["In Stock", "Available"]:
            raise HTTPException(
                status_code=400,
                detail=f"Unit '{unit.uid}' is already '{unit.current_status}' in inventory and cannot be received again until dispatched."
            )
        if unit.current_status in ["Lost", "Retired"]:
            raise HTTPException(
                status_code=400,
                detail=f"Unit '{unit.uid}' is '{unit.current_status}' and cannot be received via challan."
            )

        is_return = unit.current_status in ["Dispatched", "In Transit", "Returned"]
        if not is_return and not check_location_permission(user, unit.current_location_id):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Not authorized to receive a unit located at another facility.",
            )
        before_status = unit.current_status
        unit.current_location_id = dc.receiving_location_id
        unit.current_status = "In Stock" if rec_in.condition == "OK" else "Damaged" if rec_in.condition == "Damaged" else "Under Inspection"
        open_alloc = (
            db.query(OutwardUnitAllocation)
            .filter(
                OutwardUnitAllocation.part_unit_id == unit.id,
                OutwardUnitAllocation.status.in_(["Allocated", "Dispatched", "Partially Returned"]),
            )
            .order_by(OutwardUnitAllocation.created_at.desc())
            .first()
        )
        if open_alloc:
            open_alloc.quantity_returned = min(
                getattr(open_alloc, "quantity_dispatched", 1) or 1,
                (getattr(open_alloc, "quantity_returned", 0) or 0) + 1,
            )
            open_alloc.status = "Returned"
    else:
        # Case B: Register new unit with permanent UID
        if not rec_in.serial_number or not rec_in.lot_number:
            raise HTTPException(status_code=400, detail="Serial number and Lot number required to register unit receipt")
        
        from app.routers.part_units import generate_uid
        uid = generate_uid(db)
        now = datetime.datetime.utcnow()
        qr_token = generate_qr_token()
        qr = build_secure_qr_payload(qr_token, settings.QR_HMAC_SECRET)
        unit = PartUnit(
            id=uid,
            uid=uid,
            catalog_id=catalog.id,
            serial_number=rec_in.serial_number.strip(),
            lot_number=rec_in.lot_number.strip(),
            client_id=dc.client_id,
            supplier_id=dc.vendor_id,
            purpose=item.item_purpose or dc.purpose,
            received_date=now,
            quantity=1,
            current_status="In Stock" if rec_in.condition == "OK" else "Damaged" if rec_in.condition == "Damaged" else "Under Inspection",
            current_location_id=dc.receiving_location_id,
            custodian_id=user.id,
            custodian_name=user.name,
            qr_token=qr_token,
            qr_payload=qr,
            qr_generated_at=now,
            qr_version="PT2",
            created_by=user.id,
            created_at=now
        )
        db.add(unit)
        db.flush()
        is_return = False
        before_status = None

    # Create individual receipt record
    rec_id = f"REC-{datetime.datetime.utcnow().strftime('%Y%m%d%H%M%S%f')[:17]}"
    receipt = InwardUnitReceipt(
        id=rec_id,
        inward_dc_item_id=item.id,
        part_unit_id=unit.id,
        received_date=datetime.datetime.utcnow(),
        quantity_received=1,
        condition=rec_in.condition,
        inspection_status=rec_in.inspection_status,
        inspection_notes=rec_in.inspection_notes,
        inspected_by=user.id if rec_in.inspection_status != "Pending" else None,
        received_by=user.id,
        is_dispatched=False,
        created_at=datetime.datetime.utcnow()
    )
    db.add(receipt)
    db.flush()

    # Log immutable stock movement
    movement = StockMovement(
        part_unit_id=unit.id,
        movement_type="RETURN" if is_return else "INWARD",
        to_location_id=dc.receiving_location_id,
        reference_type="inward_dc",
        reference_id=dc.dc_number,
        inward_dc_id=dc.id,
        receipt_id=receipt.id,
        purpose=item.item_purpose or dc.purpose,
        quantity=1,
        condition=rec_in.condition,
        before_status=before_status,
        after_status=unit.current_status,
        performed_by=user.id,
        timestamp=datetime.datetime.utcnow(),
        notes=f"Received on Inward DC {dc.dc_number} ({rec_in.condition})"
    )
    db.add(movement)

    # Update DC status accurately from persisted receipt counts
    total_exp = sum(i.expected_quantity for i in dc.items)
    total_rec = (
        db.query(InwardUnitReceipt)
        .join(InwardDCItem, InwardUnitReceipt.inward_dc_item_id == InwardDCItem.id)
        .filter(InwardDCItem.inward_dc_id == dc.id)
        .count()
    )
    dc.status = "Completed" if total_rec >= total_exp else "Partial"

    db.commit()
    db.refresh(receipt)

    log_audit(db, user.id, "RECORD_UNIT_RECEIPT", "InwardUnitReceipt", receipt.id, after={"uid": unit.uid, "dc": dc.dc_number})
    log_security_event(
        EVENT_RETURN if is_return else EVENT_INWARD_CREATED, "success", user=user, request=request,
        resource_type="InwardUnitReceipt", resource_id=receipt.id, detail=f"uid={unit.uid} dc={dc.dc_number}",
    )

    return {
        "receipt_id": receipt.id,
        "part_unit_id": unit.id,
        "uid": unit.uid,
        "dc_number": dc.dc_number,
        "condition": receipt.condition,
        "status": dc.status,
        "message": f"Unit {unit.uid} successfully received on DC {dc.dc_number}"
    }
