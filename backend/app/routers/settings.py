"""System settings (admin only).

Viewers no longer read system configuration. Values are written per allowlisted key with a
structure check against the defaults, so arbitrary or credential-like data cannot be pushed
into the settings table through this endpoint.
"""
import datetime

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy.orm import Session

from app.audit import log_audit
from app.database import get_db
from app.models import SystemSetting, User
from app.rbac import require_admin
from app.security.logging import EVENT_SETTING_CHANGED, log_security_event
from app.security.rate_limit import rate_limit

router = APIRouter(prefix="/settings", tags=["settings"])

DEFAULT_SETTINGS = {
    "company_details": {
        "name": "",
        "address": "",
        "gst": "",
        "contact": ""
    },
    "part_numbering": {
        "prefix": "PRT",
        "format": "PRT-{YEAR}-{SEQ6}"
    },
    "challan_numbering": {
        "prefix": "DC",
        "format": "DC/{FY}/{SEQ4}"
    },
    "label_template": {
        "default_width_mm": 50,
        "default_height_mm": 30,
        "code_type": "QR",
        "error_correction": "Q"
    },
    "notifications": {
        "email_enabled": True,
        "telegram_enabled": False,
        "whatsapp_enabled": False
    }
}

COMPANY_FIELDS = ("name", "address", "gst", "contact")


class CompanyDetails(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(default="", max_length=150)
    address: str = Field(default="", max_length=255)
    gst: str = Field(default="", max_length=20, pattern=r"^[A-Za-z0-9]{0,20}$")
    contact: str = Field(default="", max_length=100)


class SettingUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    value: dict


def validate_setting_value(key: str, value: dict) -> dict:
    """Accept only the keys and primitive types defined in DEFAULT_SETTINGS for ``key``."""
    template = DEFAULT_SETTINGS.get(key)
    if template is None:
        raise HTTPException(status_code=404, detail="Unknown settings key")
    if not isinstance(value, dict):
        raise HTTPException(status_code=422, detail="value must be an object")
    if key == "company_details":
        try:
            return CompanyDetails.model_validate(value).model_dump()
        except ValidationError as exc:
            raise HTTPException(status_code=422, detail=[
                {"loc": ["value", *err.get("loc", ())], "msg": err.get("msg"), "type": err.get("type")} for err in exc.errors()
            ])
    cleaned = {}
    for field, default in template.items():
        if field not in value:
            continue
        candidate = value[field]
        if isinstance(default, bool):
            if not isinstance(candidate, bool):
                raise HTTPException(status_code=422, detail=f"'{field}' must be a boolean")
        elif isinstance(default, (int, float)):
            if isinstance(candidate, bool) or not isinstance(candidate, (int, float)) or abs(candidate) > 1e9:
                raise HTTPException(status_code=422, detail=f"'{field}' must be a number")
        else:
            if not isinstance(candidate, str) or len(candidate) > 100:
                raise HTTPException(status_code=422, detail=f"'{field}' must be a string of at most 100 characters")
        cleaned[field] = candidate
    unknown = sorted(set(value) - set(template))
    if unknown:
        raise HTTPException(status_code=422, detail=f"Unknown settings fields: {', '.join(unknown[:5])}")
    return cleaned


@router.get("")
def get_all_settings(db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    settings_records = db.query(SystemSetting).all()
    current = {k: dict(v) if isinstance(v, dict) else v for k, v in DEFAULT_SETTINGS.items()}
    for record in settings_records:
        current[record.key] = record.value
    return current


@router.put("/{key}")
def update_setting(
    key: str,
    payload: SettingUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    if key not in DEFAULT_SETTINGS:
        raise HTTPException(status_code=404, detail="Unknown settings key")
    rate_limit("settings-update", 30, 60, key="user")(request, admin)
    value = validate_setting_value(key, payload.value)

    record = db.query(SystemSetting).filter(SystemSetting.key == key).first()
    before = record.value if record else None
    if not record:
        record = SystemSetting(key=key, value=value, description="System Settings", updated_at=datetime.datetime.utcnow())
        db.add(record)
    else:
        record.value = value
        record.updated_at = datetime.datetime.utcnow()
    db.commit()
    log_audit(db, admin.id, "UPDATE", "SystemSetting", key, before=before, after=value)
    log_security_event(EVENT_SETTING_CHANGED, "success", user=admin, request=request, resource_type="SystemSetting", resource_id=key)
    return {"status": "saved", "key": key, "value": record.value}
