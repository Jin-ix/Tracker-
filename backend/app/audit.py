import json
import datetime
from sqlalchemy.orm import Session
from app.models import AuditLog

def log_audit(
    db: Session,
    actor: str,
    action: str,
    entity: str,
    entity_id: str,
    before: dict = None,
    after: dict = None
):
    """
    Creates an append-only audit_log record capturing before and after state.
    """
    audit_entry = AuditLog(
        actor=actor,
        action=action,
        entity=entity,
        entity_id=entity_id,
        before=before,
        after=after,
        timestamp=datetime.datetime.utcnow()
    )
    db.add(audit_entry)
    db.commit()
    return audit_entry
