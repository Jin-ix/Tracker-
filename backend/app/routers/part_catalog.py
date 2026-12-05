import datetime
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from typing import List, Optional
from app.database import get_db
from app.models import PartCatalog, PartUnit, User
from app.schemas import PartCatalogCreate, PartCatalogUpdate, PartCatalogOut
from app.rbac import get_current_user, require_admin, require_staff_or_admin
from app.audit import log_audit
from app.security.ids import clean_search

router = APIRouter(prefix="/part-catalog", tags=["part-catalog"])

@router.get("", response_model=List[PartCatalogOut])
def list_part_catalog(
    search: Optional[str] = Query(None, max_length=100, description="Search part number or name"),
    material: Optional[str] = Query(None, max_length=100),
    skip: int = Query(0, ge=0, le=1000000),
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    query = db.query(PartCatalog)
    if search:
        s = f"%{clean_search(search)}%"
        query = query.filter((PartCatalog.part_number.ilike(s, escape="\\")) | (PartCatalog.name.ilike(s, escape="\\")))
    if material:
        query = query.filter(PartCatalog.material.ilike(f"%{clean_search(material)}%", escape="\\"))
    
    items = query.order_by(PartCatalog.part_number).offset(skip).limit(limit).all()
    if not items:
        return []

    from sqlalchemy import func, case
    cat_ids = [i.id for i in items]
    counts_rows = (
        db.query(
            PartUnit.catalog_id,
            func.count(PartUnit.id).label("total_units"),
            func.sum(
                case(
                    (PartUnit.current_status.in_(["In Stock", "Available", "Received"]), 1),
                    else_=0,
                )
            ).label("in_stock_units"),
        )
        .filter(PartUnit.catalog_id.in_(cat_ids))
        .group_by(PartUnit.catalog_id)
        .all()
    )
    counts_map = {r.catalog_id: (int(r.total_units or 0), int(r.in_stock_units or 0)) for r in counts_rows}

    out = []
    for item in items:
        total, in_stock = counts_map.get(item.id, (0, 0))
        d = {
            "id": item.id,
            "part_number": item.part_number,
            "name": item.name,
            "revision": item.revision,
            "material": item.material,
            "description": item.description,
            "uom": item.uom,
            "drawing_url": item.drawing_url,
            "min_stock_level": item.min_stock_level,
            "created_at": item.created_at,
            "total_units": total,
            "in_stock_units": in_stock
        }
        out.append(d)
    return out

@router.post("", response_model=PartCatalogOut, status_code=status.HTTP_201_CREATED)
def create_part_catalog(
    cat_in: PartCatalogCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin)
):
    existing = db.query(PartCatalog).filter(PartCatalog.part_number == cat_in.part_number.strip()).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"Part number '{cat_in.part_number}' already exists in catalogue")
    
    cat_id = f"CAT-{cat_in.part_number.strip().upper()}"
    cat = PartCatalog(
        id=cat_id,
        part_number=cat_in.part_number.strip(),
        name=cat_in.name.strip(),
        revision=cat_in.revision.strip(),
        material=cat_in.material.strip(),
        description=cat_in.description,
        uom=cat_in.uom,
        drawing_url=cat_in.drawing_url,
        min_stock_level=cat_in.min_stock_level,
        created_at=datetime.datetime.utcnow()
    )
    db.add(cat)
    db.commit()
    db.refresh(cat)

    log_audit(db, admin.id, "CREATE", "PartCatalog", cat.id, after=cat_in.model_dump())
    return {
        "id": cat.id,
        "part_number": cat.part_number,
        "name": cat.name,
        "revision": cat.revision,
        "material": cat.material,
        "description": cat.description,
        "uom": cat.uom,
        "drawing_url": cat.drawing_url,
        "min_stock_level": cat.min_stock_level,
        "created_at": cat.created_at,
        "total_units": 0,
        "in_stock_units": 0
    }

@router.get("/{cat_id}", response_model=PartCatalogOut)
def get_part_catalog(
    cat_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    cat = db.query(PartCatalog).filter(PartCatalog.id == cat_id).first()
    if not cat:
        raise HTTPException(status_code=404, detail="Part catalogue item not found")
    
    total = db.query(PartUnit).filter(PartUnit.catalog_id == cat.id).count()
    in_stock = db.query(PartUnit).filter(
        PartUnit.catalog_id == cat.id,
        PartUnit.current_status.in_(["In Stock", "Available", "Received"])
    ).count()
    return {
        "id": cat.id,
        "part_number": cat.part_number,
        "name": cat.name,
        "revision": cat.revision,
        "material": cat.material,
        "description": cat.description,
        "uom": cat.uom,
        "drawing_url": cat.drawing_url,
        "min_stock_level": cat.min_stock_level,
        "created_at": cat.created_at,
        "total_units": total,
        "in_stock_units": in_stock
    }

@router.put("/{cat_id}", response_model=PartCatalogOut)
def update_part_catalog(
    cat_id: str,
    cat_update: PartCatalogUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin)
):
    cat = db.query(PartCatalog).filter(PartCatalog.id == cat_id).first()
    if not cat:
        raise HTTPException(status_code=404, detail="Part catalogue item not found")
    
    before = {c.name: getattr(cat, c.name) for c in cat.__table__.columns}
    for k, v in cat_update.model_dump(exclude_unset=True).items():
        setattr(cat, k, v)
    
    db.commit()
    db.refresh(cat)
    log_audit(db, admin.id, "UPDATE", "PartCatalog", cat.id, before=before, after=cat_update.model_dump(exclude_unset=True))
    
    total = db.query(PartUnit).filter(PartUnit.catalog_id == cat.id).count()
    in_stock = db.query(PartUnit).filter(
        PartUnit.catalog_id == cat.id,
        PartUnit.current_status.in_(["In Stock", "Available", "Received"])
    ).count()
    return {
        "id": cat.id,
        "part_number": cat.part_number,
        "name": cat.name,
        "revision": cat.revision,
        "material": cat.material,
        "description": cat.description,
        "uom": cat.uom,
        "drawing_url": cat.drawing_url,
        "min_stock_level": cat.min_stock_level,
        "created_at": cat.created_at,
        "total_units": total,
        "in_stock_units": in_stock
    }
