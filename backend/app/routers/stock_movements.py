import datetime
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from sqlalchemy import func
from typing import List, Optional, Dict, Any
from app.database import get_db
from app.models import StockMovement, PartUnit, PartCatalog, Location, User
from app.schemas import StockMovementOut
from app.rbac import get_current_user, scope_to_user_locations, staff_location_ids

router = APIRouter(prefix="/stock-movements", tags=["stock-movements"])

VALID_MOVEMENT_TYPES = {"INWARD", "OUTWARD", "TRANSFER", "STATUS_CHANGE", "INSPECTION", "RETURN", "ADJUSTMENT", "SCRAP"}


@router.get("", response_model=List[Dict[str, Any]])
def list_stock_movements(
    part_unit_id: Optional[str] = Query(None, max_length=64, description="Filter by Part Unit UID"),
    movement_type: Optional[str] = Query(None, max_length=30, description="INWARD | OUTWARD | TRANSFER | RETURN | INSPECTION | ADJUSTMENT | STATUS_CHANGE"),
    location_id: Optional[str] = Query(None, max_length=64),
    reference_type: Optional[str] = Query(None, max_length=30),
    sort: str = Query("desc", pattern="^(asc|desc)$"),
    skip: int = Query(0, ge=0, le=1000000),
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """Retrieve immutable, chronological stock/part movement ledger."""
    query = scope_to_user_locations(db.query(StockMovement), user, StockMovement.from_location_id, StockMovement.to_location_id)
    if part_unit_id:
        query = query.filter(StockMovement.part_unit_id == part_unit_id)
    if movement_type:
        normalized = movement_type.upper()
        if normalized not in VALID_MOVEMENT_TYPES:
            raise HTTPException(status_code=422, detail=f"movement_type must be one of {sorted(VALID_MOVEMENT_TYPES)}")
        query = query.filter(StockMovement.movement_type == normalized)
    if location_id:
        query = query.filter((StockMovement.from_location_id == location_id) | (StockMovement.to_location_id == location_id))
    if reference_type:
        query = query.filter(StockMovement.reference_type == reference_type)

    query = query.order_by(
        StockMovement.timestamp.asc() if sort == "asc" else StockMovement.timestamp.desc(),
        StockMovement.id.asc() if sort == "asc" else StockMovement.id.desc()
    )
    movements = query.offset(skip).limit(limit).all()
    out = []
    for m in movements:
        unit = m.part_unit
        cat = unit.catalog if unit else None
        out.append({
            "id": m.id,
            "part_unit_id": m.part_unit_id,
            "uid": unit.uid if unit else m.part_unit_id,
            "part_number": cat.part_number if cat else "",
            "part_name": cat.name if cat else "",
            "movement_type": m.movement_type,
            "from_location_id": m.from_location_id,
            "from_location_name": m.source_location_text or (m.from_location.name if m.from_location else m.from_location_id),
            "to_location_id": m.to_location_id,
            "to_location_name": m.destination_location_text or (m.to_location.name if m.to_location else m.to_location_id),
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
            "timestamp": str(m.timestamp)[:19],
            "notes": m.notes or ""
        })
    return out


@router.get("/summary", response_model=Dict[str, Any])
def get_stock_summary(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    """Stock reflects actual individual unit records and validated transactions (facility-scoped for operators)."""
    allowed_locs = staff_location_ids(user)
    unit_q = scope_to_user_locations(
        db.query(PartUnit.current_status, func.count(PartUnit.id)),
        user,
        PartUnit.current_location_id,
    )
    status_counts = unit_q.group_by(PartUnit.current_status).all()

    stock_by_status = {
        s: 0 for s in [
            "Available", "In Stock", "Dispatched", "In Transit", "Received",
            "Under Inspection", "Under Repair", "Quarantined", "Damaged", "Rejected", "Lost", "Retired", "Returned"
        ]
    }
    total_physical = 0
    for s, count in status_counts:
        stock_by_status[s] = count
        total_physical += count

    loc_query = db.query(Location).filter(Location.active == True)
    if allowed_locs is not None:
        loc_query = loc_query.filter(Location.id.in_(allowed_locs or ["__none__"]))
    locations = loc_query.all()
    by_location = []
    for loc in locations:
        loc_units = db.query(PartUnit).filter(PartUnit.current_location_id == loc.id).all()
        in_stock = sum(1 for u in loc_units if u.current_status in ["In Stock", "Available", "Received"])
        in_transit = sum(1 for u in loc_units if u.current_status in ["In Transit", "Dispatched"])
        quarantine = sum(1 for u in loc_units if u.current_status in ["Under Inspection", "Under Repair", "Quarantined", "Rejected", "Damaged"])
        by_location.append({
            "location_id": loc.id,
            "location_name": loc.name,
            "location_type": loc.type,
            "total_units": len(loc_units),
            "in_stock": in_stock,
            "in_transit": in_transit,
            "quarantine": quarantine
        })

    available_total = stock_by_status.get("Available", 0) + stock_by_status.get("In Stock", 0) + stock_by_status.get("Received", 0)
    in_transit_total = stock_by_status.get("In Transit", 0) + stock_by_status.get("Dispatched", 0)
    return {
        "total_units": total_physical,
        "available_stock": available_total,
        "in_transit_stock": in_transit_total,
        "inspection_stock": stock_by_status.get("Under Inspection", 0),
        "damaged_stock": stock_by_status.get("Damaged", 0) + stock_by_status.get("Quarantined", 0),
        "rejected_stock": stock_by_status.get("Rejected", 0),
        "by_status": stock_by_status,
        "by_location": by_location
    }
