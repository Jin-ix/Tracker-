import datetime
import re
import uuid
from fastapi import APIRouter, Depends, HTTPException, Request, status, Query, Response
from sqlalchemy import func
from sqlalchemy.orm import Session
from typing import List, Optional, Dict, Any
from app.database import get_db
from app.models import (
    OutwardDC, OutwardDCItem, OutwardUnitAllocation, InwardUnitReceipt,
    PartCatalog, PartUnit, BusinessParty, Location, User, StockMovement, PartStatus
)
from app.schemas import OutwardDCCreate, OutwardUnitAllocationCreate
from app.rbac import get_current_user, require_staff_or_admin, check_location_permission, can_read_record, scope_to_user_locations
from app.audit import log_audit
from app.pdf_generator import generate_delivery_challan_pdf
from app.routers.business_parties import resolve_or_create_business_party
from app.security.ids import clean_search, safe_filename_part
from app.security.logging import EVENT_DISPATCH, EVENT_OUTWARD_CREATED, log_security_event
from app.security.rate_limit import rate_limit

router = APIRouter(prefix="/outward-dcs", tags=["outward-dcs"])

def generate_outward_dc_number(db: Session) -> str:
    now = datetime.datetime.utcnow()
    fy = f"{now.year % 100:02d}-{(now.year + 1) % 100:02d}"
    prefix = f"OUT/{fy}/"
    latest = db.query(OutwardDC).filter(OutwardDC.dc_number.like(f"{prefix}%")).order_by(OutwardDC.dc_number.desc()).first()
    if latest:
        try:
            seq = int(latest.dc_number.split("/")[-1]) + 1
        except Exception:
            seq = 1
    else:
        seq = 1
    return f"{prefix}{seq:04d}"

@router.get("", response_model=List[Dict[str, Any]])
def list_outward_dcs(
    status_filter: Optional[str] = Query(None, alias="status", max_length=30),
    vendor_id: Optional[str] = Query(None, max_length=64),
    from_location_id: Optional[str] = Query(None, max_length=64),
    search: Optional[str] = Query(None, max_length=100, description="Search DC number, transporter, vehicle"),
    skip: int = Query(0, ge=0, le=1000000),
    limit: int = Query(50, ge=1, le=500),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    query = scope_to_user_locations(db.query(OutwardDC), user, OutwardDC.from_location_id)
    if status_filter:
        query = query.filter(OutwardDC.status == status_filter)
    if vendor_id:
        query = query.filter(OutwardDC.vendor_id == vendor_id)
    if from_location_id:
        query = query.filter(OutwardDC.from_location_id == from_location_id)
    if search:
        s = f"%{clean_search(search)}%"
        query = query.filter(
            (OutwardDC.dc_number.ilike(s, escape="\\")) | (OutwardDC.transporter.ilike(s, escape="\\")) | (OutwardDC.vehicle_number.ilike(s, escape="\\"))
        )
    
    dcs = query.order_by(OutwardDC.dispatch_date.desc()).offset(skip).limit(limit).all()
    out = []
    for dc in dcs:
        total_requested = sum(itm.requested_quantity for itm in dc.items)
        total_allocated = sum(len(itm.allocations) for itm in dc.items)
        out.append({
            "id": dc.id,
            "dc_number": dc.dc_number,
            "client_id": dc.client_id,
            "client_name": dc.client.name if dc.client else None,
            "vendor_id": dc.vendor_id,
            "vendor_name": dc.vendor.name if dc.vendor else "Unknown Destination",
            "from_location_id": dc.from_location_id,
            "from_location_name": dc.from_location.name if dc.from_location else dc.from_location_id,
            "dispatch_date": str(dc.dispatch_date)[:10],
            "expected_return_date": str(dc.expected_return_date)[:10] if dc.expected_return_date else None,
            "purpose": dc.purpose,
            "status": dc.status,
            "total_items": len(dc.items),
            "total_requested": total_requested,
            "total_allocated": total_allocated,
            "transporter": dc.transporter,
            "vehicle_number": dc.vehicle_number,
            "driver_name": dc.driver_name,
            "driver_phone": dc.driver_phone,
            "eway_bill_number": dc.eway_bill_number,
            "created_by": dc.creator.name if dc.creator else dc.created_by,
            "created_at": dc.created_at
        })
    return out

def _resolve_from_location_id(db: Session, user: User, requested_loc: Optional[str]) -> str:
    """Resolve dispatch facility when omitted and validate authorization."""
    if requested_loc:
        loc = db.query(Location).filter(Location.id == requested_loc, Location.active == True).first()  # noqa: E712
        if not loc:
            raise HTTPException(status_code=400, detail=f"Dispatch facility '{requested_loc}' not found")
        if not check_location_permission(user, loc.id):
            raise HTTPException(status_code=403, detail="You are not authorized to dispatch materials from this facility.")
        return loc.id

    candidates = [loc_id for loc_id in (user.assigned_locations or []) if loc_id]
    if candidates:
        loc = db.query(Location).filter(Location.id.in_(candidates), Location.active == True).order_by(Location.id.asc()).first()  # noqa: E712
        if loc and check_location_permission(user, loc.id):
            return loc.id

    fallback = db.query(Location).filter(Location.active == True).order_by(Location.id.asc()).first()  # noqa: E712
    if fallback and check_location_permission(user, fallback.id):
        return fallback.id
    raise HTTPException(status_code=403, detail="No authorized dispatch facility is configured for your account.")


@router.post("", response_model=Dict[str, Any], status_code=status.HTTP_201_CREATED)
def create_outward_dc(
    dc_in: OutwardDCCreate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_staff_or_admin)
):
    rate_limit("outward-dc-create", 60, 60, key="user")(request, user)
    from_location_id = _resolve_from_location_id(db, user, dc_in.from_location_id)
    vendor = resolve_or_create_business_party(
        db,
        dc_in.vendor_id,
        dc_in.destination_party_name,
        user.id,
        default_type="both",
        source="outward_dc",
        required_label="Destination party",
    )

    if dc_in.client_id:
        client = db.query(BusinessParty).filter(BusinessParty.id == dc_in.client_id).first()
        if not client:
            raise HTTPException(status_code=400, detail="Invalid client selected")

    dc_num = dc_in.dc_number.strip() if dc_in.dc_number else generate_outward_dc_number(db)
    existing = db.query(OutwardDC).filter(OutwardDC.dc_number == dc_num).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"Outward DC number '{dc_num}' already exists")

    dc_id = f"OUT-DC-{datetime.datetime.utcnow().strftime('%Y%m%d%H%M%S%f')}"
    dc = OutwardDC(
        id=dc_id,
        dc_number=dc_num,
        client_id=dc_in.client_id,
        vendor_id=vendor.id,
        from_location_id=from_location_id,
        dispatch_date=dc_in.dispatch_date or datetime.datetime.utcnow(),
        expected_return_date=dc_in.expected_return_date,
        purpose=dc_in.purpose or "Delivery Challan / External Processing",
        status="Draft",
        transporter=dc_in.transporter,
        vehicle_number=dc_in.vehicle_number,
        driver_name=dc_in.driver_name,
        driver_phone=dc_in.driver_phone,
        eway_bill_number=dc_in.eway_bill_number,
        remarks=dc_in.remarks,
        created_by=user.id,
        created_at=datetime.datetime.utcnow()
    )
    db.add(dc)
    db.flush()

    for itm_in in dc_in.items:
        catalog = db.query(PartCatalog).filter(PartCatalog.id == itm_in.catalog_id).first()
        if not catalog:
            catalog = db.query(PartCatalog).filter(PartCatalog.part_number == itm_in.catalog_id).first()
        if not catalog:
            raise HTTPException(status_code=400, detail=f"Invalid part catalog '{itm_in.catalog_id}'")

        item = OutwardDCItem(
            outward_dc_id=dc.id,
            catalog_id=catalog.id,
            requested_quantity=itm_in.requested_quantity,
            item_purpose=itm_in.item_purpose,
            remarks=itm_in.remarks
        )
        db.add(item)

    db.commit()
    db.refresh(dc)

    log_audit(db, user.id, "CREATE_OUTWARD_DC", "OutwardDC", dc.id, after={"dc_number": dc.dc_number, "vendor_id": vendor.id})
    log_security_event(EVENT_OUTWARD_CREATED, "success", user=user, request=request, resource_type="OutwardDC", resource_id=dc.id,
                        detail=f"dc_number={dc.dc_number} items={len(dc.items)}")
    return {
        "id": dc.id,
        "dc_number": dc.dc_number,
        "vendor_id": dc.vendor_id,
        "vendor_name": vendor.name,
        "from_location_id": dc.from_location_id,
        "status": dc.status,
        "message": "Outward DC created successfully",
        "items": [{"id": itm.id, "catalog_id": itm.catalog_id, "requested_quantity": itm.requested_quantity} for itm in dc.items]
    }

@router.get("/eligible-units/{catalog_id}", response_model=List[Dict[str, Any]])
def get_eligible_units_for_dispatch(
    catalog_id: str,
    from_location_id: str = Query(..., max_length=64),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """Returns physical units eligible for outward dispatch:
    - Must be at the specified facility (from_location_id)
    - Must have status = 'In Stock'
    - Must have an active, undispatched inward receipt (is_dispatched == False)"""
    if not can_read_record(user, from_location_id):
        raise HTTPException(status_code=403, detail="You are not authorized to view units at this facility.")
    catalog = db.query(PartCatalog).filter((PartCatalog.id == catalog_id) | (PartCatalog.part_number == catalog_id)).first()
    if not catalog:
        raise HTTPException(status_code=404, detail="Part catalog not found")

    units = db.query(PartUnit).filter(
        PartUnit.catalog_id == catalog.id,
        PartUnit.current_location_id == from_location_id,
        PartUnit.current_status.in_(["In Stock", "Available", "Received"])
    ).limit(500).all()

    eligible = []
    for u in units:
        # Find latest inward receipt where is_dispatched == False
        latest_rec = db.query(InwardUnitReceipt).filter(
            InwardUnitReceipt.part_unit_id == u.id,
            InwardUnitReceipt.is_dispatched == False
        ).order_by(InwardUnitReceipt.received_date.desc()).first()

        if latest_rec:
            in_dc = latest_rec.dc_item.inward_dc if latest_rec.dc_item else None
            eligible.append({
                "part_unit_id": u.id,
                "uid": u.uid,
                "serial_number": u.serial_number,
                "lot_number": u.lot_number,
                "current_status": u.current_status,
                "inward_unit_receipt_id": latest_rec.id,
                "inward_dc_number": in_dc.dc_number if in_dc else "N/A",
                "received_date": str(latest_rec.received_date)[:10],
                "condition": latest_rec.condition
            })

    return eligible

@router.post("/{dc_id}/allocations", response_model=Dict[str, Any], status_code=status.HTTP_201_CREATED)
@router.post("/{dc_id}/allocate", response_model=Dict[str, Any], status_code=status.HTTP_201_CREATED)
def allocate_unit_to_outward_dc(
    dc_id: str,
    alloc_in: OutwardUnitAllocationCreate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_staff_or_admin)
):
    """Allocates an individual physical unit to an Outward DC item.
    Enforces strict rules:
    1. Every outward allocation must reference the exact inward receipt from which the unit originated.
    2. A particular inward receipt must not be dispatched more than once!
    3. Unit must be currently 'In Stock' at the dispatch facility.
    4. Unit cannot be dispatched twice concurrently."""
    rate_limit("allocate", 120, 60, key="user")(request, user)
    dc = db.query(OutwardDC).filter((OutwardDC.id == dc_id) | (OutwardDC.dc_number == dc_id)).first()
    if not dc:
        raise HTTPException(status_code=404, detail="Outward DC not found")
    
    if not check_location_permission(user, dc.from_location_id):
        raise HTTPException(status_code=403, detail="Not authorized to dispatch from this facility.")

    item = db.query(OutwardDCItem).filter(OutwardDCItem.id == alloc_in.outward_dc_item_id, OutwardDCItem.outward_dc_id == dc.id).first()
    if not item:
        raise HTTPException(status_code=400, detail="Outward DC line item not found")

    existing_item_allocs = db.query(OutwardUnitAllocation).filter(
        OutwardUnitAllocation.outward_dc_item_id == item.id,
        OutwardUnitAllocation.status != "Cancelled",
    ).count()
    if existing_item_allocs >= item.requested_quantity:
        raise HTTPException(
            status_code=400,
            detail=f"Outward DC line item already fulfilled requested quantity ({existing_item_allocs}/{item.requested_quantity})."
        )

    unit = (
        db.query(PartUnit)
        .filter((PartUnit.id == alloc_in.part_unit_id) | (PartUnit.uid == alloc_in.part_unit_id))
        .with_for_update()
        .first()
    )
    if not unit:
        raise HTTPException(status_code=404, detail=f"Part unit '{alloc_in.part_unit_id}' not found")

    if unit.catalog_id != item.catalog_id:
        raise HTTPException(
            status_code=400,
            detail=f"Unit {unit.uid} belongs to catalog '{unit.catalog_id}', not line item catalog '{item.catalog_id}'."
        )

    if unit.current_location_id != dc.from_location_id:
        raise HTTPException(status_code=400, detail=f"Unit {unit.uid} is at {unit.current_location_id}, cannot dispatch from {dc.from_location_id}")

    if unit.current_status not in ["In Stock", "Available", "Received"]:
        raise HTTPException(status_code=400, detail=f"Unit {unit.uid} is currently '{unit.current_status}'. Only 'In Stock' or 'Available' units can be dispatched.")

    # Validate source inward receipt (row-locked against concurrent double-dispatch)
    receipt = (
        db.query(InwardUnitReceipt)
        .filter(InwardUnitReceipt.id == alloc_in.inward_unit_receipt_id)
        .with_for_update()
        .first()
    )
    if not receipt:
        raise HTTPException(status_code=404, detail=f"Inward receipt '{alloc_in.inward_unit_receipt_id}' not found")

    if receipt.part_unit_id != unit.id:
        raise HTTPException(status_code=400, detail="The specified inward receipt does not belong to this part unit")

    # RULE: A particular inward receipt must not be dispatched more than once!
    if receipt.is_dispatched:
        raise HTTPException(status_code=400, detail=f"This inward receipt ({receipt.id}) has already been dispatched. Duplicate dispatch prohibited.")

    # Check if unit is already allocated on an active outward DC
    existing_alloc = db.query(OutwardUnitAllocation).filter(
        OutwardUnitAllocation.part_unit_id == unit.id,
        OutwardUnitAllocation.status.in_(["Allocated", "Dispatched"])
    ).first()
    if existing_alloc:
        raise HTTPException(status_code=400, detail=f"Unit {unit.uid} is already allocated on Outward DC item {existing_alloc.outward_dc_item_id}")

    # Create allocation
    alloc_id = f"ALC-{datetime.datetime.utcnow().strftime('%Y%m%d%H%M%S%f')[:17]}"

    # Atomic guards (single statements): the unit leaves its eligible state and the source
    # receipt is marked dispatched only if no concurrent request has already done so.
    claimed_unit = (
        db.query(PartUnit)
        .filter(PartUnit.id == unit.id, PartUnit.current_status == unit.current_status)
        .update({"current_status": "In Transit"}, synchronize_session=False)
    )
    if claimed_unit != 1:
        db.rollback()
        raise HTTPException(status_code=409, detail=f"Unit {unit.uid} is no longer available for dispatch.")
    claimed_receipt = (
        db.query(InwardUnitReceipt)
        .filter(InwardUnitReceipt.id == receipt.id, InwardUnitReceipt.is_dispatched == False)  # noqa: E712
        .update({"is_dispatched": True}, synchronize_session=False)
    )
    if claimed_receipt != 1:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail=f"This inward receipt ({receipt.id}) has already been dispatched. Duplicate dispatch prohibited.",
        )

    allocation = OutwardUnitAllocation(
        id=alloc_id,
        outward_dc_item_id=item.id,
        part_unit_id=unit.id,
        inward_unit_receipt_id=receipt.id,
        allocated_date=datetime.datetime.utcnow(),
        quantity_dispatched=1,
        quantity_returned=0,
        purpose=item.item_purpose or dc.purpose,
        destination_party_id=dc.vendor_id,
        status="Dispatched",
        allocated_by=user.id,
        created_at=datetime.datetime.utcnow()
    )
    db.add(allocation)

    # Mark source receipt as dispatched (already applied atomically above)
    receipt.is_dispatched = True

    # Update physical unit status to In Transit (already applied atomically above)
    before_status = unit.current_status
    unit.current_status = "In Transit"

    # Log immutable stock movement
    movement = StockMovement(
        part_unit_id=unit.id,
        movement_type="OUTWARD",
        from_location_id=dc.from_location_id,
        destination_location_text=dc.vendor.name if dc.vendor else dc.vendor_id,
        reference_type="outward_dc",
        reference_id=dc.dc_number,
        outward_dc_id=dc.id,
        allocation_id=allocation.id,
        receipt_id=receipt.id,
        purpose=item.item_purpose or dc.purpose,
        quantity=1,
        condition="OK",
        before_status=before_status,
        after_status=unit.current_status,
        performed_by=user.id,
        timestamp=datetime.datetime.utcnow(),
        notes=f"Dispatched on Outward DC {dc.dc_number} to {dc.vendor.name if dc.vendor else dc.vendor_id} (Ref Receipt: {receipt.id})"
    )
    db.add(movement)

    # Update Outward DC status
    dc.status = "Dispatched"

    db.commit()
    db.refresh(allocation)

    log_audit(db, user.id, "ALLOCATE_UNIT_DISPATCH", "OutwardUnitAllocation", allocation.id, after={"uid": unit.uid, "dc": dc.dc_number})
    log_security_event(EVENT_DISPATCH, "success", user=user, request=request, resource_type="PartUnit", resource_id=unit.uid,
                        detail=f"dc={dc.dc_number} receipt={receipt.id}")

    return {
        "allocation_id": allocation.id,
        "part_unit_id": unit.id,
        "uid": unit.uid,
        "dc_number": dc.dc_number,
        "source_receipt_id": receipt.id,
        "status": "Dispatched",
        "message": f"Unit {unit.uid} successfully allocated and dispatched on Outward DC {dc.dc_number}"
    }

@router.get("/{dc_id}", response_model=Dict[str, Any])
def get_outward_dc_detail(
    dc_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    dc = db.query(OutwardDC).filter((OutwardDC.id == dc_id) | (OutwardDC.dc_number == dc_id)).first()
    if not dc or not can_read_record(user, dc.from_location_id):
        raise HTTPException(status_code=404, detail="Outward DC not found")
    
    items_out = []
    total_requested = 0
    total_allocated = 0

    for itm in dc.items:
        cat = itm.catalog
        allocations = []
        for alc in itm.allocations:
            u = alc.part_unit
            allocations.append({
                "allocation_id": alc.id,
                "part_unit_id": alc.part_unit_id,
                "uid": u.uid if u else alc.part_unit_id,
                "serial_number": u.serial_number if u else "",
                "lot_number": u.lot_number if u else "",
                "source_receipt_id": alc.inward_unit_receipt_id,
                "allocated_date": str(alc.allocated_date)[:19] if alc.allocated_date else "",
                "status": alc.status,
                "allocated_by": alc.allocator.name if alc.allocator else alc.allocated_by
            })
        
        alc_count = len(allocations)
        total_requested += itm.requested_quantity
        total_allocated += alc_count

        items_out.append({
            "id": itm.id,
            "catalog_id": itm.catalog_id,
            "part_number": cat.part_number if cat else "",
            "part_name": cat.name if cat else "",
            "material": cat.material if cat else "",
            "revision": cat.revision if cat else "",
            "requested_quantity": itm.requested_quantity,
            "allocated_quantity": alc_count,
            "item_purpose": itm.item_purpose,
            "remarks": itm.remarks,
            "allocations": allocations
        })

    return {
        "id": dc.id,
        "dc_number": dc.dc_number,
        "client_id": dc.client_id,
        "client_name": dc.client.name if dc.client else None,
        "vendor_id": dc.vendor_id,
        "vendor_name": dc.vendor.name if dc.vendor else "Unknown Destination",
        "from_location_id": dc.from_location_id,
        "from_location_name": dc.from_location.name if dc.from_location else dc.from_location_id,
        "dispatch_date": str(dc.dispatch_date)[:10],
        "expected_return_date": str(dc.expected_return_date)[:10] if dc.expected_return_date else None,
        "purpose": dc.purpose,
        "status": dc.status,
        "transporter": dc.transporter,
        "vehicle_number": dc.vehicle_number,
        "driver_name": dc.driver_name,
        "driver_phone": dc.driver_phone,
        "eway_bill_number": dc.eway_bill_number,
        "remarks": dc.remarks,
        "created_by": dc.creator.name if dc.creator else dc.created_by,
        "created_at": dc.created_at,
        "total_requested": total_requested,
        "total_allocated": total_allocated,
        "items": items_out
    }

@router.get("/{dc_id}/challan.pdf")
def get_outward_dc_pdf(
    dc_id: str,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    rate_limit("challan-pdf", 60, 60, key="user")(request, user)
    dc = db.query(OutwardDC).filter((OutwardDC.id == dc_id) | (OutwardDC.dc_number == dc_id)).first()
    if not dc or not can_read_record(user, dc.from_location_id):
        raise HTTPException(status_code=404, detail="Outward DC not found")
    
    # Collect items for PDF
    pdf_items = []
    for itm in dc.items:
        for alc in itm.allocations:
            u = alc.part_unit
            cat = itm.catalog
            pdf_items.append({
                "part_id": u.uid if u else alc.part_unit_id,
                "part_number": cat.part_number if cat else "",
                "part_name": cat.name if cat else "",
                "lot": u.lot_number if u else "",
                "serial": u.serial_number if u else "",
                "quantity_sent": alc.quantity_dispatched or 1,
                "condition": "OK"
            })

    from app.models import SystemSetting
    company_row = db.query(SystemSetting).filter(SystemSetting.key == "company_details").first()
    company_details = company_row.value if company_row and isinstance(company_row.value, dict) else None

    pdf_bytes = generate_delivery_challan_pdf(
        shipment_data={
            "id": dc.id,
            "challan_number": dc.dc_number,
            "challan_date": dc.dispatch_date.strftime("%Y-%m-%d"),
            "vehicle_number": dc.vehicle_number or "",
            "driver_name": dc.driver_name or "",
            "driver_phone": dc.driver_phone or "",
            "transporter": dc.transporter or "Direct Delivery",
            "gst_number": dc.vendor.gst_number if dc.vendor else "",
            "eway_bill_number": dc.eway_bill_number or "",
            "remarks": dc.remarks or ""
        },
        items_data=pdf_items,
        from_loc_data={
            "id": dc.from_location_id,
            "name": dc.from_location.name if dc.from_location else dc.from_location_id,
            "address": dc.from_location.address if dc.from_location else "",
            "contact": dc.from_location.contact if dc.from_location else ""
        },
        to_loc_data={
            "id": dc.vendor_id,
            "name": dc.vendor.name if dc.vendor else dc.vendor_id,
            "address": dc.vendor.address if dc.vendor and dc.vendor.address else "",
            "contact": dc.vendor.contact_person if dc.vendor and dc.vendor.contact_person else ""
        },
        company_details=company_details
    )

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=DC_{safe_filename_part(dc.dc_number.replace('/', '_'))}.pdf"}
    )
