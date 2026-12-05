"""Attachments: authenticated listing, validated uploads and audited deletion.

Uploads are never trusted by name or declared type. Each file is read with a hard size cap,
its extension must be allowlisted, its declared MIME type must agree, and its actual bytes
must match the format (magic numbers; structure checks for Office/ZIP and text files). Files
are stored under a server-generated random name and served only through /api/files, which
requires a session.
"""
import datetime
import os
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from sqlalchemy.orm import Session
from typing import Optional

from app.audit import log_audit
from app.database import get_db
from app.models import Attachment, BusinessParty, InwardDC, OutwardDC, Part, PartCatalog, Shipment, User
from app.rbac import (
    can_read_record, get_current_user, require_admin, require_operational, staff_location_ids,
)
from app.schemas import AttachmentOut
from app.security.files import (
    FileValidationError,
    MAX_UPLOAD_BYTES,
    is_image,
    mime_for_extension,
    safe_display_name,
    storage_filename,
    validate_and_sanitize_upload,
)
from app.security.ids import escape_like, is_safe_id
from app.security.logging import EVENT_UPLOAD_REJECTED, log_security_event
from app.security.rate_limit import rate_limit
from app.storage import storage

router = APIRouter(prefix="/attachments", tags=["attachments"])

ENTITY_TYPES = ("part_unit", "part_catalog", "inward_dc", "outward_dc", "part", "shipment")
DOC_TYPES = ("photo", "certificate", "drawing", "challan")


async def _read_limited(upload: UploadFile) -> bytes:
    """Read at most MAX_UPLOAD_BYTES + 1 bytes; never buffer more than the cap."""
    buffer = bytearray()
    while True:
        chunk = await upload.read(1024 * 1024)
        if not chunk:
            break
        buffer.extend(chunk)
        if len(buffer) > MAX_UPLOAD_BYTES:
            raise FileValidationError(f"File size exceeds maximum {MAX_UPLOAD_BYTES // (1024 * 1024)}MB limit")
    return bytes(buffer)


def resolve_target_locations(db: Session, entity_type: str, entity_id: str) -> Optional[tuple[str, ...]]:
    """Return facility ids associated with the attachment's target record, or None if missing.

    ``("catalog",)`` means the shared part catalog (readable by every signed-in user).
    """
    if entity_type == "part_unit":
        from app.models import PartUnit

        unit = db.query(PartUnit).filter((PartUnit.id == entity_id) | (PartUnit.uid == entity_id)).first()
        return (unit.current_location_id,) if unit and unit.current_location_id else None
    if entity_type == "part_catalog":
        return ("catalog",) if db.query(PartCatalog.id).filter(PartCatalog.id == entity_id).first() else None
    if entity_type == "inward_dc":
        dc = db.query(InwardDC).filter(InwardDC.id == entity_id).first()
        return (dc.receiving_location_id,) if dc and dc.receiving_location_id else None
    if entity_type == "outward_dc":
        dc = db.query(OutwardDC).filter(OutwardDC.id == entity_id).first()
        return (dc.from_location_id,) if dc and dc.from_location_id else None
    if entity_type == "part":
        part = db.query(Part).filter(Part.id == entity_id).first()
        return (part.current_location,) if part and part.current_location else None
    if entity_type == "shipment":
        shipment = db.query(Shipment).filter(Shipment.id == entity_id).first()
        if not shipment:
            return None
        locs = tuple(loc for loc in (shipment.from_location, shipment.to_location) if loc)
        return locs or None
    return None


def attachment_visible_to_user(db: Session, user: User, entity_type: str, entity_id: str) -> bool:
    """Enforce facility scoping on attachments: admin/viewer see all; staff only assigned facilities."""
    if staff_location_ids(user) is None:
        return True
    if entity_type == "part_catalog":
        return True
    locs = resolve_target_locations(db, entity_type, entity_id)
    if not locs:
        return False
    return can_read_record(user, *locs)


@router.get("", response_model=list[AttachmentOut])
def list_attachments(
    entity_type: Optional[str] = Query(None, description="part_unit | part_catalog | inward_dc | outward_dc | part | shipment"),
    entity_id: Optional[str] = Query(None, max_length=64),
    skip: int = Query(0, ge=0, le=1000000),
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    query = db.query(Attachment)
    if entity_type:
        if entity_type not in ENTITY_TYPES:
            raise HTTPException(status_code=422, detail="Invalid entity_type")
        query = query.filter(Attachment.entity_type == entity_type)
    if entity_id:
        if not is_safe_id(entity_id):
            raise HTTPException(status_code=422, detail="Invalid entity_id")
        query = query.filter(Attachment.entity_id == entity_id)
    items = query.order_by(Attachment.created_at.desc()).offset(skip).limit(limit).all()
    if staff_location_ids(user) is None:
        return items
    return [att for att in items if attachment_visible_to_user(db, user, att.entity_type, att.entity_id)]


@router.post("/upload", response_model=AttachmentOut, status_code=status.HTTP_201_CREATED)
async def upload_attachment(
    request: Request,
    file: UploadFile = File(...),
    entity_type: str = Form("part_unit"),
    entity_id: str = Form(...),
    doc_type: str = Form("photo"),
    db: Session = Depends(get_db),
    user: User = Depends(require_operational),
):
    """Upload a picture or document against an existing record."""
    rate_limit("attachment-upload", 60, 60, key="user")(request, user)

    def reject(message: str):
        log_security_event(EVENT_UPLOAD_REJECTED, "denied", user=user, request=request,
                            detail=f"{message[:200]} type={entity_type[:30]}")
        raise HTTPException(status_code=400, detail=message)

    if entity_type not in ENTITY_TYPES:
        reject("Invalid entity_type")
    if doc_type not in DOC_TYPES:
        reject("Invalid document type")
    if not is_safe_id(entity_id):
        reject("Invalid entity_id")

    locs = resolve_target_locations(db, entity_type, entity_id)
    if locs is None:
        reject("The record to attach this file to does not exist")
    if entity_type != "part_catalog" and not can_read_record(user, *locs):
        raise HTTPException(status_code=403, detail="You are not authorized to attach files to a record at another facility.")

    try:
        data = await _read_limited(file)
        extension, _mime, data = validate_and_sanitize_upload(file.filename, file.content_type, data)
    except FileValidationError as exc:
        reject(exc.message)

    stored_name = storage_filename(extension)
    file_url = storage.save_file(data, stored_name, subfolder="attachments")

    legacy_part_exists = (
        db.query(Part.id).filter(Part.id == entity_id).first()
        if entity_type in ("part", "part_unit")
        else None
    )

    attachment = Attachment(
        id=f"ATT-{uuid.uuid4().hex[:12].upper()}",
        entity_type=entity_type,
        entity_id=entity_id,
        part_id=entity_id if legacy_part_exists else None,
        type=doc_type,
        url=file_url,
        file_name=safe_display_name(file.filename, fallback=f"attachment{extension}"),
        file_size=len(data),
        uploaded_by=user.id,
        created_at=datetime.datetime.utcnow(),
    )
    db.add(attachment)
    db.commit()
    db.refresh(attachment)
    log_audit(db, user.id, "UPLOAD_ATTACHMENT", "Attachment", attachment.id,
               after={"entity_type": entity_type, "entity_id": entity_id, "file_name": attachment.file_name,
                      "size": len(data), "type": extension})
    return attachment


@router.delete("/{attachment_id}")
def delete_attachment(
    attachment_id: str,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    attachment = db.query(Attachment).filter(Attachment.id == attachment_id).first()
    if not attachment:
        raise HTTPException(status_code=404, detail="Attachment not found")

    # Remove the stored file as well as its database row.
    try:
        stored_path = storage.get_file_path(attachment.url) if attachment.url and attachment.url.startswith("/api/files/") else None
        if stored_path and os.path.isfile(stored_path):
            os.remove(stored_path)
    except OSError:
        pass  # the database record is still removed; an orphaned file is harmless

    log_audit(db, admin.id, "DELETE_ATTACHMENT", "Attachment", attachment.id,
              before={"entity_type": attachment.entity_type, "entity_id": attachment.entity_id, "file_name": attachment.file_name})
    db.delete(attachment)
    db.commit()
    return {"message": "Attachment deleted successfully"}
