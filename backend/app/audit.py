import json
import datetime
import logging
from sqlalchemy.orm import Session
from app.models import AuditLog, UserActivityLog, RolePermission

logger = logging.getLogger("tracker.audit")

ROLE_PERMISSIONS_MATRIX = {
    "admin": [
        ("users.manage", "Create, edit, approve, reject, suspend and manage user accounts"),
        ("roles.assign", "Assign Operator/Viewer roles and manage Admin accounts within 3-slot limit"),
        ("inward.read", "View all inward delivery challans and receipts"),
        ("inward.write", "Create and edit inward delivery challans and receipts"),
        ("outward.read", "View all outward delivery challans and allocations"),
        ("outward.write", "Create, allocate, and dispatch outward delivery challans"),
        ("parts.manage", "Create, edit, delete, and manage parts, catalogue, parties, and locations"),
        ("qr.scan", "Scan QR codes and record lifecycle updates across facilities"),
        ("attachments.manage", "Upload, view, and delete attachments"),
        ("reports.view", "Access analytics, stock movements, and report exports"),
        ("audit.view", "View security logs, activity logs, and full historical records"),
        ("settings.manage", "Configure system, company, and notification settings"),
    ],
    "operator": [
        ("inward.read", "View facility inward delivery challans and receipts"),
        ("inward.write", "Create inward receipts and register received units"),
        ("outward.read", "View facility outward delivery challans and allocations"),
        ("outward.write", "Create outward dispatches and allocations"),
        ("parts.read", "View parts, catalogue, and UID traceability records"),
        ("qr.scan", "Scan QR codes and record operational inspections/movements"),
        ("attachments.upload", "Upload images and supporting operational documents"),
        ("history.view", "View operational movement history for assigned facilities"),
    ],
    "staff": [
        ("inward.read", "View facility inward delivery challans and receipts"),
        ("inward.write", "Create inward receipts and register received units"),
        ("outward.read", "View facility outward delivery challans and allocations"),
        ("outward.write", "Create outward dispatches and allocations"),
        ("parts.read", "View parts, catalogue, and UID traceability records"),
        ("qr.scan", "Scan QR codes and record operational inspections/movements"),
        ("attachments.upload", "Upload images and supporting operational documents"),
        ("history.view", "View operational movement history for assigned facilities"),
    ],
    "viewer": [
        ("dashboard.read", "View read-only operational and executive dashboards"),
        ("inward.read", "View inward delivery challans and receipts (read-only)"),
        ("outward.read", "View outward delivery challans and allocations (read-only)"),
        ("parts.read", "Search parts, catalogue, and UID traceability records"),
        ("qr.scan", "Verify QR codes and inspect digital part passports (read-only)"),
        ("reports.view", "View historical records and permitted read-only reports"),
    ],
}


def seed_role_permissions(db: Session) -> None:
    """Idempotently sync the role_permissions reference table."""
    existing = {(rp.role, rp.permission) for rp in db.query(RolePermission).all()}
    added = False
    for role, perms in ROLE_PERMISSIONS_MATRIX.items():
        for perm, desc in perms:
            if (role, perm) not in existing:
                db.add(RolePermission(role=role, permission=perm, description=desc))
                added = True
    if added:
        db.commit()


def log_user_activity(
    user_id: str | None,
    action: str,
    module: str,
    *,
    record_id: str | None = None,
    detail: str | None = None,
    ip_address: str | None = None,
    request=None,
) -> None:
    """Persist an append-only user activity entry in an isolated session (never breaks caller flow)."""
    from app.database import SessionLocal

    try:
        if request is not None and ip_address is None:
            ip_address = request.client.host if request.client else None
        entry = UserActivityLog(
            user_id=(str(user_id)[:50] if user_id else None),
            action=str(action)[:80],
            module=str(module)[:80],
            record_id=(str(record_id)[:100] if record_id else None),
            detail=(str(detail).replace("\n", " ").replace("\r", " ")[:500] if detail else None),
            ip_address=(str(ip_address)[:64] if ip_address else None),
            created_at=datetime.datetime.utcnow(),
        )
        session = SessionLocal()
        try:
            session.add(entry)
            session.commit()
        finally:
            session.close()
    except Exception as exc:  # pragma: no cover
        logger.warning("Failed to record user activity %s/%s: %s", module, action, type(exc).__name__)


def _json_safe(payload: dict | None) -> dict | None:
    if payload is None:
        return None
    return json.loads(json.dumps(payload, default=str))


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
        before=_json_safe(before),
        after=_json_safe(after),
        timestamp=datetime.datetime.utcnow()
    )
    db.add(audit_entry)
    db.commit()
    return audit_entry
