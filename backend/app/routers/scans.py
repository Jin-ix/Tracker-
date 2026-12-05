import uuid
import datetime
from fastapi import APIRouter, Depends, HTTPException, Request, status, Query
from sqlalchemy.orm import Session
from typing import List, Optional
from app.database import get_db
from app.models import (
    Part, PartStatus, QualityStatus, PartUnit, StockMovement,
    User, ScanEvent, Alert, Location, ItemCondition, Shipment, ShipmentItem, ShipmentStatus
)
from app.schemas import ScanEventCreate, ScanEventOut, QrVerifyRequest
from app.rbac import get_current_user, require_operator_or_admin, check_location_permission, require_admin_or_viewer, can_read_record
from app.qr_payload import parse_and_verify_qr_payload, MalformedPayloadError, InvalidVersionError
from app.config import settings
from app.realtime import manager
from app.notifications import Notifier
from app.audit import log_audit
from app.security.logging import (
    EVENT_DISPATCH, EVENT_QR_INVALID, EVENT_QR_LOOKUP_FAILED, EVENT_RETURN, EVENT_SCAN_RECORDED, log_security_event,
)
from app.security.rate_limit import rate_limit

router = APIRouter(prefix="/scans", tags=["scans"])


def _serialize_unit_for_scan(unit: PartUnit) -> dict:
    cat = unit.catalog
    loc = unit.location
    return {
        "id": unit.uid,
        "uid": unit.uid,
        "entity_kind": "part_unit",
        "part_number": cat.part_number if cat else unit.uid,
        "revision": cat.revision if cat else "A",
        "name": cat.name if cat else "Mechanical Component",
        "material": cat.material if cat else "",
        "description": unit.description or (cat.description if cat else ""),
        "lot": unit.lot_number,
        "serial": unit.serial_number,
        "quantity": unit.quantity or 1,
        "status": unit.current_status,
        "current_location": unit.current_location_id,
        "location_name": loc.name if loc else unit.current_location_id,
        "storage_location": unit.storage_location,
        "custodian_name": unit.custodian_name,
        "client_name": unit.client.name if unit.client else None,
        "supplier_name": unit.supplier.name if unit.supplier else None,
        "quality_status": "Rejected" if unit.current_status in ["Rejected", "Quarantined"] else "Passed",
        "qr_token": unit.qr_token,
        "qr_version": unit.qr_version or "PT2",
        "manufactured_on": unit.created_at.strftime("%Y%m%d") if unit.created_at else "",
    }


@router.post("/verify-code")
def verify_scanned_code(
    payload: QrVerifyRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    Verifies a scanned QR payload string or manual UID.
    Supports:
    - PT2|<qr_token>|<sig8> (secure non-guessable token reference)
    - PT1|...|<sig8> (legacy signed format)
    - CHALLAN|SHP-ID|DC-NUM (consignment batch)
    - Manual UID / QR token lookup

    The QR code is only a lookup key: nothing printed inside it is trusted, every answer is
    built from the database record for the authenticated caller, and failed lookups are
    throttled and recorded in the security log (never the payload itself).
    """
    rate_limit("qr-verify", 120, 60, key="ip+user")(request, user)
    raw_code = payload.qr_payload.strip()
    if not raw_code:
        raise HTTPException(status_code=400, detail="Empty QR payload")

    def not_found(reason: str):
        log_security_event(EVENT_QR_LOOKUP_FAILED, "failure", user=user, request=request, detail=reason)
        raise HTTPException(status_code=404, detail="No part is registered for this code.")

    # 1. Consignment challan code
    if raw_code.startswith("CHALLAN|"):
        parts = raw_code.split("|")
        if len(parts) >= 2:
            shp_id = parts[1]
            shipment = db.query(Shipment).filter(Shipment.id == shp_id).first()
            if not shipment:
                not_found("unknown challan")
            if not can_read_record(user, shipment.from_location, shipment.to_location):
                not_found("challan outside assigned facilities")
            return {
                "type": "challan",
                "shipment_id": shipment.id,
                "challan_number": shipment.challan_number,
                "from_location": shipment.from_location,
                "to_location": shipment.to_location,
                "status": shipment.status,
                "parts": [
                    {
                        "part_id": itm.part_id,
                        "part_number": itm.part.part_number if itm.part else "",
                        "name": itm.part.name if itm.part else "",
                        "quantity_sent": itm.quantity_sent,
                        "condition": itm.condition
                    }
                    for itm in shipment.items
                ]
            }

    # 2. Direct manual UID or QR Token lookup (no pipe separator)
    if "|" not in raw_code:
        unit = db.query(PartUnit).filter(
            (PartUnit.uid == raw_code) | (PartUnit.id == raw_code) | (PartUnit.qr_token == raw_code)
        ).first()
        if unit:
            if not can_read_record(user, unit.current_location_id):
                not_found("uid outside assigned facilities")
            return {
                "type": "part",
                "entity_kind": "part_unit",
                "uid": unit.uid,
                "valid": True,
                "signature_verified": True,
                "part": _serialize_unit_for_scan(unit),
            }

        part = db.query(Part).filter(Part.id == raw_code).first()
        if part:
            if not can_read_record(user, part.current_location):
                not_found("uid outside assigned facilities")
            return {
                "type": "part",
                "entity_kind": "part",
                "uid": part.id,
                "valid": True,
                "signature_verified": True,
                "part": {
                    "id": part.id,
                    "uid": part.id,
                    "part_number": part.part_number,
                    "revision": part.revision,
                    "name": part.name,
                    "material": part.material,
                    "lot": part.lot,
                    "serial": part.serial,
                    "quantity": part.quantity,
                    "status": part.status,
                    "current_location": part.current_location,
                    "origin_location": part.origin_location,
                    "quality_status": part.quality_status,
                    "manufactured_on": part.manufactured_on
                }
            }

        raise not_found("unknown uid")

    # 3. Signed QR Payload (PT2 or PT1)
    try:
        data, is_valid = parse_and_verify_qr_payload(raw_code, settings.QR_HMAC_SECRET, settings.previous_qr_secrets)
    except (MalformedPayloadError, InvalidVersionError) as e:
        alert = Alert(
            id=f"ALT-{uuid.uuid4().hex[:8].upper()}",
            type="invalid_code",
            message="Malformed QR code scanned: the data does not match any supported label format",
            severity="critical",
            raised_at=datetime.datetime.utcnow()
        )
        db.add(alert)
        db.commit()
        Notifier.dispatch_alert("invalid_code", alert.message, severity="critical")
        log_security_event(EVENT_QR_INVALID, "failure", user=user, request=request, detail="malformed payload")
        raise HTTPException(status_code=400, detail="Invalid code: the label data is malformed.")

    if not is_valid:
        alert = Alert(
            id=f"ALT-{uuid.uuid4().hex[:8].upper()}",
            type="invalid_code",
            part_id=data.get("part_id") if data.get("version") == "PT1" else None,
            message=f"Tampered QR code signature detected on scanned payload ({data.get('version')})",
            severity="critical",
            raised_at=datetime.datetime.utcnow()
        )
        db.add(alert)
        db.commit()
        Notifier.dispatch_alert("invalid_code", alert.message, severity="critical")
        log_security_event(EVENT_QR_INVALID, "failure", user=user, request=request, detail="invalid signature")
        raise HTTPException(status_code=400, detail="Invalid signature: tampered code detected")

    # 3a. PT2 opaque token lookup
    if data.get("version") == "PT2":
        unit = db.query(PartUnit).filter(PartUnit.qr_token == data["qr_token"]).first()
        if not unit:
            not_found("signed payload with unknown token")
        if not can_read_record(user, unit.current_location_id):
            not_found("uid outside assigned facilities")
        return {
            "type": "part",
            "entity_kind": "part_unit",
            "uid": unit.uid,
            "valid": True,
            "signature_verified": True,
            "part": _serialize_unit_for_scan(unit),
        }

    # 3b. PT1 lookup (check Part first, then PartUnit)
    part = db.query(Part).filter(Part.id == data["part_id"]).first()
    if part:
        if not can_read_record(user, part.current_location):
            not_found("uid outside assigned facilities")
        mismatches = []
        if part.part_number != data["part_number"]:
            mismatches.append(f"Part Number (DB: {part.part_number}, QR: {data['part_number']})")
        if part.lot != data["lot"]:
            mismatches.append(f"Lot (DB: {part.lot}, QR: {data['lot']})")
        if part.serial != data["serial"]:
            mismatches.append(f"Serial (DB: {part.serial}, QR: {data['serial']})")

        if mismatches:
            msg = f"Data mismatch on part {part.id}: {', '.join(mismatches)}. DB wins."
            alt = Alert(
                id=f"ALT-{uuid.uuid4().hex[:8].upper()}",
                type="data_mismatch",
                part_id=part.id,
                message=msg,
                severity="warning",
                raised_at=datetime.datetime.utcnow()
            )
            db.add(alt)
            db.commit()

        return {
            "type": "part",
            "entity_kind": "part",
            "uid": part.id,
            "valid": True,
            "signature_verified": True,
            "part": {
                "id": part.id,
                "uid": part.id,
                "part_number": part.part_number,
                "revision": part.revision,
                "name": part.name,
                "material": part.material,
                "lot": part.lot,
                "serial": part.serial,
                "quantity": part.quantity,
                "status": part.status,
                "current_location": part.current_location,
                "origin_location": part.origin_location,
                "quality_status": part.quality_status,
                "manufactured_on": part.manufactured_on
            }
        }

    unit = db.query(PartUnit).filter((PartUnit.uid == data["part_id"]) | (PartUnit.id == data["part_id"])).first()
    if unit:
        if not can_read_record(user, unit.current_location_id):
            not_found("uid outside assigned facilities")
        return {
            "type": "part",
            "entity_kind": "part_unit",
            "uid": unit.uid,
            "valid": True,
            "signature_verified": True,
            "part": _serialize_unit_for_scan(unit),
        }

    not_found("signed payload for unknown part")


@router.post("/record")
async def record_scan(
    event_in: ScanEventCreate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_operator_or_admin)
):
    """
    Records a scan event (Scan, Dispatch, Receive, Inspect) for both legacy Part & PartUnit.
    Idempotent: if client_event_id already exists, returns immediately.
    """
    rate_limit("scan-record", 120, 60, key="user")(request, user)
    # 1. Idempotency Check (legacy ScanEvent or PartUnit StockMovement)
    existing_event = db.query(ScanEvent).filter(ScanEvent.client_event_id == event_in.client_event_id).first()
    if existing_event:
        return {
            "status": "already_recorded",
            "message": "Scan event was already processed (idempotent sync)",
            "event_id": existing_event.id,
            "part_status": existing_event.part.status if existing_event.part else None
        }

    existing_movement = db.query(StockMovement).filter(
        StockMovement.reference_type == "qr_scan",
        StockMovement.reference_id == event_in.client_event_id
    ).first()
    if existing_movement:
        return {
            "status": "already_recorded",
            "message": "Scan event was already processed (idempotent sync)",
            "event_id": existing_movement.id,
            "part_status": existing_movement.after_status
        }

    # 2. Check location permission
    if not check_location_permission(user, event_in.location):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"User '{user.username}' is not authorized to record scans at location '{event_in.location}'"
        )

    # 3. Resolve Part or PartUnit
    part_id = event_in.part_id
    qr_token = None
    sig_verified = True

    if event_in.qr_payload:
        try:
            p_data, is_valid = parse_and_verify_qr_payload(
                event_in.qr_payload, settings.QR_HMAC_SECRET, settings.previous_qr_secrets
            )
            if not is_valid and not event_in.offline_flag:
                raise HTTPException(status_code=400, detail="Invalid signature on QR code")
            if p_data.get("version") == "PT2":
                qr_token = p_data["qr_token"]
            else:
                part_id = p_data["part_id"]
            sig_verified = is_valid
        except HTTPException:
            raise
        except Exception:
            if not part_id:
                raise HTTPException(status_code=400, detail="Cannot decode QR payload.")

    part = db.query(Part).filter(Part.id == part_id).first() if part_id else None
    unit = None
    if not part:
        if qr_token:
            unit = db.query(PartUnit).filter(PartUnit.qr_token == qr_token).first()
        if not unit and part_id:
            unit = db.query(PartUnit).filter((PartUnit.uid == part_id) | (PartUnit.id == part_id)).first()

    if not part and not unit:
        raise HTTPException(status_code=404, detail=f"Part '{part_id or qr_token}' not found in database")

    action = event_in.action.title()
    alerts_to_create = []

    # Branch A: PartUnit lifecycle scan handling (no FK dependency on legacy `parts` table)
    if unit and not part:
        # Serialize concurrent scans of the same unit and re-read it under the lock.
        unit = db.query(PartUnit).filter(PartUnit.id == unit.id).with_for_update().first()
        if action != "Receive" and not check_location_permission(user, unit.current_location_id):
            origin_dispatched_here = (
                action == "Dispatch"
                and unit.current_status in ["Dispatched", "In Transit"]
                and bool(user.assigned_locations)
                and db.query(StockMovement.id)
                .filter(
                    StockMovement.part_unit_id == unit.id,
                    StockMovement.movement_type == "OUTWARD",
                    StockMovement.from_location_id.in_(user.assigned_locations),
                )
                .first()
                is not None
            )
            if not origin_dispatched_here:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Not authorized to mutate a part unit located at another facility.",
                )
        before_status = unit.current_status
        mv_type = "STATUS_CHANGE"
        to_loc = event_in.location
        from_loc = unit.current_location_id

        if action == "Dispatch":
            if unit.current_status in ["Dispatched", "In Transit", "Rejected", "Quarantined", "Lost", "Retired"]:
                raise HTTPException(status_code=400, detail=f"Part '{unit.uid}' cannot be dispatched in status '{unit.current_status}'")
            if not event_in.destination:
                raise HTTPException(status_code=400, detail="Destination location is required for Dispatch")
            # Atomic guard: the status transition only succeeds if the unit is still in the
            # state that was just read, so two concurrent dispatches cannot both succeed.
            claimed = (
                db.query(PartUnit)
                .filter(PartUnit.id == unit.id, PartUnit.current_status == before_status)
                .update({"current_status": "Dispatched"}, synchronize_session=False)
            )
            if claimed != 1:
                raise HTTPException(status_code=409, detail=f"Part '{unit.uid}' was changed by another request. Reload and try again.")
            unit.current_status = "Dispatched"
            unit.current_location_id = event_in.destination
            to_loc = event_in.destination
            mv_type = "OUTWARD"
        elif action == "Receive":
            if unit.current_status not in ["Dispatched", "In Transit"]:
                raise HTTPException(status_code=400, detail=f"Cannot receive part '{unit.uid}': status is '{unit.current_status}'")
            unit.current_status = "Available" if (event_in.condition or "OK") == "OK" else "Quarantined"
            unit.current_location_id = event_in.location
            mv_type = "RETURN"
        elif action == "Inspect":
            result = (event_in.inspection_result or "Passed").title()
            mv_type = "INSPECTION"
            if result == "Passed":
                unit.current_status = "Available"
            elif result == "Rejected":
                unit.current_status = "Quarantined"
            elif result == "Rework":
                unit.current_status = "Under Repair"
            else:
                unit.current_status = "Under Inspection"
        else:
            mv_type = "STATUS_CHANGE"

        mv = StockMovement(
            part_unit_id=unit.id,
            movement_type=mv_type,
            from_location_id=from_loc,
            to_location_id=to_loc,
            reference_type="qr_scan",
            reference_id=event_in.client_event_id,
            quantity=event_in.quantity or 1,
            condition=event_in.condition or event_in.inspection_result,
            before_status=before_status,
            after_status=unit.current_status,
            performed_by=user.id,
            timestamp=datetime.datetime.utcnow(),
            notes=event_in.notes or f"{action} scan via {event_in.device}",
        )
        db.add(mv)
        db.commit()
        db.refresh(mv)

        log_security_event(
            EVENT_DISPATCH if action == "Dispatch" else EVENT_RETURN if action == "Receive" else EVENT_SCAN_RECORDED,
            "success", user=user, request=request, resource_type="PartUnit", resource_id=unit.uid,
            detail=f"scan action={action}",
        )
        await manager.broadcast({
            "type": "scan_event",
            "event": {
                "id": mv.id,
                "part_id": unit.uid,
                "part_name": unit.catalog.name if unit.catalog else unit.uid,
                "part_number": unit.catalog.part_number if unit.catalog else unit.uid,
                "action": action,
                "location": event_in.location,
                "user_id": user.id,
                "user_name": user.name,
                "timestamp": mv.timestamp.isoformat(),
                "part_status": unit.current_status,
                "device": event_in.device,
            },
            "alerts": [],
        }, location_id=to_loc)
        return {
            "status": "success",
            "event_id": mv.id,
            "action": action,
            "part_id": unit.uid,
            "part_status": unit.current_status,
            "current_location": unit.current_location_id,
            "alerts_raised": 0,
        }

    # Branch B: Legacy Part flow
    if action != "Receive" and not check_location_permission(user, part.current_location):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to mutate a part located at another facility.",
        )
    if action == "Dispatch":
        if part.quality_status == QualityStatus.REJECTED.value or part.status == PartStatus.REJECTED.value:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cannot dispatch rejected part '{part.id}'. Quality status is Rejected."
            )
        if part.status == PartStatus.DISPATCHED.value or part.status == PartStatus.IN_TRANSIT.value:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Part '{part.id}' is already in transit / dispatched"
            )
        if not event_in.destination:
            raise HTTPException(status_code=400, detail="Destination location is required for Dispatch")

        part.status = PartStatus.DISPATCHED.value
        part.current_location = event_in.destination

    elif action == "Receive":
        if part.status not in [PartStatus.DISPATCHED.value, PartStatus.IN_TRANSIT.value]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cannot receive part '{part.id}': part status is '{part.status}', must be Dispatched or In Transit"
            )
        if part.current_location != event_in.location:
            alert_msg = f"Destination mismatch: Part {part.id} was routed to {part.current_location} but scanned at {event_in.location}"
            alerts_to_create.append(
                Alert(
                    id=f"ALT-{uuid.uuid4().hex[:8].upper()}",
                    type="destination_mismatch",
                    part_id=part.id,
                    shipment_id=event_in.shipment_id,
                    message=alert_msg,
                    severity="warning",
                    raised_at=datetime.datetime.utcnow()
                )
            )

        cond = (event_in.condition or "OK").upper()
        if cond == "DAMAGED":
            alerts_to_create.append(
                Alert(
                    id=f"ALT-{uuid.uuid4().hex[:8].upper()}",
                    type="damaged_receipt",
                    part_id=part.id,
                    shipment_id=event_in.shipment_id,
                    message=f"Part {part.id} received in DAMAGED condition at {event_in.location}",
                    severity="error",
                    raised_at=datetime.datetime.utcnow()
                )
            )
        elif cond == "SHORT":
            alerts_to_create.append(
                Alert(
                    id=f"ALT-{uuid.uuid4().hex[:8].upper()}",
                    type="short_receipt",
                    part_id=part.id,
                    shipment_id=event_in.shipment_id,
                    message=f"Part {part.id} received with SHORT quantity at {event_in.location}",
                    severity="warning",
                    raised_at=datetime.datetime.utcnow()
                )
            )

        part.status = PartStatus.RECEIVED.value
        part.current_location = event_in.location

    elif action == "Inspect":
        result = (event_in.inspection_result or "Passed").title()
        if result == "Passed":
            part.quality_status = QualityStatus.PASSED.value
            part.status = PartStatus.INSPECTED.value
        elif result == "Rejected":
            part.quality_status = QualityStatus.REJECTED.value
            part.status = PartStatus.REJECTED.value
            alerts_to_create.append(
                Alert(
                    id=f"ALT-{uuid.uuid4().hex[:8].upper()}",
                    type="rejected_part",
                    part_id=part.id,
                    message=f"Part {part.id} rejected during quality inspection at {event_in.location}. Notes: {event_in.notes or 'None'}",
                    severity="error",
                    raised_at=datetime.datetime.utcnow()
                )
            )
        elif result == "Rework":
            part.quality_status = QualityStatus.REWORK.value
            part.status = PartStatus.REWORK.value

    scan_event = ScanEvent(
        client_event_id=event_in.client_event_id,
        part_id=part.id,
        user_id=user.id,
        action=action,
        timestamp=datetime.datetime.utcnow(),
        location=event_in.location,
        gps=event_in.gps,
        device=event_in.device,
        shipment_id=event_in.shipment_id,
        offline_flag=event_in.offline_flag,
        signature_verified=sig_verified,
        notes=event_in.notes
    )
    db.add(scan_event)

    for alt in alerts_to_create:
        db.add(alt)
        Notifier.dispatch_alert(alt.type, alt.message, alt.severity)

    db.commit()
    db.refresh(scan_event)

    broadcast_data = {
        "type": "scan_event",
        "event": {
            "id": scan_event.id,
            "part_id": part.id,
            "part_name": part.name,
            "part_number": part.part_number,
            "action": action,
            "location": event_in.location,
            "user_id": user.id,
            "user_name": user.name,
            "timestamp": scan_event.timestamp.isoformat(),
            "part_status": part.status,
            "device": event_in.device
        },
        "alerts": [
            {"id": a.id, "type": a.type, "message": a.message, "severity": a.severity}
            for a in alerts_to_create
        ]
    }
    await manager.broadcast(broadcast_data, location_id=part.current_location)

    return {
        "status": "success",
        "event_id": scan_event.id,
        "action": action,
        "part_id": part.id,
        "part_status": part.status,
        "quality_status": part.quality_status,
        "current_location": part.current_location,
        "alerts_raised": len(alerts_to_create)
    }


@router.get("/logs", response_model=List[ScanEventOut])
def get_scan_logs(
    part_id: Optional[str] = Query(None, max_length=64),
    action: Optional[str] = Query(None, max_length=30),
    location: Optional[str] = Query(None, max_length=50),
    user_id: Optional[str] = Query(None, max_length=50),
    skip: int = Query(0, ge=0, le=1000000),
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    user: User = Depends(require_admin_or_viewer)
):
    query = db.query(ScanEvent)
    if part_id:
        query = query.filter(ScanEvent.part_id == part_id)
    if action:
        query = query.filter(ScanEvent.action == action)
    if location:
        query = query.filter(ScanEvent.location == location)
    if user_id:
        query = query.filter(ScanEvent.user_id == user_id)

    return query.order_by(ScanEvent.timestamp.desc()).offset(skip).limit(limit).all()


@router.get("/my-history", response_model=List[ScanEventOut])
def get_my_history(
    limit: int = Query(50, ge=1, le=500),
    db: Session = Depends(get_db),
    user: User = Depends(require_operator_or_admin)
):
    """Operator's own scan history"""
    return db.query(ScanEvent).filter(ScanEvent.user_id == user.id).order_by(ScanEvent.timestamp.desc()).limit(limit).all()
