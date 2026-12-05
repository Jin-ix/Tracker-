import datetime
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from typing import List, Optional
from app.database import get_db
from app.models import BusinessParty, BusinessPartyType, User
from app.schemas import BusinessPartyCreate, BusinessPartyUpdate, BusinessPartyOut
from app.rbac import get_current_user, require_admin, require_staff_or_admin
from app.audit import log_audit
from app.security.ids import clean_search

router = APIRouter(prefix="/business-parties", tags=["business-parties"])

@router.get("", response_model=List[BusinessPartyOut])
def list_business_parties(
    type: Optional[str] = Query(None, max_length=10, description="client | vendor | both"),
    search: Optional[str] = Query(None, max_length=100, description="Search name or code"),
    active: Optional[bool] = Query(True),
    skip: int = Query(0, ge=0, le=1000000),
    limit: int = Query(500, ge=1, le=1000),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    query = db.query(BusinessParty)
    if active is not None:
        query = query.filter(BusinessParty.active == active)
    if type:
        if type == "client":
            query = query.filter(BusinessParty.type.in_([BusinessPartyType.CLIENT.value, BusinessPartyType.BOTH.value]))
        elif type == "vendor":
            query = query.filter(BusinessParty.type.in_([BusinessPartyType.VENDOR.value, BusinessPartyType.BOTH.value]))
        else:
            query = query.filter(BusinessParty.type == type)
    if search:
        s = f"%{clean_search(search)}%"
        query = query.filter((BusinessParty.name.ilike(s, escape="\\")) | (BusinessParty.code.ilike(s, escape="\\")))
    return query.order_by(BusinessParty.name).offset(skip).limit(limit).all()

@router.post("", response_model=BusinessPartyOut, status_code=status.HTTP_201_CREATED)
def create_business_party(
    party_in: BusinessPartyCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin)
):
    existing = db.query(BusinessParty).filter(BusinessParty.code == party_in.code.strip().upper()).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"Business party code '{party_in.code}' already exists")
    
    party_id = f"BP-{datetime.datetime.utcnow().strftime('%Y%m%d%H%M%S')}-{party_in.code.strip().upper()[:6]}"
    party = BusinessParty(
        id=party_id,
        code=party_in.code.strip().upper(),
        name=party_in.name.strip(),
        type=party_in.type,
        contact_person=party_in.contact_person,
        email=party_in.email,
        phone=party_in.phone,
        address=party_in.address,
        gst_number=party_in.gst_number,
        active=party_in.active,
        created_at=datetime.datetime.utcnow()
    )
    db.add(party)
    db.commit()
    db.refresh(party)

    log_audit(db, admin.id, "CREATE", "BusinessParty", party.id, after=party_in.model_dump())
    return party

@router.get("/{party_id}", response_model=BusinessPartyOut)
def get_business_party(
    party_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    party = db.query(BusinessParty).filter(BusinessParty.id == party_id).first()
    if not party:
        raise HTTPException(status_code=404, detail="Business party not found")
    return party

@router.put("/{party_id}", response_model=BusinessPartyOut)
def update_business_party(
    party_id: str,
    party_update: BusinessPartyUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin)
):
    party = db.query(BusinessParty).filter(BusinessParty.id == party_id).first()
    if not party:
        raise HTTPException(status_code=404, detail="Business party not found")
    
    before = {c.name: getattr(party, c.name) for c in party.__table__.columns}
    for k, v in party_update.model_dump(exclude_unset=True).items():
        setattr(party, k, v)
    
    db.commit()
    db.refresh(party)
    log_audit(db, admin.id, "UPDATE", "BusinessParty", party.id, before=before, after=party_update.model_dump(exclude_unset=True))
    return party
