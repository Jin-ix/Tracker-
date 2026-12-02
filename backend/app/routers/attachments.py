import os
import uuid
import datetime
from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File, Form, Query
from sqlalchemy.orm import Session
from typing import List, Optional, Dict, Any
from app.database import get_db
from app.models import Attachment, Part, User
from app.schemas import AttachmentOut
from app.rbac import get_current_user, require_admin, require_staff_or_admin
from app.config import settings
from app.storage import storage

router = APIRouter(prefix="/attachments", tags=["attachments"])

@router.get("", response_model=List[AttachmentOut])
def list_attachments(
    entity_type: Optional[str] = Query(None, description="inward_dc | outward_dc | part_unit | part_catalog"),
    entity_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    query = db.query(Attachment)
    if entity_type:
        query = query.filter(Attachment.entity_type == entity_type)
    if entity_id:
        query = query.filter(Attachment.entity_id == entity_id)
    return query.order_by(Attachment.created_at.desc()).all()

@router.post("/upload", response_model=AttachmentOut, status_code=status.HTTP_201_CREATED)
async def upload_attachment(
    file: UploadFile = File(...),
    entity_type: str = Form("part_unit"),
    entity_id: str = Form(...),
    doc_type: str = Form("photo"), # photo | certificate | drawing | challan
    db: Session = Depends(get_db),
    user: User = Depends(require_staff_or_admin)
):
    """Multiple pictures and documents must be supported for relevant records."""
    if not file.filename:
        raise HTTPException(status_code=400, detail="No file provided")
    
    file_bytes = await file.read()
    file_size = len(file_bytes)

    # 15MB limit
    if file_size > 15 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File size exceeds maximum 15MB limit")

    allowed_exts = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".pdf", ".doc", ".docx", ".csv", ".xlsx", ".txt"}
    import re
    safe_original = os.path.basename(file.filename).strip()
    safe_original = re.sub(r"[^A-Za-z0-9._-]", "_", safe_original)
    ext = os.path.splitext(safe_original)[1].lower()
    if ext not in allowed_exts:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file extension '{ext or 'none'}'. Allowed: {', '.join(sorted(allowed_exts))}"
        )

    att_id = f"ATT-{uuid.uuid4().hex[:12].upper()}"
    filename = f"{att_id}_{safe_original}"

    # Save to storage
    file_url = storage.save_file(file_bytes, filename, subfolder="attachments")

    legacy_part_exists = (
        db.query(Part.id).filter(Part.id == entity_id).first()
        if entity_type in ("part", "part_unit")
        else None
    )

    att = Attachment(
        id=att_id,
        entity_type=entity_type,
        entity_id=entity_id,
        part_id=entity_id if legacy_part_exists else None,
        type=doc_type,
        url=file_url,
        file_name=safe_original,
        file_size=file_size,
        uploaded_by=user.id,
        created_at=datetime.datetime.utcnow()
    )
    db.add(att)
    db.commit()
    db.refresh(att)
    return att

@router.delete("/{attachment_id}")
def delete_attachment(
    attachment_id: str,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin)
):
    att = db.query(Attachment).filter(Attachment.id == attachment_id).first()
    if not att:
        raise HTTPException(status_code=404, detail="Attachment not found")
    
    db.delete(att)
    db.commit()
    return {"message": "Attachment deleted successfully"}
