import io
import datetime
from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session
from sqlalchemy import func
from typing import Dict, Any
import pandas as pd
from app.database import get_db
from app.models import (
    Part, PartUnit, PartCatalog, Shipment, ScanEvent, User, Location, Alert,
    AuditLog, InwardDC, OutwardDC, OutwardUnitAllocation, StockMovement
)
from app.rbac import require_admin_or_viewer

router = APIRouter(prefix="/reports", tags=["reports"])

@router.get("/dashboard-summary")
def get_dashboard_summary(db: Session = Depends(get_db), user=Depends(require_admin_or_viewer)):
    # Legacy Parts + Live 13-Table Serialized PartUnits combined counts
    legacy_parts = db.query(Part).all()
    part_units = db.query(PartUnit).all()

    total_parts = len(legacy_parts) + len(part_units)
    in_stock = (
        sum(1 for p in legacy_parts if p.status in ("In Stock", "Available"))
        + sum(1 for u in part_units if u.current_status in ("In Stock", "Available"))
    )
    in_transit = (
        sum(1 for p in legacy_parts if p.status in ("Dispatched", "In Transit", "Allocated"))
        + sum(1 for u in part_units if u.current_status in ("Dispatched", "In Transit", "Allocated"))
    )
    received = (
        sum(1 for p in legacy_parts if p.status == "Received")
        + sum(1 for u in part_units if u.current_status == "Received")
    )
    inspected = (
        sum(1 for p in legacy_parts if p.status == "Inspected")
        + sum(1 for u in part_units if u.current_status == "Inspected")
    )
    rejected = (
        sum(1 for p in legacy_parts if p.status == "Rejected")
        + sum(1 for u in part_units if u.current_status in ("Rejected", "Quarantined", "Damaged", "Lost"))
    )
    awaiting_inspection = (
        sum(1 for p in legacy_parts if p.quality_status == "Pending" and p.status not in ("Dispatched", "In Transit"))
        + sum(1 for u in part_units if u.current_status in ("Under Inspection", "Under Repair"))
    )

    today = datetime.datetime.utcnow().date()
    today_start = datetime.datetime.combine(today, datetime.time.min)

    dispatched_today = (
        db.query(func.count(ScanEvent.id)).filter(
            ScanEvent.action == "Dispatch",
            ScanEvent.timestamp >= today_start,
        ).scalar() or 0
    ) + (
        db.query(func.count(StockMovement.id)).filter(
            StockMovement.movement_type == "OUTWARD",
            StockMovement.timestamp >= today_start,
        ).scalar() or 0
    )

    received_today = (
        db.query(func.count(ScanEvent.id)).filter(
            ScanEvent.action.in_(["Receive", "Inward"]),
            ScanEvent.timestamp >= today_start,
        ).scalar() or 0
    ) + (
        db.query(func.count(StockMovement.id)).filter(
            StockMovement.movement_type.in_(["INWARD", "RETURN"]),
            StockMovement.timestamp >= today_start,
        ).scalar() or 0
    )

    active_shipments = (
        db.query(func.count(Shipment.id)).filter(
            Shipment.status.in_(["Created", "Dispatched", "In Transit"])
        ).scalar() or 0
    ) + (
        db.query(func.count(OutwardDC.id)).filter(
            OutwardDC.status.in_(["Draft", "Allocated", "Dispatched", "In Transit"])
        ).scalar() or 0
    )

    three_days_ago = datetime.datetime.utcnow() - datetime.timedelta(days=3)
    overdue_shipments = db.query(Shipment).filter(
        Shipment.status.in_(["Created", "Dispatched", "In Transit"]),
        Shipment.created_at < three_days_ago
    ).count()

    # Active alerts
    active_alerts = db.query(Alert).filter(Alert.acknowledged_at.is_(None)).order_by(Alert.raised_at.desc()).limit(10).all()
    critical_exceptions = sum(1 for a in active_alerts if a.severity in ["critical", "error", "high"])

    # Latest 10 scans
    latest_scans = db.query(ScanEvent).order_by(ScanEvent.timestamp.desc()).limit(10).all()

    # Recent 12 Stock Movements (13-table ledger)
    recent_mv_rows = db.query(StockMovement).order_by(StockMovement.timestamp.desc(), StockMovement.id.desc()).limit(12).all()
    user_map = {u.id: u.name for u in db.query(User).all()}
    recent_movements = [
        {
            "id": m.id,
            "uid": m.part_unit.uid if m.part_unit else m.part_unit_id,
            "part_name": m.part_unit.catalog.name if m.part_unit and m.part_unit.catalog else "",
            "movement_type": m.movement_type,
            "from_location": m.source_location_text or m.from_location_id,
            "to_location": m.destination_location_text or m.to_location_id,
            "reference_id": m.reference_id,
            "after_status": m.after_status,
            "performed_by": user_map.get(m.performed_by, m.performed_by),
            "timestamp": str(m.timestamp)[:19] if m.timestamp else "",
            "notes": m.notes,
        }
        for m in recent_mv_rows
    ]

    # Pending operational activities (Open Inward DCs, Open Outward DCs, Overdue Expected Returns)
    pending_inward = (
        db.query(InwardDC)
        .filter(InwardDC.status.in_(["Draft", "Partial"]))
        .order_by(InwardDC.created_at.desc())
        .limit(8)
        .all()
    )
    pending_outward = (
        db.query(OutwardDC)
        .filter(OutwardDC.status.in_(["Draft", "Allocated"]))
        .order_by(OutwardDC.created_at.desc())
        .limit(8)
        .all()
    )
    now = datetime.datetime.utcnow()
    overdue_return_dcs = (
        db.query(OutwardDC)
        .filter(
            OutwardDC.expected_return_date.isnot(None),
            OutwardDC.expected_return_date < now,
            OutwardDC.status.in_(["Dispatched", "In Transit"]),
        )
        .order_by(OutwardDC.expected_return_date.asc())
        .limit(8)
        .all()
    )

    pending_activities = {
        "open_inward_dcs": [
            {
                "id": dc.id,
                "dc_number": dc.dc_number,
                "vendor_name": dc.vendor.name if dc.vendor else dc.vendor_id,
                "location_id": dc.receiving_location_id,
                "status": dc.status,
                "received_date": str(dc.received_date)[:10] if dc.received_date else "",
            }
            for dc in pending_inward
        ],
        "open_outward_dcs": [
            {
                "id": dc.id,
                "dc_number": dc.dc_number,
                "vendor_name": dc.vendor.name if dc.vendor else dc.vendor_id,
                "location_id": dc.from_location_id,
                "status": dc.status,
                "dispatch_date": str(dc.dispatch_date)[:10] if dc.dispatch_date else "",
            }
            for dc in pending_outward
        ],
        "overdue_returns": [
            {
                "id": dc.id,
                "dc_number": dc.dc_number,
                "vendor_name": dc.vendor.name if dc.vendor else dc.vendor_id,
                "expected_return_date": str(dc.expected_return_date)[:10] if dc.expected_return_date else "",
                "status": dc.status,
            }
            for dc in overdue_return_dcs
        ],
    }

    # Location distribution (combined PartUnits + Legacy Parts)
    locs = db.query(Location).filter(Location.active == True).all()
    loc_counts_map: Dict[str, Dict[str, Any]] = {
        l.id: {"location_id": l.id, "name": l.name, "type": l.type, "count": 0}
        for l in locs
    }
    for u in part_units:
        lid = u.current_location_id or "UNKNOWN"
        if lid not in loc_counts_map:
            loc_counts_map[lid] = {"location_id": lid, "name": lid, "type": "plant", "count": 0}
        loc_counts_map[lid]["count"] += 1
    for p in legacy_parts:
        lid = p.current_location or "UNKNOWN"
        if lid not in loc_counts_map:
            loc_counts_map[lid] = {"location_id": lid, "name": lid, "type": "plant", "count": 0}
        loc_counts_map[lid]["count"] += 1

    location_distribution = sorted(loc_counts_map.values(), key=lambda x: x["count"], reverse=True)

    # Category / Material distribution
    mat_counts = db.query(PartCatalog.material, func.count(PartUnit.id)).join(
        PartUnit, PartUnit.catalog_id == PartCatalog.id
    ).group_by(PartCatalog.material).all()
    cat_map: Dict[str, int] = {r[0] or "Standard": r[1] for r in mat_counts}
    for r in db.query(Part.material, func.count(Part.id)).group_by(Part.material).all():
        key = r[0] or "Standard"
        cat_map[key] = cat_map.get(key, 0) + r[1]
    category_distribution = sorted(
        [{"name": k, "count": v} for k, v in cat_map.items()],
        key=lambda x: x["count"],
        reverse=True,
    )[:8]

    # Past 7 days movement trend (ScanEvents + StockMovements)
    movement_trends = []
    for i in range(6, -1, -1):
        day = today - datetime.timedelta(days=i)
        d_start = datetime.datetime.combine(day, datetime.time.min)
        d_end = datetime.datetime.combine(day, datetime.time.max)
        disp = (
            db.query(func.count(ScanEvent.id)).filter(
                ScanEvent.action == "Dispatch",
                ScanEvent.timestamp >= d_start,
                ScanEvent.timestamp <= d_end,
            ).scalar() or 0
        ) + (
            db.query(func.count(StockMovement.id)).filter(
                StockMovement.movement_type == "OUTWARD",
                StockMovement.timestamp >= d_start,
                StockMovement.timestamp <= d_end,
            ).scalar() or 0
        )
        recv = (
            db.query(func.count(ScanEvent.id)).filter(
                ScanEvent.action == "Receive",
                ScanEvent.timestamp >= d_start,
                ScanEvent.timestamp <= d_end,
            ).scalar() or 0
        ) + (
            db.query(func.count(StockMovement.id)).filter(
                StockMovement.movement_type.in_(["INWARD", "RETURN"]),
                StockMovement.timestamp >= d_start,
                StockMovement.timestamp <= d_end,
            ).scalar() or 0
        )
        movement_trends.append({
            "date": day.strftime("%b %d"),
            "dispatches": disp,
            "receipts": recv,
        })

    # Recent Audit Log Activity
    recent_audits = db.query(AuditLog).order_by(AuditLog.timestamp.desc()).limit(8).all()
    audit_activity = [
        {
            "id": a.id,
            "actor": user_map.get(a.actor, a.actor),
            "action": a.action,
            "entity": a.entity,
            "entity_id": a.entity_id,
            "timestamp": str(a.timestamp)[:19] if a.timestamp else ""
        }
        for a in recent_audits
    ]

    return {
        "totals": {
            "all_parts": total_parts,
            "in_stock": in_stock,
            "in_transit": in_transit,
            "received": received,
            "awaiting_inspection": awaiting_inspection,
            "inspected": inspected,
            "rejected": rejected,
            "active_shipments": active_shipments,
            "dispatched_today": dispatched_today,
            "received_today": received_today,
            "overdue_shipments": overdue_shipments,
            "critical_exceptions": critical_exceptions,
            "active_alerts_count": len(active_alerts),
            "open_inward_dcs": len(pending_inward),
            "open_outward_dcs": len(pending_outward),
            "overdue_returns": len(overdue_return_dcs),
        },
        "active_alerts": [
            {
                "id": a.id,
                "type": a.type,
                "message": a.message,
                "severity": a.severity,
                "raised_at": str(a.raised_at)[:19] if a.raised_at else "",
                "part_id": a.part_unit_id or a.part_id
            }
            for a in active_alerts
        ],
        "latest_scans": [
            {
                "id": s.id,
                "part_id": s.part_id,
                "part_name": s.part.name if s.part else "",
                "user_name": s.user.name if s.user else s.user_id,
                "action": s.action,
                "location": s.location,
                "timestamp": str(s.timestamp)[:19] if s.timestamp else "",
                "device": s.device
            }
            for s in latest_scans
        ],
        "recent_movements": recent_movements,
        "pending_activities": pending_activities,
        "location_distribution": location_distribution,
        "category_distribution": category_distribution,
        "movement_trends": movement_trends,
        "audit_activity": audit_activity
    }

@router.get("/export")
def export_report(
    report_type: str = "movement", # movement | stock | challans | rejections | daily_summary | operator_activity
    format: str = "csv", # csv | xlsx | pdf
    db: Session = Depends(get_db),
    user=Depends(require_admin_or_viewer)
):
    """Export reports to CSV, Excel or PDF"""
    if report_type == "movement":
        scans = db.query(ScanEvent).order_by(ScanEvent.timestamp.desc()).limit(2000).all()
        data = [
            {
                "Scan ID": s.id,
                "Part ID": s.part_id,
                "Part Number": s.part.part_number if s.part else "",
                "Action": s.action,
                "User": s.user.name if s.user else s.user_id,
                "Location": s.location,
                "Device": s.device,
                "Timestamp": str(s.timestamp)[:19],
                "Notes": s.notes or ""
            }
            for s in scans
        ]
    elif report_type == "stock":
        parts = db.query(Part).all()
        data = [
            {
                "Part ID": p.id,
                "Part Number": p.part_number,
                "Name": p.name,
                "Material": p.material,
                "Lot": p.lot,
                "Serial": p.serial,
                "Status": p.status,
                "Current Location": p.current_location,
                "Quality Status": p.quality_status
            }
            for p in parts
        ]
    elif report_type == "challans":
        shipments = db.query(Shipment).all()
        data = [
            {
                "Challan Number": sh.challan_number,
                "Date": sh.challan_date,
                "From": sh.from_location,
                "To": sh.to_location,
                "Vehicle": sh.vehicle_number or "",
                "Driver": sh.driver_name or "",
                "Transporter": sh.transporter or "",
                "Status": sh.status
            }
            for sh in shipments
        ]
    elif report_type == "daily_summary":
        # Group scan actions by date
        scans = db.query(
            func.date(ScanEvent.timestamp).label("scan_date"),
            ScanEvent.action,
            func.count(ScanEvent.id).label("count")
        ).group_by("scan_date", ScanEvent.action).order_by(func.date(ScanEvent.timestamp).desc()).limit(100).all()
        data = [
            {
                "Date": str(row[0]),
                "Action": row[1],
                "Total Scans Recorded": row[2]
            }
            for row in scans
        ]
    elif report_type == "operator_activity":
        # Group scan actions by user
        activity = db.query(
            ScanEvent.user_id,
            ScanEvent.action,
            func.count(ScanEvent.id).label("count")
        ).group_by(ScanEvent.user_id, ScanEvent.action).all()
        user_map = {u.id: u.name for u in db.query(User).all()}
        data = [
            {
                "Operator": user_map.get(row[0], row[0]),
                "Action Performed": row[1],
                "Total Operations": row[2]
            }
            for row in activity
        ]
    else: # rejections
        alerts = db.query(Alert).filter(Alert.type.in_(["rejected_part", "damaged_receipt"])).all()
        data = [
            {
                "Alert ID": a.id,
                "Type": a.type,
                "Part ID": a.part_id or "",
                "Message": a.message,
                "Severity": a.severity,
                "Raised At": str(a.raised_at)[:19],
                "Acknowledged": "Yes" if a.acknowledged_at else "No"
            }
            for a in alerts
        ]

    df = pd.DataFrame(data)
    
    if format == "xlsx":
        out = io.BytesIO()
        df.to_excel(out, index=False, engine="openpyxl")
        out.seek(0)
        return Response(
            content=out.getvalue(),
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f"attachment; filename=report_{report_type}.xlsx"}
        )
    elif format == "pdf":
        from reportlab.lib.pagesizes import letter, landscape, A4
        from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
        from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
        from reportlab.lib import colors

        buf = io.BytesIO()
        doc = SimpleDocTemplate(buf, pagesize=landscape(A4), leftMargin=15, rightMargin=15, topMargin=15, bottomMargin=15)
        styles = getSampleStyleSheet()
        elements = []

        title_style = ParagraphStyle("ReportTitle", parent=styles["Heading1"], fontSize=16, leading=20, textColor=colors.HexColor("#0f172a"))
        meta_style = ParagraphStyle("ReportMeta", parent=styles["Normal"], fontSize=8, leading=10, textColor=colors.HexColor("#64748b"))

        title_text = f"Precision Track - {report_type.replace('_', ' ').title()} Report"
        elements.append(Paragraph(title_text, title_style))
        elements.append(Paragraph(f"Generated on {datetime.datetime.utcnow().strftime('%Y-%m-%d %H:%M:%S UTC')} | Mechanical Parts Tracking System", meta_style))
        elements.append(Spacer(1, 12))

        if not data:
            elements.append(Paragraph("No records found for this report period.", styles["Normal"]))
        else:
            headers = list(data[0].keys())
            table_data = [headers]
            for row in data[:300]: # Up to 300 rows in PDF
                table_data.append([str(row.get(h, "")) for h in headers])

            col_width = (doc.width) / len(headers)
            t = Table(table_data, colWidths=[col_width] * len(headers), repeatRows=1)
            t.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e293b")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, 0), 8),
                ("BOTTOMPADDING", (0, 0), (-1, 0), 5),
                ("TOPPADDING", (0, 0), (-1, 0), 5),
                ("FONTNAME", (0, 1), (-1, -1), "Helvetica"),
                ("FONTSIZE", (0, 1), (-1, -1), 7),
                ("BOTTOMPADDING", (0, 1), (-1, -1), 3),
                ("TOPPADDING", (0, 1), (-1, -1), 3),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f8fafc")]),
            ]))
            elements.append(t)

        doc.build(elements)
        buf.seek(0)
        return Response(
            content=buf.getvalue(),
            media_type="application/pdf",
            headers={"Content-Disposition": f"attachment; filename=report_{report_type}.pdf"}
        )
    else:
        csv_bytes = df.to_csv(index=False).encode("utf-8")
        return Response(
            content=csv_bytes,
            media_type="text/csv",
            headers={"Content-Disposition": f"attachment; filename=report_{report_type}.csv"}
        )
