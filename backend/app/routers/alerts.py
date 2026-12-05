import datetime
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from typing import List, Optional
from app.database import get_db
from app.models import Alert, User
from app.schemas import AlertOut
from app.rbac import require_admin_or_viewer, require_admin

router = APIRouter(prefix="/alerts", tags=["alerts"])

@router.get("", response_model=List[AlertOut])
def list_alerts(
    acknowledged: Optional[bool] = None,
    severity: Optional[str] = Query(None, max_length=30),
    skip: int = Query(0, ge=0, le=1000000),
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    user: User = Depends(require_admin_or_viewer)
):
    query = db.query(Alert)
    if acknowledged is True:
        query = query.filter(Alert.acknowledged_at.isnot(None))
    elif acknowledged is False:
        query = query.filter(Alert.acknowledged_at.is_(None))
    if severity:
        query = query.filter(Alert.severity == severity)
        
    return query.order_by(Alert.raised_at.desc()).offset(skip).limit(limit).all()

@router.post("/{alert_id}/acknowledge")
def acknowledge_alert(
    alert_id: str,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin)
):
    alert = db.query(Alert).filter(Alert.id == alert_id).first()
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found")
        
    alert.acknowledged_by = admin.id
    alert.acknowledged_at = datetime.datetime.utcnow()
    db.commit()
    return {"message": f"Alert {alert_id} acknowledged by {admin.name}"}
