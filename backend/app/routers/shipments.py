import uuid
import datetime
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status, Response
from sqlalchemy.orm import Session
from typing import List, Optional
from app.database import get_db
from app.models import (
    Shipment, ShipmentItem, ShipmentStatus, Part, PartStatus, Location, User
)
from app.schemas import ShipmentCreate, ShipmentOut
from app.rbac import can_read_record, get_current_user, require_admin, require_admin_or_viewer
from app.pdf_generator import generate_delivery_challan_pdf
from app.storage import storage
from app.audit import log_audit
from app.security.ids import safe_filename_part
from app.security.rate_limit import rate_limit

router = APIRouter(prefix="/shipments", tags=["shipments"])

def get_financial_year(dt: datetime.datetime = None) -> str:
    if not dt:
        dt = datetime.datetime.utcnow()
    year = dt.year
    month = dt.month
    if month >= 4:
        start_yr = year
        end_yr = (year + 1) % 100
    else:
        start_yr = year - 1
        end_yr = year % 100
    return f"{start_yr}-{end_yr:02d}"

def generate_challan_number(db: Session) -> str:
    fy = get_financial_year()
    prefix = f"DC/{fy}/"
    latest = db.query(Shipment).filter(Shipment.challan_number.like(f"{prefix}%")).order_by(Shipment.challan_number.desc()).first()
    if latest:
        try:
            seq = int(latest.challan_number.split("/")[-1]) + 1
        except Exception:
            seq = 1
    else:
        seq = 1
    return f"{prefix}{seq:04d}"

@router.get("", response_model=List[ShipmentOut])
def list_shipments(
    status: Optional[str] = Query(None, max_length=30),
    from_loc: Optional[str] = Query(None, max_length=64),
    to_loc: Optional[str] = Query(None, max_length=64),
    skip: int = Query(0, ge=0, le=1000000),
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    user: User = Depends(require_admin_or_viewer)
):
    query = db.query(Shipment)
    if status:
        query = query.filter(Shipment.status == status)
    if from_loc:
        query = query.filter(Shipment.from_location == from_loc)
    if to_loc:
        query = query.filter(Shipment.to_location == to_loc)
    return query.order_by(Shipment.created_at.desc()).offset(skip).limit(limit).all()

@router.post("", response_model=ShipmentOut)
def create_shipment(
    shipment_in: ShipmentCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin)
):
    challan_no = generate_challan_number(db)
    shp_id = f"SHP-{uuid.uuid4().hex[:8].upper()}"

    # Verify locations
    from_loc = db.query(Location).filter(Location.id == shipment_in.from_location).first()
    to_loc = db.query(Location).filter(Location.id == shipment_in.to_location).first()
    if not from_loc or not to_loc:
        raise HTTPException(status_code=400, detail="Invalid From or To location")

    new_shipment = Shipment(
        id=shp_id,
        challan_number=challan_no,
        challan_date=datetime.datetime.utcnow(),
        from_location=shipment_in.from_location,
        to_location=shipment_in.to_location,
        vehicle_number=shipment_in.vehicle_number,
        driver_name=shipment_in.driver_name,
        driver_phone=shipment_in.driver_phone,
        transporter=shipment_in.transporter,
        gst_number=shipment_in.gst_number,
        eway_bill_number=shipment_in.eway_bill_number,
        status=ShipmentStatus.CREATED.value,
        dispatched_by=admin.id,
        remarks=shipment_in.remarks
    )
    db.add(new_shipment)
    db.flush()

    # Add items
    items_for_pdf = []
    for pid in shipment_in.part_ids:
        part = db.query(Part).filter(Part.id == pid).first()
        if not part:
            continue
        item = ShipmentItem(
            shipment_id=shp_id,
            part_id=part.id,
            quantity_sent=part.quantity,
            quantity_received=0,
            condition="OK"
        )
        db.add(item)
        items_for_pdf.append({
            "part_id": part.id,
            "part_number": part.part_number,
            "part_name": part.name,
            "lot": part.lot,
            "serial": part.serial,
            "quantity_sent": part.quantity,
            "condition": "OK"
        })

    # Generate Challan PDF
    pdf_bytes = generate_delivery_challan_pdf(
        shipment_data={
            "id": shp_id,
            "challan_number": challan_no,
            "challan_date": new_shipment.challan_date,
            "vehicle_number": new_shipment.vehicle_number,
            "driver_name": new_shipment.driver_name,
            "driver_phone": new_shipment.driver_phone,
            "transporter": new_shipment.transporter,
            "gst_number": new_shipment.gst_number,
            "eway_bill_number": new_shipment.eway_bill_number,
            "remarks": new_shipment.remarks
        },
        items_data=items_for_pdf,
        from_loc_data={"id": from_loc.id, "name": from_loc.name, "address": from_loc.address, "contact": from_loc.contact},
        to_loc_data={"id": to_loc.id, "name": to_loc.name, "address": to_loc.address, "contact": to_loc.contact}
    )
    
    clean_challan_name = challan_no.replace("/", "_") + ".pdf"
    pdf_url = storage.save_file(pdf_bytes, clean_challan_name, subfolder="challans")
    new_shipment.challan_pdf_url = pdf_url

    db.commit()
    db.refresh(new_shipment)

    log_audit(db, actor=admin.id, action="CREATE_SHIPMENT", entity="Shipment", entity_id=new_shipment.id, after={"challan_number": challan_no, "parts_count": len(shipment_in.part_ids)})

    return new_shipment

@router.get("/{shipment_id}")
def get_shipment(shipment_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    shp = db.query(Shipment).filter(Shipment.id == shipment_id).first()
    if not shp or not can_read_record(user, shp.from_location, shp.to_location):
        raise HTTPException(status_code=404, detail="Shipment not found")

    items_list = []
    total_sent = 0
    total_received = 0
    total_damaged = 0
    total_short = 0

    for itm in shp.items:
        sent = itm.quantity_sent or 0
        rec = itm.quantity_received or 0
        total_sent += sent
        total_received += rec
        if itm.condition == "Damaged":
            total_damaged += rec
        elif itm.condition == "Short":
            total_short += (sent - rec)

        items_list.append({
            "id": itm.id,
            "part_id": itm.part_id,
            "part_number": itm.part.part_number if itm.part else "",
            "part_name": itm.part.name if itm.part else "",
            "lot": itm.part.lot if itm.part else "",
            "serial": itm.part.serial if itm.part else "",
            "quantity_sent": sent,
            "quantity_received": rec,
            "condition": itm.condition,
            "current_part_status": itm.part.status if itm.part else ""
        })

    total_pending = max(0, total_sent - total_received)
    progress_pct = round((total_received / total_sent * 100), 1) if total_sent > 0 else 0

    reconciliation_status = "Pending"
    if total_received >= total_sent and total_sent > 0:
        if total_damaged > 0 or total_short > 0:
            reconciliation_status = "Discrepancy Detected"
        else:
            reconciliation_status = "Fully Reconciled"
    elif total_received > 0:
        reconciliation_status = "Partially Received"

    from_loc = db.query(Location).filter(Location.id == shp.from_location).first()
    to_loc = db.query(Location).filter(Location.id == shp.to_location).first()

    return {
        "id": shp.id,
        "challan_number": shp.challan_number,
        "challan_date": str(shp.challan_date)[:10] if shp.challan_date else "",
        "from_location": shp.from_location,
        "from_location_name": from_loc.name if from_loc else shp.from_location,
        "to_location": shp.to_location,
        "to_location_name": to_loc.name if to_loc else shp.to_location,
        "vehicle_number": shp.vehicle_number,
        "driver_name": shp.driver_name,
        "driver_phone": shp.driver_phone,
        "transporter": shp.transporter,
        "gst_number": shp.gst_number,
        "eway_bill_number": shp.eway_bill_number,
        "status": shp.status,
        "remarks": shp.remarks,
        "challan_pdf_url": shp.challan_pdf_url,
        "dispatched_by": shp.dispatched_by,
        "received_by": shp.received_by,
        "created_at": shp.created_at,
        "items": items_list,
        "reconciliation": {
            "total_items": len(items_list),
            "total_sent": total_sent,
            "total_received": total_received,
            "total_pending": total_pending,
            "total_damaged": total_damaged,
            "total_short": total_short,
            "progress_pct": progress_pct,
            "status": reconciliation_status
        },
        "challan_qr_payload": f"CHALLAN|{shp.id}|{shp.challan_number}|{shp.from_location}|{shp.to_location}"
    }

@router.get("/{shipment_id}/challan.pdf")
def get_challan_pdf(shipment_id: str, request: Request, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rate_limit("shipment-challan-pdf", 60, 60, key="user")(request, user)
    shp = db.query(Shipment).filter(Shipment.id == shipment_id).first()
    if not shp or not can_read_record(user, shp.from_location, shp.to_location):
        raise HTTPException(status_code=404, detail="Shipment not found")
    
    # Read saved PDF or generate on the fly
    from_loc = db.query(Location).filter(Location.id == shp.from_location).first()
    to_loc = db.query(Location).filter(Location.id == shp.to_location).first()
    items_for_pdf = [
        {
            "part_id": itm.part_id,
            "part_number": itm.part.part_number if itm.part else "",
            "part_name": itm.part.name if itm.part else "",
            "lot": itm.part.lot if itm.part else "",
            "serial": itm.part.serial if itm.part else "",
            "quantity_sent": itm.quantity_sent,
            "condition": itm.condition
        }
        for itm in shp.items
    ]

    pdf_bytes = generate_delivery_challan_pdf(
        shipment_data={
            "id": shp.id,
            "challan_number": shp.challan_number,
            "challan_date": shp.challan_date,
            "vehicle_number": shp.vehicle_number,
            "driver_name": shp.driver_name,
            "driver_phone": shp.driver_phone,
            "transporter": shp.transporter,
            "gst_number": shp.gst_number,
            "eway_bill_number": shp.eway_bill_number,
            "remarks": shp.remarks
        },
        items_data=items_for_pdf,
        from_loc_data={"id": from_loc.id if from_loc else "", "name": from_loc.name if from_loc else "", "address": from_loc.address if from_loc else "", "contact": from_loc.contact if from_loc else ""},
        to_loc_data={"id": to_loc.id if to_loc else "", "name": to_loc.name if to_loc else "", "address": to_loc.address if to_loc else "", "contact": to_loc.contact if to_loc else ""}
    )
    return Response(content=pdf_bytes, media_type="application/pdf", headers={
        "Content-Disposition": f"inline; filename={safe_filename_part(shp.challan_number.replace('/', '_'))}.pdf"
    })
