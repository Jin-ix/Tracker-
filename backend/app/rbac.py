from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session
from typing import List, Optional
from app.database import get_db
from app.models import User, UserRole
from app.auth import decode_access_token

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")

def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db)
) -> User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    payload = decode_access_token(token)
    if payload is None:
        raise credentials_exception
    username: str = payload.get("sub")
    if username is None:
        raise credentials_exception
    user = db.query(User).filter(User.username == username, User.active == True).first()
    if user is None:
        raise credentials_exception
    return user

def require_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != UserRole.ADMIN.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin privileges required"
        )
    return current_user

def require_admin_or_viewer(current_user: User = Depends(get_current_user)) -> User:
    """Access to Admin Portal modules (Admin has full access, Viewer has read-only access). Operators blocked!"""
    if current_user.role not in [UserRole.ADMIN.value, UserRole.VIEWER.value]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access forbidden: Operator cannot access Admin Portal endpoints"
        )
    return current_user

def require_operator_or_admin(current_user: User = Depends(get_current_user)) -> User:
    """Allowed for Scanner & Operational actions: Staff, Operator, or Admin."""
    if current_user.role not in [UserRole.OPERATOR.value, UserRole.STAFF.value, UserRole.ADMIN.value]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Operational actions restricted to Staff, Operator or Admin"
        )
    return current_user

def require_staff_or_admin(current_user: User = Depends(get_current_user)) -> User:
    """Allowed for Inward and Outward operations: Staff, Operator, or Admin."""
    if current_user.role not in [UserRole.STAFF.value, UserRole.OPERATOR.value, UserRole.ADMIN.value]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Inward and Outward operations restricted to Staff or Admin"
        )
    return current_user

def check_location_permission(user: User, location_id: str) -> bool:
    """Admin can operate at all locations. Operator is restricted to their assigned locations."""
    if user.role == UserRole.ADMIN.value:
        return True
    if not user.assigned_locations:
        return False
    return location_id in user.assigned_locations
