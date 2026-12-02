from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from sqlalchemy import or_
from typing import Dict, Any, List
from app.database import get_db
from app.models import Part, PartUnit, PartCatalog, Shipment, Location, User
from app.rbac import get_current_user

router = APIRouter(prefix="/search", tags=["search"])

@router.get("")
def global_search(
    q: str = Query(..., min_length=1, description="Search query string"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
) -> Dict[str, List[Dict[str, Any]]]:
    pattern = f"%{q.strip()}%"

    # Search Legacy Parts & Serialized PartUnits
    parts = db.query(Part).filter(
        or_(
            Part.id.ilike(pattern),
            Part.part_number.ilike(pattern),
            Part.serial.ilike(pattern),
            Part.lot.ilike(pattern),
            Part.name.ilike(pattern),
        )
    ).limit(10).all()

    part_units = db.query(PartUnit).outerjoin(PartCatalog, PartUnit.catalog_id == PartCatalog.id).filter(
        or_(
            PartUnit.uid.ilike(pattern),
            PartUnit.serial_number.ilike(pattern),
            PartUnit.lot_number.ilike(pattern),
            PartCatalog.part_number.ilike(pattern),
            PartCatalog.name.ilike(pattern),
        )
    ).limit(10).all()

    # Search Shipments
    shipments = db.query(Shipment).filter(
        or_(
            Shipment.id.ilike(pattern),
            Shipment.challan_number.ilike(pattern),
            Shipment.vehicle_number.ilike(pattern),
            Shipment.transporter.ilike(pattern),
        )
    ).limit(10).all()

    # Search Locations
    locations = db.query(Location).filter(
        or_(
            Location.id.ilike(pattern),
            Location.name.ilike(pattern),
            Location.address.ilike(pattern),
        )
    ).limit(6).all()

    # Search Users (Admin or Viewer only)
    users = []
    if user.role in ["admin", "viewer"]:
        users = db.query(User).filter(
            or_(
                User.name.ilike(pattern),
                User.username.ilike(pattern),
            )
        ).limit(6).all()

    combined_parts = [
        {
            "id": u.uid,
            "uid": u.uid,
            "part_number": u.catalog.part_number if u.catalog else u.uid,
            "name": u.catalog.name if u.catalog else u.uid,
            "status": u.current_status,
            "current_location": u.current_location_id,
            "type": "part_unit"
        }
        for u in part_units
    ] + [
        {
            "id": p.id,
            "uid": p.id,
            "part_number": p.part_number,
            "name": p.name,
            "status": p.status,
            "current_location": p.current_location,
            "type": "part"
        }
        for p in parts
    ]

    return {
        "parts": combined_parts[:15],
        "shipments": [
            {
                "id": s.id,
                "challan_number": s.challan_number,
                "from_location": s.from_location,
                "to_location": s.to_location,
                "status": s.status,
                "type": "shipment"
            }
            for s in shipments
        ],
        "locations": [
            {
                "id": l.id,
                "name": l.name,
                "type": l.type,
                "active": l.active
            }
            for l in locations
        ],
        "users": [
            {
                "id": u.id,
                "name": u.name,
                "username": u.username,
                "role": u.role
            }
            for u in users
        ]
    }
