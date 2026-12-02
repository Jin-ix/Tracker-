from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from typing import Dict, Any
from app.database import get_db
from app.models import Part, PartUnit, Location, User
from app.rbac import require_admin_or_viewer

router = APIRouter(prefix="/inventory", tags=["inventory"])


@router.get("/summary")
def get_inventory_summary(
    db: Session = Depends(get_db),
    user: User = Depends(require_admin_or_viewer),
) -> Dict[str, Any]:
    """Unified multi-facility inventory matrix aggregating serialized PartUnits and legacy Parts."""
    locations = db.query(Location).filter(Location.active == True).order_by(Location.name).all()

    all_parts = db.query(Part).all()
    all_units = db.query(PartUnit).all()

    location_matrix = []
    overall_total = 0
    overall_in_stock = 0
    overall_in_transit = 0
    overall_received = 0
    overall_inspected = 0
    overall_rejected = 0
    overall_awaiting_inspection = 0

    for loc in locations:
        loc_parts = [p for p in all_parts if p.current_location == loc.id]
        loc_units = [u for u in all_units if u.current_location_id == loc.id]

        total = len(loc_parts) + len(loc_units)
        in_stock = (
            sum(1 for p in loc_parts if p.status in ("In Stock", "Available"))
            + sum(1 for u in loc_units if u.current_status in ("In Stock", "Available"))
        )
        in_transit = (
            sum(1 for p in loc_parts if p.status in ("Dispatched", "In Transit", "Allocated"))
            + sum(1 for u in loc_units if u.current_status in ("Dispatched", "In Transit", "Allocated"))
        )
        received = (
            sum(1 for p in loc_parts if p.status == "Received")
            + sum(1 for u in loc_units if u.current_status == "Received")
        )
        inspected = (
            sum(1 for p in loc_parts if p.status == "Inspected")
            + sum(1 for u in loc_units if u.current_status == "Inspected")
        )
        rejected = (
            sum(1 for p in loc_parts if p.status == "Rejected" or p.quality_status == "Rejected")
            + sum(1 for u in loc_units if u.current_status in ("Rejected", "Quarantined", "Damaged", "Lost"))
        )
        awaiting_insp = (
            sum(1 for p in loc_parts if p.quality_status == "Pending" and p.status not in ("Dispatched", "In Transit"))
            + sum(1 for u in loc_units if u.current_status in ("Under Inspection", "Under Repair"))
        )

        overall_total += total
        overall_in_stock += in_stock
        overall_in_transit += in_transit
        overall_received += received
        overall_inspected += inspected
        overall_rejected += rejected
        overall_awaiting_inspection += awaiting_insp

        location_matrix.append({
            "location_id": loc.id,
            "location_name": loc.name,
            "location_type": loc.type,
            "address": loc.address,
            "contact_person": loc.contact,
            "total_parts": total,
            "in_stock": in_stock,
            "in_transit": in_transit,
            "received": received,
            "inspected": inspected,
            "rejected": rejected,
            "awaiting_inspection": awaiting_insp,
        })

    return {
        "overall": {
            "total_parts": overall_total,
            "in_stock": overall_in_stock,
            "in_transit": overall_in_transit,
            "received": overall_received,
            "inspected": overall_inspected,
            "rejected": overall_rejected,
            "awaiting_inspection": overall_awaiting_inspection,
        },
        "locations": location_matrix,
    }
