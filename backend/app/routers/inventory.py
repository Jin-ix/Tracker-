from collections import defaultdict
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import (
    InwardDC,
    InwardDCItem,
    InwardUnitReceipt,
    OutwardDC,
    OutwardDCItem,
    OutwardUnitAllocation,
    Part,
    PartCatalog,
    PartUnit,
    StockMovement,
    User,
)
from app.rbac import require_admin_or_viewer

router = APIRouter(prefix="/inventory", tags=["inventory"])

AVAILABLE_STATUSES = {"Available", "In Stock", "Inspected", "Received", "Returned", "Registered"}
ALLOCATED_STATUSES = {"Allocated", "Dispatched", "In Transit"}
INSPECTION_STATUSES = {"Under Inspection", "Under Repair", "Pending", "Rework"}
REJECTED_STATUSES = {"Rejected", "Quarantined", "Damaged", "Lost", "Retired"}


def _iso_or_none(dt: Any) -> Optional[str]:
    if dt is None:
        return None
    if hasattr(dt, "isoformat"):
        return dt.isoformat()
    return str(dt)


def _join_parties(vendor_name: Optional[str], client_name: Optional[str]) -> str:
    parts: List[str] = []
    if vendor_name:
        parts.append(vendor_name)
    if client_name and client_name != vendor_name:
        parts.append(client_name)
    return " / ".join(parts)


@router.get("/summary")
def get_inventory_summary(
    search: Optional[str] = Query(default=None, max_length=120),
    status: Optional[str] = Query(default=None, max_length=40),
    db: Session = Depends(get_db),
    user: User = Depends(require_admin_or_viewer),
) -> Dict[str, Any]:
    """Unified DB-backed Inventory Matrix across parts, UID units, inward receipts, and outward allocations."""
    total_catalog_parts = db.query(func.count(PartCatalog.id)).scalar() or 0

    units = (
        db.query(PartUnit)
        .options(
            joinedload(PartUnit.catalog),
            joinedload(PartUnit.client),
            joinedload(PartUnit.supplier),
        )
        .order_by(PartUnit.created_at.desc())
        .all()
    )
    unit_ids = {u.id for u in units}

    # Aggregate inward receipts per unit (plus latest supplying vendor/client)
    receipts = (
        db.query(InwardUnitReceipt)
        .options(
            joinedload(InwardUnitReceipt.dc_item)
            .joinedload(InwardDCItem.inward_dc)
            .joinedload(InwardDC.vendor),
            joinedload(InwardUnitReceipt.dc_item)
            .joinedload(InwardDCItem.inward_dc)
            .joinedload(InwardDC.client),
        )
        .order_by(InwardUnitReceipt.received_date.desc(), InwardUnitReceipt.created_at.desc())
        .all()
    )
    inward_qty_by_unit: Dict[str, int] = defaultdict(int)
    inward_vendor_by_unit: Dict[str, str] = {}
    inward_client_by_unit: Dict[str, str] = {}
    inward_dc_by_unit: Dict[str, str] = {}
    for rec in receipts:
        inward_qty_by_unit[rec.part_unit_id] += int(rec.quantity_received or 0)
        inward_dc = rec.dc_item.inward_dc if rec.dc_item else None
        if inward_dc:
            if rec.part_unit_id not in inward_dc_by_unit and inward_dc.dc_number:
                inward_dc_by_unit[rec.part_unit_id] = inward_dc.dc_number
            if rec.part_unit_id not in inward_vendor_by_unit and inward_dc.vendor:
                inward_vendor_by_unit[rec.part_unit_id] = inward_dc.vendor.name
            if rec.part_unit_id not in inward_client_by_unit and inward_dc.client:
                inward_client_by_unit[rec.part_unit_id] = inward_dc.client.name

    # Aggregate outward allocations per unit (plus latest destination client/vendor)
    allocations = (
        db.query(OutwardUnitAllocation)
        .options(
            joinedload(OutwardUnitAllocation.destination_party),
            joinedload(OutwardUnitAllocation.dc_item)
            .joinedload(OutwardDCItem.outward_dc)
            .joinedload(OutwardDC.vendor),
            joinedload(OutwardUnitAllocation.dc_item)
            .joinedload(OutwardDCItem.outward_dc)
            .joinedload(OutwardDC.client),
        )
        .order_by(OutwardUnitAllocation.allocated_date.desc(), OutwardUnitAllocation.created_at.desc())
        .all()
    )
    outward_qty_by_unit: Dict[str, int] = defaultdict(int)
    open_alloc_by_unit: Dict[str, int] = defaultdict(int)
    outward_party_by_unit: Dict[str, str] = {}
    outward_dc_by_unit: Dict[str, str] = {}
    for alc in allocations:
        if alc.status == "Cancelled":
            continue
        dispatched = int(alc.quantity_dispatched or 0)
        returned = int(alc.quantity_returned or 0)
        outward_qty_by_unit[alc.part_unit_id] += dispatched
        open_alloc_by_unit[alc.part_unit_id] += max(0, dispatched - returned)
        outward_dc = alc.dc_item.outward_dc if alc.dc_item else None
        if alc.part_unit_id not in outward_dc_by_unit and outward_dc and outward_dc.dc_number:
            outward_dc_by_unit[alc.part_unit_id] = outward_dc.dc_number
        if alc.part_unit_id not in outward_party_by_unit:
            if alc.destination_party:
                outward_party_by_unit[alc.part_unit_id] = alc.destination_party.name
            elif outward_dc and outward_dc.vendor:
                outward_party_by_unit[alc.part_unit_id] = outward_dc.vendor.name
            elif outward_dc and outward_dc.client:
                outward_party_by_unit[alc.part_unit_id] = outward_dc.client.name

    # Latest StockMovement & fallback INWARD/OUTWARD sums from ledger
    movements = (
        db.query(StockMovement)
        .order_by(StockMovement.timestamp.desc(), StockMovement.id.desc())
        .all()
    )
    latest_movement_by_unit: Dict[str, StockMovement] = {}
    ledger_inward_by_unit: Dict[str, int] = defaultdict(int)
    for mv in movements:
        if mv.part_unit_id not in latest_movement_by_unit:
            latest_movement_by_unit[mv.part_unit_id] = mv
        if mv.movement_type == "INWARD":
            ledger_inward_by_unit[mv.part_unit_id] += int(mv.quantity or 0)

    items: List[Dict[str, Any]] = []
    available_stock_total = 0
    allocated_stock_total = 0
    inward_quantity_total = 0
    outward_quantity_total = 0
    in_stock_count = 0
    in_transit_count = 0
    received_count = 0
    inspected_count = 0
    rejected_count = 0
    awaiting_inspection_count = 0

    for u in units:
        total_qty = int(u.quantity or 1)
        open_alloc = open_alloc_by_unit.get(u.id, 0)
        allocated_qty = open_alloc if open_alloc > 0 else (total_qty if u.current_status in ALLOCATED_STATUSES else 0)
        available_qty = max(0, total_qty - allocated_qty) if u.current_status in AVAILABLE_STATUSES else 0

        inward_qty = inward_qty_by_unit.get(u.id) or ledger_inward_by_unit.get(u.id, 0)
        outward_qty = outward_qty_by_unit.get(u.id, 0)

        vendor_name = (u.supplier.name if u.supplier else None) or inward_vendor_by_unit.get(u.id)
        client_name = (u.client.name if u.client else None) or outward_party_by_unit.get(u.id) or inward_client_by_unit.get(u.id)
        last_mv = latest_movement_by_unit.get(u.id)
        last_tx_dt = (last_mv.timestamp if last_mv else None) or u.received_date or u.created_at

        available_stock_total += available_qty
        allocated_stock_total += allocated_qty
        inward_quantity_total += inward_qty
        outward_quantity_total += outward_qty

        if u.current_status in ("In Stock", "Available"):
            in_stock_count += 1
        if u.current_status in ALLOCATED_STATUSES:
            in_transit_count += 1
        if u.current_status == "Received":
            received_count += 1
        if u.current_status == "Inspected":
            inspected_count += 1
        if u.current_status in REJECTED_STATUSES:
            rejected_count += 1
        if u.current_status in ("Under Inspection", "Under Repair"):
            awaiting_inspection_count += 1

        items.append({
            "id": u.id,
            "uid": u.uid,
            "catalog_id": u.catalog_id,
            "part_number": u.catalog.part_number if u.catalog else u.catalog_id,
            "part_name": u.catalog.name if u.catalog else u.id,
            "material": u.catalog.material if u.catalog else None,
            "uom": u.catalog.uom if u.catalog else "Unit",
            "serial_number": u.serial_number,
            "lot_number": u.lot_number,
            "quantity": total_qty,
            "available_quantity": available_qty,
            "allocated_quantity": allocated_qty,
            "inward_quantity": inward_qty,
            "outward_quantity": outward_qty,
            "vendor_name": vendor_name,
            "client_name": client_name,
            "party_name": _join_parties(vendor_name, client_name) or None,
            "inward_dc_number": inward_dc_by_unit.get(u.id),
            "outward_dc_number": outward_dc_by_unit.get(u.id),
            "status": u.current_status,
            "last_movement_type": last_mv.movement_type if last_mv else None,
            "last_transaction_date": _iso_or_none(last_tx_dt),
            "detail_path": f"/parts/{u.uid}",
            "record_source": "part_unit",
        })

    # Include any standalone legacy Part records not mirrored in part_units
    legacy_parts = db.query(Part).order_by(Part.created_at.desc()).all()
    extra_legacy_count = 0
    for p in legacy_parts:
        if p.id in unit_ids:
            continue
        extra_legacy_count += 1
        total_qty = int(p.quantity or 1)
        is_alloc = p.status in ALLOCATED_STATUSES
        is_rejected = p.status == "Rejected" or p.quality_status == "Rejected"
        allocated_qty = total_qty if is_alloc else 0
        available_qty = total_qty if (not is_alloc and not is_rejected and p.status in AVAILABLE_STATUSES) else 0

        available_stock_total += available_qty
        allocated_stock_total += allocated_qty
        if p.status in ("In Stock", "Available"):
            in_stock_count += 1
        if is_alloc:
            in_transit_count += 1
        if p.status == "Received":
            received_count += 1
        if p.status == "Inspected":
            inspected_count += 1
        if is_rejected:
            rejected_count += 1
        if p.quality_status == "Pending" and not is_alloc:
            awaiting_inspection_count += 1

        items.append({
            "id": p.id,
            "uid": p.id,
            "catalog_id": None,
            "part_number": p.part_number,
            "part_name": p.name,
            "material": p.material,
            "uom": "Unit",
            "serial_number": p.serial,
            "lot_number": p.lot,
            "quantity": total_qty,
            "available_quantity": available_qty,
            "allocated_quantity": allocated_qty,
            "inward_quantity": 0,
            "outward_quantity": 0,
            "vendor_name": None,
            "client_name": None,
            "party_name": None,
            "inward_dc_number": None,
            "outward_dc_number": None,
            "status": p.status,
            "last_movement_type": None,
            "last_transaction_date": _iso_or_none(getattr(p, "updated_at", None) or getattr(p, "created_at", None)),
            "detail_path": f"/admin/parts/{p.id}",
            "record_source": "legacy_part",
        })

    # Order most recent transactions first
    items.sort(key=lambda row: row["last_transaction_date"] or "", reverse=True)

    # Apply optional server-side search / status filters if supplied
    filtered_items = items
    if status and status.lower() != "all":
        normalized_status = status.strip().lower()
        filtered_items = [
            row for row in filtered_items
            if (row["status"] or "").lower() == normalized_status
        ]
    if search and search.strip():
        q = search.strip().lower()
        filtered_items = [
            row for row in filtered_items
            if any(
                q in str(val).lower()
                for val in (
                    row["uid"],
                    row["part_number"],
                    row["part_name"],
                    row["serial_number"],
                    row["lot_number"],
                    row["vendor_name"] or "",
                    row["client_name"] or "",
                    row["inward_dc_number"] or "",
                    row["outward_dc_number"] or "",
                    row["status"],
                )
            )
        ]

    return {
        "overall": {
            "total_parts": len(items),
            "total_catalog_parts": total_catalog_parts + extra_legacy_count,
            "total_units": len(items),
            "available_stock": available_stock_total,
            "allocated_stock": allocated_stock_total,
            "inward_quantity": inward_quantity_total,
            "outward_quantity": outward_quantity_total,
            "in_stock": in_stock_count,
            "in_transit": in_transit_count,
            "received": received_count,
            "inspected": inspected_count,
            "rejected": rejected_count,
            "awaiting_inspection": awaiting_inspection_count,
        },
        "items": filtered_items,
        "total_items": len(filtered_items),
    }
