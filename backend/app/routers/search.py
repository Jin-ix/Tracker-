"""Global search across records the caller is allowed to see.

Staff only receive results belonging to their assigned facilities, and the user directory is
searchable by administrators only. Search terms are length-bounded and SQL LIKE wildcards in
them are escaped so user input is always matched literally.
"""
from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.orm import Session
from sqlalchemy import or_
from typing import Dict, Any, List

from app.database import get_db
from app.models import Part, PartUnit, PartCatalog, Shipment, Location, User, InwardDC, OutwardDC, BusinessParty
from app.rbac import ADMIN, VIEWER, get_current_user
from app.security.ids import clean_search
from app.security.rate_limit import rate_limit

router = APIRouter(prefix="/search", tags=["search"])


@router.get("")
def global_search(
    request: Request,
    q: str = Query(..., min_length=1, max_length=100, description="Search query string"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
) -> Dict[str, List[Dict[str, Any]]]:
    rate_limit("global-search", 60, 60, key="user")(request, user)
    pattern = f"%{clean_search(q)}%"
    like = {"escape": "\\"}
    allowed_locs = user.assigned_locations or []
    # Unrestricted readers (admin, viewer); staff are limited to their assigned facilities.
    unrestricted = user.role in (ADMIN, VIEWER)

    parts_q = db.query(Part).filter(
        or_(
            Part.id.ilike(pattern, **like),
            Part.part_number.ilike(pattern, **like),
            Part.serial.ilike(pattern, **like),
            Part.lot.ilike(pattern, **like),
            Part.name.ilike(pattern, **like),
        )
    )
    if not unrestricted:
        parts_q = parts_q.filter(Part.current_location.in_(allowed_locs or ["__none__"]))
    parts = parts_q.limit(10).all()

    units_q = db.query(PartUnit).outerjoin(PartCatalog, PartUnit.catalog_id == PartCatalog.id).filter(
        or_(
            PartUnit.uid.ilike(pattern, **like),
            PartUnit.serial_number.ilike(pattern, **like),
            PartUnit.lot_number.ilike(pattern, **like),
            PartCatalog.part_number.ilike(pattern, **like),
            PartCatalog.name.ilike(pattern, **like),
        )
    )
    if not unrestricted:
        units_q = units_q.filter(PartUnit.current_location_id.in_(allowed_locs or ["__none__"]))
    part_units = units_q.limit(10).all()

    parties = db.query(BusinessParty).filter(
        BusinessParty.active == True,  # noqa: E712
        or_(
            BusinessParty.code.ilike(pattern, **like),
            BusinessParty.name.ilike(pattern, **like),
            BusinessParty.contact_person.ilike(pattern, **like),
            BusinessParty.gst_number.ilike(pattern, **like),
        )
    ).limit(8).all()
    matched_party_ids = [p.id for p in parties]

    in_filter = [
        InwardDC.id.ilike(pattern, **like),
        InwardDC.dc_number.ilike(pattern, **like),
        InwardDC.purpose.ilike(pattern, **like),
        InwardDC.vehicle_number.ilike(pattern, **like),
        InwardDC.transporter.ilike(pattern, **like),
    ]
    if matched_party_ids:
        in_filter.append(InwardDC.vendor_id.in_(matched_party_ids))
        in_filter.append(InwardDC.client_id.in_(matched_party_ids))
    in_q = db.query(InwardDC).filter(or_(*in_filter))
    if not unrestricted:
        in_q = in_q.filter(InwardDC.receiving_location_id.in_(allowed_locs or ["__none__"]))
    inward_dcs = in_q.limit(8).all()

    out_filter = [
        OutwardDC.id.ilike(pattern, **like),
        OutwardDC.dc_number.ilike(pattern, **like),
        OutwardDC.purpose.ilike(pattern, **like),
        OutwardDC.vehicle_number.ilike(pattern, **like),
        OutwardDC.transporter.ilike(pattern, **like),
    ]
    if matched_party_ids:
        out_filter.append(OutwardDC.vendor_id.in_(matched_party_ids))
        out_filter.append(OutwardDC.client_id.in_(matched_party_ids))
    out_q = db.query(OutwardDC).filter(or_(*out_filter))
    if not unrestricted:
        out_q = out_q.filter(OutwardDC.from_location_id.in_(allowed_locs or ["__none__"]))
    outward_dcs = out_q.limit(8).all()

    shp_q = db.query(Shipment).filter(
        or_(
            Shipment.id.ilike(pattern, **like),
            Shipment.challan_number.ilike(pattern, **like),
            Shipment.vehicle_number.ilike(pattern, **like),
            Shipment.transporter.ilike(pattern, **like),
        )
    )
    if not unrestricted:
        locs = allowed_locs or ["__none__"]
        shp_q = shp_q.filter(or_(Shipment.from_location.in_(locs), Shipment.to_location.in_(locs)))
    shipments = shp_q.limit(10).all()

    locations = db.query(Location).filter(
        or_(
            Location.id.ilike(pattern, **like),
            Location.name.ilike(pattern, **like),
            Location.address.ilike(pattern, **like),
        )
    ).limit(6).all()

    # The user directory is searchable by administrators only.
    users = []
    if user.role == ADMIN:
        users = db.query(User).filter(
            or_(
                User.name.ilike(pattern, **like),
                User.username.ilike(pattern, **like),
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
        "inward_dcs": [
            {
                "id": dc.id,
                "dc_number": dc.dc_number,
                "facility": dc.receiving_location_id,
                "status": dc.status,
                "purpose": dc.purpose,
            }
            for dc in inward_dcs
        ],
        "outward_dcs": [
            {
                "id": dc.id,
                "dc_number": dc.dc_number,
                "facility": dc.from_location_id,
                "status": dc.status,
                "purpose": dc.purpose,
            }
            for dc in outward_dcs
        ],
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
        "parties": [
            {
                "id": p.id,
                "code": p.code,
                "name": p.name,
                "type": p.type,
            }
            for p in parties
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
