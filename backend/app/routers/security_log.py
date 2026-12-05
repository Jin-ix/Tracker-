"""Security event log access (admin only, read-only).

The underlying ``security_log`` table is append-only: no endpoint can modify or delete
entries, and the database rejects such statements outright.
"""
import datetime

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import SecurityLog, User
from app.rbac import require_admin
from app.schemas import SecurityEventOut, SecurityEventTypeCount
from app.security.ids import escape_like

router = APIRouter(prefix="/security", tags=["security"])

OUTCOMES = ("success", "failure", "denied")


def _parse_date(value, end_of_day: bool = False):
    if not value:
        return None
    try:
        day = datetime.datetime.strptime(value[:10], "%Y-%m-%d")
    except ValueError:
        return None
    if end_of_day:
        day = day.replace(hour=23, minute=59, second=59)
    return day


@router.get("/events", response_model=SecurityEventOut)
def list_security_events(
    event_type: str = Query(None, max_length=50, pattern=r"^[a-z_]{1,50}$"),
    outcome: str = Query(None, pattern=r"^(success|failure|denied)$"),
    user_id: str = Query(None, max_length=50, pattern=r"^[A-Za-z0-9._-]{1,50}$"),
    username: str = Query(None, max_length=100),
    date_from: str = Query(None, max_length=10),
    date_to: str = Query(None, max_length=10),
    skip: int = Query(0, ge=0, le=1000000),
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    query = db.query(SecurityLog)
    if event_type:
        query = query.filter(SecurityLog.event_type == event_type)
    if outcome:
        query = query.filter(SecurityLog.outcome == outcome)
    if user_id:
        query = query.filter(SecurityLog.user_id == user_id)
    if username:
        query = query.filter(SecurityLog.username.ilike(f"%{escape_like(username)}%", escape="\\"))
    since = _parse_date(date_from)
    until = _parse_date(date_to, end_of_day=True)
    if since:
        query = query.filter(SecurityLog.timestamp >= since)
    if until:
        query = query.filter(SecurityLog.timestamp <= until)

    total = query.with_entities(func.count(SecurityLog.id)).scalar() or 0
    items = query.order_by(SecurityLog.timestamp.desc(), SecurityLog.id.desc()).offset(skip).limit(limit).all()
    return {"total": total, "items": items}


@router.get("/event-types", response_model=list[SecurityEventTypeCount])
def security_event_types(db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    rows = (
        db.query(SecurityLog.event_type, func.count(SecurityLog.id))
        .group_by(SecurityLog.event_type)
        .order_by(SecurityLog.event_type)
        .all()
    )
    return [{"event_type": name, "count": count} for name, count in rows]


@router.get("/login-activity", response_model=SecurityEventOut)
def login_activity(
    limit: int = Query(25, ge=1, le=200),
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Most recent sign-in attempts (successes, failures and lockouts)."""
    query = db.query(SecurityLog).filter(
        SecurityLog.event_type.in_(["login_success", "login_failed", "login_locked", "logout"])
    )
    total = query.with_entities(func.count(SecurityLog.id)).scalar() or 0
    items = query.order_by(SecurityLog.timestamp.desc(), SecurityLog.id.desc()).limit(limit).all()
    return {"total": total, "items": items}
