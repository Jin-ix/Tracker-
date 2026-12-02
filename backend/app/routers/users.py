import uuid
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List
from app.database import get_db
from app.models import User
from app.schemas import UserCreate, UserUpdate, UserOut
from app.auth import hash_password
from app.rbac import require_admin, require_admin_or_viewer

router = APIRouter(prefix="/users", tags=["users"])

@router.get("", response_model=List[UserOut])
def list_users(db: Session = Depends(get_db), viewer_or_admin=Depends(require_admin_or_viewer)):
    return db.query(User).all()

@router.post("", response_model=UserOut)
def create_user(user_in: UserCreate, db: Session = Depends(get_db), admin=Depends(require_admin)):
    existing = db.query(User).filter(User.username == user_in.username).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"Username '{user_in.username}' already registered")
    
    new_user = User(
        id=f"USR-{uuid.uuid4().hex[:8].upper()}",
        name=user_in.name,
        username=user_in.username,
        password_hash=hash_password(user_in.password),
        role=user_in.role,
        assigned_locations=user_in.assigned_locations,
        active=user_in.active
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    return new_user

@router.put("/{user_id}", response_model=UserOut)
def update_user(user_id: str, user_update: UserUpdate, db: Session = Depends(get_db), admin=Depends(require_admin)):
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    
    update_data = user_update.model_dump(exclude_unset=True)
    if "password" in update_data and update_data["password"]:
        target.password_hash = hash_password(update_data.pop("password"))
    for k, v in update_data.items():
        setattr(target, k, v)
        
    db.commit()
    db.refresh(target)
    return target

@router.delete("/{user_id}")
def deactivate_user(user_id: str, db: Session = Depends(get_db), admin=Depends(require_admin)):
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    target.active = False
    db.commit()
    return {"message": f"User {user_id} deactivated"}
