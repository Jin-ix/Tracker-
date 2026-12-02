from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import SystemSetting, User
from app.rbac import require_admin, require_admin_or_viewer

router = APIRouter(prefix="/settings", tags=["settings"])

DEFAULT_SETTINGS = {
    "company_details": {
        "name": "PRECISION MECHANICAL ENGINEERING PVT LTD",
        "address": "Plot 42, Industrial Area Phase II, Auto Cluster, Pune 411018",
        "gst": "27AABCP1234F1Z5",
        "contact": "+91 20 2748 1100 | dispatch@precisionmech.internal"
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

@router.get("")
def get_all_settings(db: Session = Depends(get_db), user: User = Depends(require_admin_or_viewer)):
    settings_records = db.query(SystemSetting).all()
    current = DEFAULT_SETTINGS.copy()
    for s in settings_records:
        current[s.key] = s.value
    return current

@router.put("/{key}")
def update_setting(key: str, payload: dict, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    record = db.query(SystemSetting).filter(SystemSetting.key == key).first()
    if not record:
        record = SystemSetting(key=key, value=payload.get("value", payload))
        db.add(record)
    else:
        record.value = payload.get("value", payload)
    db.commit()
    return {"status": "saved", "key": key, "value": record.value}
