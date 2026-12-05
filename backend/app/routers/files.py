"""Authenticated downloads of stored files (attachments, generated challans and reports).

Stored files are private. They are never exposed through a public static mount: every download
is served from here, only to authenticated users, with a content type derived from a strict
allowlist (never from the client), ``nosniff``, no caching and a sandboxing CSP so that a
uploaded document can never execute script in the application's origin.
"""
import os

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import Attachment, Shipment, User
from app.rbac import can_read_record, get_current_user, staff_location_ids
from app.routers.attachments import attachment_visible_to_user
from app.security.files import is_image, mime_for_extension
from app.security.ids import safe_filename_part
from app.security.rate_limit import rate_limit

router = APIRouter(prefix="/files", tags=["files"])

FILE_CSP = "default-src 'none'; frame-ancestors 'none'; sandbox"


def resolve_stored_path(relative: str) -> tuple[str, str]:
    """Map a URL path to a file inside the storage root, rejecting any traversal attempt."""
    STORAGE_ROOT = os.path.realpath(settings.STORAGE_DIR)
    parts = relative.replace("\\", "/").split("/")
    if not parts or any(part in ("", ".", "..") for part in parts):
        raise HTTPException(status_code=404, detail="File not found")
    full_path = os.path.realpath(os.path.join(STORAGE_ROOT, *parts))
    if full_path != STORAGE_ROOT and not full_path.startswith(STORAGE_ROOT + os.sep):
        raise HTTPException(status_code=404, detail="File not found")
    return full_path, f"/api/files/{'/'.join(parts)}"


@router.get("/{path:path}")
def download_file(
    path: str,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    rate_limit("file-download", 120, 60, key="user")(request, user)
    full_path, file_url = resolve_stored_path(path)
    if not os.path.isfile(full_path):
        raise HTTPException(status_code=404, detail="File not found")

    if staff_location_ids(user) is not None:
        att = db.query(Attachment).filter(Attachment.url == file_url).first()
        shp = db.query(Shipment).filter(Shipment.challan_pdf_url == file_url).first()
        if not att and not shp:
            raise HTTPException(status_code=404, detail="File not found")
        if att and not attachment_visible_to_user(db, user, att.entity_type, att.entity_id):
            raise HTTPException(status_code=404, detail="File not found")
        if shp and not can_read_record(user, shp.from_location, shp.to_location):
            raise HTTPException(status_code=404, detail="File not found")

    extension = os.path.splitext(full_path)[1].lower()
    media_type = mime_for_extension(extension)
    inline_types = is_image(extension) or extension == ".pdf"
    disposition = "inline" if inline_types else "attachment"
    return FileResponse(
        full_path,
        media_type=media_type,
        content_disposition_type=disposition,
        filename=safe_filename_part(os.path.basename(full_path), "download"),
        headers={
            "Content-Security-Policy": FILE_CSP,
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        },
    )
