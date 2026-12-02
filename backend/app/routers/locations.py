from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List
from app.database import get_db
from app.models import Location
from app.schemas import LocationCreate, LocationOut
from app.rbac import get_current_user, require_admin

router = APIRouter(prefix="/locations", tags=["locations"])

@router.get("", response_model=List[LocationOut])
def get_locations(db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    return db.query(Location).filter(Location.active == True).all()

@router.post("", response_model=LocationOut)
def create_location(loc: LocationCreate, db: Session = Depends(get_db), admin=Depends(require_admin)):
    existing = db.query(Location).filter(Location.id == loc.id).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"Location ID '{loc.id}' already exists")
    new_loc = Location(**loc.model_dump())
    db.add(new_loc)
    db.commit()
    db.refresh(new_loc)
    return new_loc

@router.put("/{loc_id}", response_model=LocationOut)
def update_location(loc_id: str, loc: LocationCreate, db: Session = Depends(get_db), admin=Depends(require_admin)):
    target = db.query(Location).filter(Location.id == loc_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Location not found")
    for k, v in loc.model_dump(exclude={"id"}).items():
        setattr(target, k, v)
    db.commit()
    db.refresh(target)
    return target

@router.delete("/{loc_id}")
def deactivate_location(loc_id: str, db: Session = Depends(get_db), admin=Depends(require_admin)):
    target = db.query(Location).filter(Location.id == loc_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Location not found")
    target.active = False
    db.commit()
    return {"message": f"Location {loc_id} deactivated"}
