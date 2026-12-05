import io
import re
import datetime
from fastapi import APIRouter, Depends, HTTPException, Request, status, UploadFile, File, Query, Response
from sqlalchemy.orm import Session
from sqlalchemy import or_
from typing import List, Optional
import pandas as pd
from app.database import get_db
from app.models import Part, PartStatus, QualityStatus, User, Attachment, ScanEvent, Location, PartUnit, LabelPrintHistory
from app.schemas import PartCreate, PartUpdate, PartOut
from app.rbac import get_current_user, require_admin, require_admin_or_viewer, require_staff_or_admin, scope_to_user_locations, can_read_record
from app.audit import log_audit
from app.qr_payload import build_qr_payload
from app.config import settings
from app.pdf_generator import generate_single_label_pdf, generate_label_sheet_pdf
from app.storage import storage
from app.security.files import FileValidationError, validate_upload
from app.security.ids import clean_search, safe_filename_part
from app.security.logging import EVENT_UPLOAD_REJECTED, log_security_event
from app.security.rate_limit import rate_limit

router = APIRouter(prefix="/parts", tags=["parts"])

BULK_IMPORT_MAX_ROWS = 5000
BULK_LABEL_MAX_ITEMS = 100

def generate_part_id(db: Session) -> str:
    current_year = datetime.datetime.utcnow().year
    prefix = f"PRT-{current_year}-"
    # Find max sequence
    latest = db.query(Part).filter(Part.id.like(f"{prefix}%")).order_by(Part.id.desc()).first()
    if latest:
        try:
            seq = int(latest.id.split("-")[-1]) + 1
        except Exception:
            seq = 1
    else:
        seq = 1
    return f"{prefix}{seq:06d}"

def enrich_part_with_qr(part: Part) -> dict:
    data = {c.name: getattr(part, c.name) for c in part.__table__.columns}
    payload = build_qr_payload(
        part_id=part.id,
        part_number=part.part_number,
        revision=part.revision,
        part_name=part.name,
        material=part.material,
        lot=part.lot,
        serial=part.serial,
        quantity=part.quantity,
        origin_location=part.origin_location,
        manufactured_on=part.manufactured_on,
        secret=settings.QR_HMAC_SECRET
    )
    data["qr_payload"] = payload
    return data

@router.get("", response_model=List[PartOut])
def list_parts(
    search: Optional[str] = Query(None, max_length=100),
    status: Optional[str] = Query(None, max_length=30),
    location: Optional[str] = Query(None, max_length=64),
    part_number: Optional[str] = Query(None, max_length=50),
    lot: Optional[str] = Query(None, max_length=50),
    serial: Optional[str] = Query(None, max_length=50),
    skip: int = Query(0, ge=0, le=1000000),
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    query = scope_to_user_locations(db.query(Part), user, Part.current_location)
    if search:
        s = f"%{clean_search(search)}%"
        query = query.filter(
            or_(
                Part.id.ilike(s, escape="\\"),
                Part.part_number.ilike(s, escape="\\"),
                Part.name.ilike(s, escape="\\"),
                Part.lot.ilike(s, escape="\\"),
                Part.serial.ilike(s, escape="\\")
            )
        )
    if status:
        query = query.filter(Part.status == status)
    if location:
        query = query.filter(Part.current_location == location)
    if part_number:
        query = query.filter(Part.part_number.ilike(f"%{clean_search(part_number)}%", escape="\\"))
    if lot:
        query = query.filter(Part.lot.ilike(f"%{clean_search(lot)}%", escape="\\"))
    if serial:
        query = query.filter(Part.serial.ilike(f"%{clean_search(serial)}%", escape="\\"))

    parts = query.order_by(Part.created_at.desc()).offset(skip).limit(limit).all()
    return [enrich_part_with_qr(p) for p in parts]

@router.post("", response_model=PartOut)
def register_part(
    part_in: PartCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin)
):
    part_id = part_in.id or generate_part_id(db)
    
    # Check duplicate
    existing = db.query(Part).filter(Part.id == part_id).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"Part with ID '{part_id}' already exists")

    new_part = Part(
        id=part_id,
        part_number=part_in.part_number,
        revision=part_in.revision,
        name=part_in.name,
        material=part_in.material,
        lot=part_in.lot,
        serial=part_in.serial,
        quantity=part_in.quantity,
        origin_location=part_in.origin_location,
        manufactured_on=part_in.manufactured_on,
        status=PartStatus.REGISTERED.value,
        current_location=part_in.origin_location,
        quality_status=QualityStatus.PENDING.value,
        drawing_url=part_in.drawing_url,
        created_by=admin.id
    )
    db.add(new_part)
    db.commit()
    db.refresh(new_part)

    # Audit log
    after_dict = {c.name: str(getattr(new_part, c.name)) for c in new_part.__table__.columns}
    log_audit(db, actor=admin.id, action="REGISTER_PART", entity="Part", entity_id=new_part.id, before=None, after=after_dict)

    return enrich_part_with_qr(new_part)

@router.get("/{part_id}")
def get_part_detail(
    part_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    part = db.query(Part).filter(Part.id == part_id).first()
    if not part or not can_read_record(user, part.current_location, part.origin_location):
        raise HTTPException(status_code=404, detail="Part not found")
    
    # Get scan timeline & attachments
    events = db.query(ScanEvent).filter(ScanEvent.part_id == part_id).order_by(ScanEvent.timestamp.desc()).all()
    attachments = db.query(Attachment).filter(Attachment.part_id == part_id).all()

    # Location details
    cur_loc = db.query(Location).filter(Location.id == part.current_location).first()
    orig_loc = db.query(Location).filter(Location.id == part.origin_location).first()

    # Current / active shipment details
    latest_dispatch = next((ev for ev in events if ev.action == "Dispatch" and ev.shipment_id), None)
    current_shipment = None
    if latest_dispatch and latest_dispatch.shipment:
        shp = latest_dispatch.shipment
        current_shipment = {
            "id": shp.id,
            "challan_number": shp.challan_number,
            "challan_date": str(shp.challan_date)[:10] if shp.challan_date else "",
            "from_location": shp.from_location,
            "to_location": shp.to_location,
            "vehicle_number": shp.vehicle_number,
            "driver_name": shp.driver_name,
            "driver_phone": shp.driver_phone,
            "transporter": shp.transporter,
            "status": shp.status,
            "dispatch_date": str(latest_dispatch.timestamp)[:19] if latest_dispatch.timestamp else ""
        }

    # Latest inspection details
    latest_inspect = next((ev for ev in events if ev.action == "Inspect"), None)
    inspection_info = None
    if latest_inspect:
        inspection_info = {
            "result": getattr(latest_inspect, "inspection_result", None) or part.quality_status,
            "date": str(latest_inspect.timestamp)[:19],
            "inspector": latest_inspect.user.name if latest_inspect.user else latest_inspect.user_id,
            "notes": latest_inspect.notes or "",
            "location": latest_inspect.location
        }

    creator = db.query(User).filter(User.id == part.created_by).first()

    enriched = enrich_part_with_qr(part)
    enriched["location_details"] = {
        "id": cur_loc.id if cur_loc else part.current_location,
        "name": cur_loc.name if cur_loc else part.current_location,
        "type": cur_loc.type if cur_loc else "plant",
        "address": cur_loc.address if cur_loc else "",
        "contact": cur_loc.contact if cur_loc else ""
    }
    enriched["origin_details"] = {
        "id": orig_loc.id if orig_loc else part.origin_location,
        "name": orig_loc.name if orig_loc else part.origin_location,
        "type": orig_loc.type if orig_loc else "supplier",
        "address": orig_loc.address if orig_loc else "",
        "contact": orig_loc.contact if orig_loc else ""
    }
    enriched["current_shipment"] = current_shipment
    enriched["latest_inspection"] = inspection_info
    enriched["registered_by_name"] = creator.name if creator else part.created_by
    enriched["history"] = [
        {
            "id": ev.id,
            "action": ev.action,
            "user_id": ev.user_id,
            "user_name": ev.user.name if ev.user else ev.user_id,
            "timestamp": str(ev.timestamp)[:19] if ev.timestamp else "",
            "location": ev.location,
            "device": ev.device,
            "shipment_id": ev.shipment_id,
            "signature_verified": ev.signature_verified,
            "condition": getattr(ev, "condition", None),
            "inspection_result": getattr(ev, "inspection_result", None),
            "notes": ev.notes
        }
        for ev in events
    ]
    enriched["attachments"] = [
        {"id": a.id, "type": a.type, "url": a.url, "name": a.file_name, "uploaded_by": a.uploaded_by}
        for a in attachments
    ]
    return enriched

@router.put("/{part_id}", response_model=PartOut)
def update_part(
    part_id: str,
    part_update: PartUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin)
):
    part = db.query(Part).filter(Part.id == part_id).first()
    if not part or not can_read_record(user, part.current_location, part.origin_location):
        raise HTTPException(status_code=404, detail="Part not found")
    
    before_dict = {c.name: str(getattr(part, c.name)) for c in part.__table__.columns}
    for k, v in part_update.model_dump(exclude_unset=True).items():
        setattr(part, k, v)
        
    db.commit()
    db.refresh(part)
    after_dict = {c.name: str(getattr(part, c.name)) for c in part.__table__.columns}
    
    # Enforce audit log on part edit
    log_audit(db, actor=admin.id, action="UPDATE_PART", entity="Part", entity_id=part.id, before=before_dict, after=after_dict)
    
    return enrich_part_with_qr(part)

@router.post("/bulk-import")
async def bulk_import_parts(
    request: Request,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin)
):
    """Bulk import parts from CSV or Excel file with a validation report."""
    rate_limit("bulk-import", 10, 60, key="user")(request, admin)
    contents = await file.read(16 * 1024 * 1024 + 1)
    if len(contents) > 16 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Import file exceeds the 16MB limit")

    # The file is validated by content, not by its name alone.
    try:
        extension, _mime = validate_upload(file.filename, file.content_type, contents)
    except FileValidationError as exc:
        log_security_event(EVENT_UPLOAD_REJECTED, "denied", user=admin, request=request, detail="bulk import rejected")
        raise HTTPException(status_code=400, detail=exc.message)
    if extension not in (".csv", ".xlsx", ".xls"):
        raise HTTPException(status_code=400, detail="Only CSV or Excel (.xlsx, .xls) files are supported")

    try:
        if extension == ".csv":
            df = pd.read_csv(io.BytesIO(contents))
        else:
            df = pd.read_excel(io.BytesIO(contents))
    except Exception:
        raise HTTPException(status_code=400, detail="Failed to parse file. Upload a valid CSV or Excel workbook.")

    if len(df) > BULK_IMPORT_MAX_ROWS:
        raise HTTPException(status_code=413, detail=f"Import limited to {BULK_IMPORT_MAX_ROWS} rows per file")

    required_cols = ["part_number", "name", "material", "lot", "serial", "origin_location", "manufactured_on"]
    missing = [c for c in required_cols if c not in df.columns]
    if missing:
        raise HTTPException(status_code=400, detail=f"Missing required columns: {', '.join(missing)}")

    known_locations = {row[0] for row in db.query(Location.id).all()}
    success_count = 0
    errors = []
    
    for idx, row in df.iterrows():
        row_num = idx + 2
        try:
            origin = str(row["origin_location"]).strip()
            if origin not in known_locations:
                errors.append(f"Row {row_num}: Unknown origin location '{origin[:50]}'.")
                continue
            pid = str(row.get("id")).strip() if pd.notna(row.get("id")) and str(row.get("id")).strip() else generate_part_id(db)
            if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,63}", pid):
                errors.append(f"Row {row_num}: Part ID '{pid[:50]}' has invalid characters.")
                continue
            if db.query(Part).filter(Part.id == pid).first():
                errors.append(f"Row {row_num}: Part ID '{pid[:50]}' already exists.")
                continue

            new_part = Part(
                id=pid,
                part_number=str(row["part_number"]).strip(),
                revision=str(row.get("revision", "A")).strip() if pd.notna(row.get("revision")) else "A",
                name=str(row["name"]).strip(),
                material=str(row["material"]).strip(),
                lot=str(row["lot"]).strip(),
                serial=str(row["serial"]).strip(),
                quantity=int(row.get("quantity", 1)) if pd.notna(row.get("quantity")) else 1,
                origin_location=origin,
                manufactured_on=str(row["manufactured_on"]).replace("-", "").strip(),
                status=PartStatus.REGISTERED.value,
                current_location=origin,
                quality_status=QualityStatus.PENDING.value,
                created_by=admin.id
            )
            db.add(new_part)
            db.commit()
            success_count += 1
        except Exception:
            # Row-level problems are reported without internal details.
            db.rollback()
            errors.append(f"Row {row_num}: Invalid or missing value in one of the required columns.")

    if success_count:
        log_audit(db, admin.id, "BULK_IMPORT_PARTS", "Part", "-", after={"imported": success_count, "failed": len(errors)})
    return {
        "total_rows": len(df),
        "imported": success_count,
        "failed": len(errors),
        "errors": errors
    }

@router.get("/{part_id}/label.pdf")
def get_part_single_label_pdf(
    part_id: str,
    request: Request,
    width_mm: float = Query(50.0, ge=20, le=150),
    height_mm: float = Query(30.0, ge=10, le=100),
    code_type: str = Query("QR", pattern=r"^(?i:qr|datamatrix)$"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    rate_limit("label-pdf", 60, 60, key="user")(request, user)
    part = db.query(Part).filter(Part.id == part_id).first()
    if not part or not can_read_record(user, part.current_location):
        raise HTTPException(status_code=404, detail="Part not found")
        
    enriched = enrich_part_with_qr(part)
    pdf_bytes = generate_single_label_pdf(
        part_data=enriched,
        qr_payload=enriched["qr_payload"],
        width_mm=width_mm,
        height_mm=height_mm,
        code_type=code_type
    )
    return Response(content=pdf_bytes, media_type="application/pdf", headers={
        "Content-Disposition": f"inline; filename=label_{safe_filename_part(part_id)}.pdf"
    })

@router.post("/bulk-label-sheet.pdf")
def get_bulk_label_sheet(
    part_ids: List[str],
    request: Request,
    code_type: str = Query("QR", pattern=r"^(?i:qr|datamatrix)$"),
    db: Session = Depends(get_db),
    user: User = Depends(require_staff_or_admin)
):
    # PDF generation is expensive: cap how many labels one request may render.
    if not part_ids or len(part_ids) > BULK_LABEL_MAX_ITEMS:
        raise HTTPException(status_code=413, detail=f"Select between 1 and {BULK_LABEL_MAX_ITEMS} items per label sheet")
    rate_limit("bulk-label-sheet", 20, 60, key="user")(request, user)
    part_ids = list(dict.fromkeys(part_ids))
    items = []
    # 1. Search in Part table (facility-scoped)
    parts = db.query(Part).filter(Part.id.in_(part_ids)).all()
    for p in parts:
        if not can_read_record(user, p.current_location):
            continue
        enriched = enrich_part_with_qr(p)
        items.append({
            "part": enriched,
            "qr_payload": enriched["qr_payload"]
        })
        
    # 2. Search in PartUnit table (13-table serialized pieces, facility-scoped)
    units = db.query(PartUnit).filter((PartUnit.uid.in_(part_ids)) | (PartUnit.id.in_(part_ids))).all()
    for u in units:
        if not can_read_record(user, u.current_location_id):
            continue
        cat = u.catalog
        p_data = {
            "id": u.uid,
            "part_number": cat.part_number if cat else u.uid,
            "revision": cat.revision if cat else "A",
            "name": cat.name if cat else "Mechanical Part",
            "material": cat.material if cat else "Steel",
            "lot": u.lot_number,
            "serial": u.serial_number,
            "quantity": 1,
            "origin_location": u.current_location_id,
            "manufactured_on": u.created_at.strftime("%Y%m%d") if u.created_at else "20261101"
        }
        items.append({
            "part": p_data,
            "qr_payload": u.qr_payload or u.uid
        })
        prior_count = db.query(LabelPrintHistory).filter(LabelPrintHistory.part_unit_id == u.id).count()
        db.add(LabelPrintHistory(
            part_unit_id=u.id,
            printed_by=user.id,
            printed_at=datetime.datetime.utcnow(),
            copy_type="Initial" if prior_count == 0 else "Reprint",
            code_type=code_type.upper(),
            format="A4-Sheet",
            reason="Bulk label sheet print"
        ))
    db.commit()
        
    if not items:
        raise HTTPException(status_code=404, detail="No parts found for label generation")
        
    pdf_bytes = generate_label_sheet_pdf(items, code_type=code_type)
    return Response(content=pdf_bytes, media_type="application/pdf", headers={
        "Content-Disposition": "attachment; filename=labels_sheet.pdf"
    })
