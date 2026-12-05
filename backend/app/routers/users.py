"""User management (admin only).

Privilege-escalation guards enforced here:
* only admins reach any of these endpoints (server-side dependency, not a hidden button);
* an admin cannot change their own role or deactivate their own account;
* the last active administrator cannot be deactivated or demoted;
* every password set here must satisfy the password policy and forces a change at next login.
"""
import datetime
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, or_
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.orm import Session
from typing import List, Optional

from app.audit import log_audit, log_user_activity
from app.config import settings
from app.database import get_db
from app.models import Location, PasswordReset, RolePermission, User, UserActivityLog
from app.rbac import ADMIN, get_current_user, require_admin
from app.routers.auth import MAX_ADMIN_ACCOUNTS, MAX_ADMIN_MESSAGE, acquire_admin_slot_lock, count_admin_slots
from app.schemas import UserCreate, UserOut, UserUpdate
from app.security.auth_guard import hash_reset_token, new_reset_token
from app.security.ids import escape_like
from app.security.logging import (
    EVENT_ACCOUNT_DEACTIVATED,
    EVENT_ACCOUNT_REACTIVATED,
    EVENT_ACCOUNT_SUSPENDED,
    EVENT_LOCKOUT_CLEARED,
    EVENT_PASSWORD_RESET_ISSUED,
    EVENT_ROLE_CHANGED,
    EVENT_USER_CREATED,
    log_security_event,
)
from app.security.passwords import PasswordPolicyError, hash_password, validate_password
from app.security.rate_limit import rate_limit

router = APIRouter(prefix="/users", tags=["users"])


def _get_target(db: Session, user_id: str) -> User:
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    return target


def _active_admin_count(db: Session) -> int:
    return db.query(User).filter(User.role == ADMIN, User.active == True).count()  # noqa: E712


def _policy_error(exc: PasswordPolicyError) -> HTTPException:
    return HTTPException(
        status.HTTP_422_UNPROCESSABLE_ENTITY,
        detail={"code": "PASSWORD_POLICY", "message": "Password does not meet the security policy.", "violations": exc.violations},
    )


def _validate_locations(db: Session, location_ids) -> None:
    if not location_ids:
        return
    known = {row[0] for row in db.query(Location.id).filter(Location.id.in_(location_ids)).all()}
    unknown = [loc for loc in location_ids if loc not in known]
    if unknown:
        raise HTTPException(status_code=400, detail=f"Unknown location(s): {', '.join(unknown[:5])}")


def _guard_admin_change(db: Session, admin: User, target: User, new_role=None, new_active=None) -> None:
    """Block self-demotion, self-deactivation and removal of the last active administrator."""
    if target.id == admin.id:
        if new_role is not None and new_role != target.role:
            raise HTTPException(status_code=403, detail="You cannot change your own role.")
        if new_active is False:
            raise HTTPException(status_code=403, detail="You cannot deactivate your own account.")
    if target.role == ADMIN and target.active and (new_active is False or (new_role is not None and new_role != ADMIN)):
        if _active_admin_count(db) <= 1:
            raise HTTPException(status_code=403, detail="The last active administrator cannot be deactivated or demoted.")


def _check_admin_limit(db: Session, role: Optional[str], exclude_user_id: Optional[str] = None) -> None:
    """Enforce global 3-Admin limit across both active and suspended Admin accounts."""
    if role == ADMIN:
        if count_admin_slots(db, exclude_user_id=exclude_user_id) >= MAX_ADMIN_ACCOUNTS:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=MAX_ADMIN_MESSAGE)


def _handle_user_db_error(db: Session, exc: Exception) -> None:
    db.rollback()
    msg = str(exc)
    if "MAX_ADMIN_LIMIT_REACHED" in msg:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=MAX_ADMIN_MESSAGE)
    if "employee_id" in msg.lower():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This Employee ID is already registered.")
    if "email" in msg.lower():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email address is already registered.")
    raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Username, email, or Employee ID is already registered.")


@router.get("", response_model=List[UserOut])
def list_users(
    skip: int = Query(0, ge=0, le=1000000),
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    return db.query(User).order_by(User.username).offset(skip).limit(limit).all()


@router.get("/directory")
def list_users_directory(
    search: Optional[str] = Query(None, max_length=100),
    role: Optional[str] = Query(None, max_length=20),
    account_status: Optional[str] = Query(None, alias="status", max_length=20),
    department: Optional[str] = Query(None, max_length=100),
    skip: int = Query(0, ge=0, le=1000000),
    limit: int = Query(50, ge=1, le=500),
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Paginated, filterable user directory with role/status summary metrics and Admin slot capacity."""
    query = db.query(User)
    if search:
        term = f"%{escape_like(search.strip())}%"
        query = query.filter(
            or_(
                User.name.ilike(term, escape="\\"),
                User.full_name.ilike(term, escape="\\"),
                User.username.ilike(term, escape="\\"),
                User.email.ilike(term, escape="\\"),
                User.employee_id.ilike(term, escape="\\"),
                User.company_name.ilike(term, escape="\\"),
            )
        )
    if role:
        if role == "operator":
            query = query.filter(User.role.in_(["operator", "staff"]))
        else:
            query = query.filter(User.role == role)
    if account_status:
        query = query.filter(User.account_status == account_status)
    if department:
        query = query.filter(User.department == department)

    total = query.with_entities(func.count(User.id)).scalar() or 0
    items = query.order_by(User.created_at.desc(), User.username.asc()).offset(skip).limit(limit).all()

    all_users = db.query(User).all()
    departments = sorted({u.department for u in all_users if u.department})
    stats = {
        "total_users": len(all_users),
        "admins_used": count_admin_slots(db),
        "admin_limit": MAX_ADMIN_ACCOUNTS,
        "operators": sum(1 for u in all_users if u.role in ("operator", "staff")),
        "viewers": sum(1 for u in all_users if u.role == "viewer"),
        "active": sum(1 for u in all_users if u.active and (u.account_status or "active") == "active"),
        "suspended": sum(1 for u in all_users if (not u.active) or u.account_status == "suspended"),
    }
    return {
        "total": total,
        "items": [UserOut.model_validate(u) for u in items],
        "stats": stats,
        "departments": departments,
    }


@router.get("/admin-count")
def admin_count_summary(db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    count = count_admin_slots(db)
    return {"admin_count": count, "admin_limit": MAX_ADMIN_ACCOUNTS, "available": count < MAX_ADMIN_ACCOUNTS}


@router.get("/activity-logs")
def list_user_activity_logs(
    user_id: Optional[str] = Query(None, max_length=50),
    module: Optional[str] = Query(None, max_length=80),
    action: Optional[str] = Query(None, max_length=80),
    skip: int = Query(0, ge=0, le=1000000),
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Read-only user activity audit log for administrators."""
    query = db.query(UserActivityLog)
    if user_id:
        query = query.filter(UserActivityLog.user_id == user_id)
    if module:
        query = query.filter(UserActivityLog.module == module)
    if action:
        query = query.filter(UserActivityLog.action == action)
    total = query.with_entities(func.count(UserActivityLog.id)).scalar() or 0
    rows = query.order_by(UserActivityLog.created_at.desc(), UserActivityLog.id.desc()).offset(skip).limit(limit).all()
    items = []
    for row in rows:
        items.append({
            "id": row.id,
            "user_id": row.user_id,
            "user_name": (row.user.full_name or row.user.name) if row.user else None,
            "username": row.user.username if row.user else None,
            "action": row.action,
            "module": row.module,
            "record_id": row.record_id,
            "detail": row.detail,
            "ip_address": row.ip_address,
            "created_at": row.created_at,
        })
    return {"total": total, "items": items}


@router.get("/role-permissions")
def list_role_permissions(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Return the maintainable RBAC permission definitions per role."""
    rows = db.query(RolePermission).order_by(RolePermission.role, RolePermission.permission).all()
    grouped: dict[str, list[dict]] = {}
    for row in rows:
        grouped.setdefault(row.role, []).append({"permission": row.permission, "description": row.description})
    return grouped


@router.get("/{user_id}")
def get_user_detail(user_id: str, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    target = _get_target(db, user_id)
    logs = (
        db.query(UserActivityLog)
        .filter(UserActivityLog.user_id == target.id)
        .order_by(UserActivityLog.created_at.desc(), UserActivityLog.id.desc())
        .limit(20)
        .all()
    )
    return {
        "user": UserOut.model_validate(target),
        "recent_activity": [
            {
                "id": l.id,
                "action": l.action,
                "module": l.module,
                "record_id": l.record_id,
                "detail": l.detail,
                "ip_address": l.ip_address,
                "created_at": l.created_at,
            }
            for l in logs
        ],
    }


@router.post("", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(
    user_in: UserCreate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    rate_limit("user-create", 20, 60, key="user")(request, admin)
    acquire_admin_slot_lock(db)
    existing = db.query(User).filter(User.username == user_in.username).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"Username '{user_in.username}' is already registered")
    if user_in.email and db.query(User.id).filter(func.lower(User.email) == user_in.email).first():
        raise HTTPException(status_code=409, detail="An account with this email address is already registered.")
    if user_in.employee_id and db.query(User.id).filter(func.upper(User.employee_id) == user_in.employee_id).first():
        raise HTTPException(status_code=409, detail="This Employee ID is already registered.")
    _check_admin_limit(db, user_in.role)

    try:
        validate_password(user_in.password, username=user_in.username, display_name=user_in.name)
    except PasswordPolicyError as exc:
        raise _policy_error(exc)
    _validate_locations(db, user_in.assigned_locations)

    new_user = User(
        id=f"USR-{uuid.uuid4().hex[:8].upper()}",
        name=user_in.name,
        full_name=user_in.full_name or user_in.name,
        username=user_in.username,
        email=user_in.email,
        phone=user_in.phone,
        employee_id=user_in.employee_id,
        company_name=user_in.company_name,
        department=user_in.department,
        designation=user_in.designation,
        company_responsibility=user_in.company_responsibility,
        work_location=user_in.work_location,
        password_hash=hash_password(user_in.password),
        role=user_in.role,
        account_status="active" if user_in.active else "suspended",
        assigned_locations=user_in.assigned_locations,
        active=user_in.active,
        must_change_password=True,  # the initial password is known to the administrator
    )
    db.add(new_user)
    try:
        db.commit()
    except (IntegrityError, DBAPIError) as exc:
        _handle_user_db_error(db, exc)
    db.refresh(new_user)
    log_audit(db, admin.id, "CREATE", "User", new_user.id, after={"username": new_user.username, "role": new_user.role})
    log_security_event(EVENT_USER_CREATED, "success", user=admin, request=request, resource_type="User", resource_id=new_user.id,
                        detail=f"role={new_user.role}")
    log_user_activity(admin.id, "CREATE_USER", "Users", record_id=new_user.id, detail=f"role={new_user.role}", request=request)
    return new_user


@router.put("/{user_id}", response_model=UserOut)
def update_user(
    user_id: str,
    user_update: UserUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    acquire_admin_slot_lock(db)
    target = _get_target(db, user_id)
    update_data = user_update.model_dump(exclude_unset=True)

    new_role = update_data.get("role")
    new_active = update_data.get("active")
    new_status = update_data.get("account_status")
    _guard_admin_change(db, admin, target, new_role=new_role, new_active=new_active)
    if new_status == "suspended":
        _guard_admin_change(db, admin, target, new_role=new_role, new_active=False)

    resulting_role = new_role if new_role is not None else target.role
    _check_admin_limit(db, resulting_role, exclude_user_id=target.id)

    if "assigned_locations" in update_data:
        _validate_locations(db, update_data["assigned_locations"])
    if update_data.get("email"):
        dup = db.query(User.id).filter(func.lower(User.email) == update_data["email"], User.id != target.id).first()
        if dup:
            raise HTTPException(status_code=409, detail="An account with this email address is already registered.")
    if update_data.get("employee_id"):
        dup_emp = db.query(User.id).filter(func.upper(User.employee_id) == update_data["employee_id"], User.id != target.id).first()
        if dup_emp:
            raise HTTPException(status_code=409, detail="This Employee ID is already registered.")

    before = {"role": target.role, "active": target.active, "account_status": target.account_status, "assigned_locations": list(target.assigned_locations or [])}
    password_changed = False
    if update_data.get("password"):
        try:
            validate_password(update_data["password"], username=target.username, display_name=update_data.get("full_name") or update_data.get("name") or target.name)
        except PasswordPolicyError as exc:
            raise _policy_error(exc)
        target.password_hash = hash_password(update_data.pop("password"))
        target.password_changed_at = datetime.datetime.utcnow()
        target.token_version = int(target.token_version or 0) + 1  # sign out existing sessions
        target.must_change_password = True
        password_changed = True

    for key in (
        "name", "full_name", "email", "phone", "employee_id", "company_name",
        "department", "designation", "company_responsibility", "work_location",
        "role", "account_status", "assigned_locations", "active",
    ):
        if key in update_data:
            setattr(target, key, update_data[key])
    if "full_name" in update_data and update_data["full_name"] and "name" not in update_data:
        target.name = update_data["full_name"][:100]
    elif "name" in update_data and update_data["name"] and "full_name" not in update_data:
        target.full_name = update_data["name"]

    if new_status is not None and "active" not in update_data:
        target.active = (new_status == "active")
    elif new_active is not None and "account_status" not in update_data:
        target.account_status = "active" if new_active else "suspended"
    target.updated_at = datetime.datetime.utcnow()

    # Role and status changes take effect immediately for existing sessions.
    if new_role is not None and new_role != before["role"]:
        target.token_version = int(target.token_version or 0) + 1
    if not target.active and before["active"] is not False:
        target.token_version = int(target.token_version or 0) + 1

    try:
        db.commit()
    except (IntegrityError, DBAPIError) as exc:
        _handle_user_db_error(db, exc)
    db.refresh(target)

    log_audit(db, admin.id, "UPDATE", "User", target.id, before=before,
               after={"role": target.role, "active": target.active, "account_status": target.account_status, "assigned_locations": list(target.assigned_locations or [])})
    if new_role is not None and new_role != before["role"]:
        log_security_event(EVENT_ROLE_CHANGED, "success", user=admin, request=request, resource_type="User", resource_id=target.id,
                            detail=f"{before['role']} -> {target.role}")
    if not target.active and before["active"] is not False:
        log_security_event(EVENT_ACCOUNT_DEACTIVATED, "success", user=admin, request=request, resource_type="User", resource_id=target.id)
    elif target.active and before["active"] is not True:
        log_security_event(EVENT_ACCOUNT_REACTIVATED, "success", user=admin, request=request, resource_type="User", resource_id=target.id)
    if password_changed:
        log_security_event(EVENT_PASSWORD_RESET_ISSUED, "success", user=admin, request=request, resource_type="User", resource_id=target.id,
                            detail="password set by administrator")
    log_user_activity(admin.id, "UPDATE_USER", "Users", record_id=target.id, detail=f"role={target.role} status={target.account_status}", request=request)
    return target


@router.delete("/{user_id}")
def deactivate_user(
    user_id: str,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    target = _get_target(db, user_id)
    _guard_admin_change(db, admin, target, new_active=False)
    if not target.active:
        return {"message": f"User {user_id} is already deactivated"}
    target.active = False
    target.account_status = "suspended"
    target.token_version = int(target.token_version or 0) + 1  # existing sessions stop working immediately
    db.commit()
    log_audit(db, admin.id, "DEACTIVATE", "User", target.id, before={"active": True}, after={"active": False})
    log_security_event(EVENT_ACCOUNT_DEACTIVATED, "success", user=admin, request=request, resource_type="User", resource_id=target.id)
    return {"message": f"User {user_id} deactivated"}


@router.post("/{user_id}/password-reset", status_code=status.HTTP_201_CREATED)
def issue_password_reset(
    user_id: str,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Create a single-use reset token for a user. The token is shown once and never stored in clear."""
    rate_limit("password-reset-issue", 10, 60, key="user")(request, admin)
    target = _get_target(db, user_id)
    if not target.active:
        raise HTTPException(status_code=400, detail="Cannot reset the password of a deactivated account")

    now = datetime.datetime.utcnow()
    # Any earlier unused tokens for this account stop working.
    db.query(PasswordReset).filter(PasswordReset.user_id == target.id, PasswordReset.used_at.is_(None)).update(
        {PasswordReset.used_at: now}, synchronize_session=False
    )
    token = new_reset_token()
    db.add(PasswordReset(
        id=f"PR-{uuid.uuid4().hex[:12].upper()}",
        user_id=target.id,
        token_hash=hash_reset_token(token),
        requested_by=admin.id,
        purpose="admin_reset",
        expires_at=now + datetime.timedelta(minutes=settings.PASSWORD_RESET_TOKEN_MINUTES),
    ))
    db.commit()
    log_audit(db, admin.id, "ISSUE_PASSWORD_RESET", "User", target.id, after={"expires_in_minutes": settings.PASSWORD_RESET_TOKEN_MINUTES})
    log_security_event(EVENT_PASSWORD_RESET_ISSUED, "success", user=admin, request=request, resource_type="User", resource_id=target.id)
    return {
        "reset_token": token,
        "expires_in_minutes": settings.PASSWORD_RESET_TOKEN_MINUTES,
        "message": "Share this one-time token with the user through a separate channel. It can be used once to set a new password.",
    }


@router.post("/{user_id}/unlock")
def unlock_account(
    user_id: str,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Clear the failed-sign-in lockout for an account."""
    target = _get_target(db, user_id)
    # The security log is append-only; a 'lockout_cleared' marker makes earlier failures ignored.
    log_security_event(EVENT_LOCKOUT_CLEARED, "success", user=admin, username=target.username, request=request,
                        resource_type="User", resource_id=target.id)
    return {"message": f"Sign-in lockout cleared for {target.username}"}


@router.post("/{user_id}/suspend")
def suspend_user(
    user_id: str,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Suspend a user account (sessions end immediately; suspended Admins retain their slot until demoted)."""
    target = _get_target(db, user_id)
    _guard_admin_change(db, admin, target, new_active=False)
    target.account_status = "suspended"
    target.active = False
    target.token_version = int(target.token_version or 0) + 1
    target.updated_at = datetime.datetime.utcnow()
    db.commit()
    log_audit(db, admin.id, "SUSPEND_USER", "User", target.id, after={"account_status": "suspended"})
    log_security_event(EVENT_ACCOUNT_SUSPENDED, "success", user=admin, request=request, resource_type="User", resource_id=target.id)
    log_user_activity(admin.id, "SUSPEND_USER", "Users", record_id=target.id, request=request)
    return {"message": f"User {target.username} suspended.", "user": UserOut.model_validate(target)}


@router.post("/{user_id}/activate")
def activate_user(
    user_id: str,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Restore a suspended user account to active status."""
    acquire_admin_slot_lock(db)
    target = _get_target(db, user_id)
    _check_admin_limit(db, target.role, exclude_user_id=target.id)
    target.account_status = "active"
    target.active = True
    target.updated_at = datetime.datetime.utcnow()
    try:
        db.commit()
    except (IntegrityError, DBAPIError) as exc:
        _handle_user_db_error(db, exc)
    log_audit(db, admin.id, "ACTIVATE_USER", "User", target.id, after={"account_status": "active"})
    log_security_event(EVENT_ACCOUNT_REACTIVATED, "success", user=admin, request=request, resource_type="User", resource_id=target.id)
    log_user_activity(admin.id, "ACTIVATE_USER", "Users", record_id=target.id, request=request)
    return {"message": f"User {target.username} activated.", "user": UserOut.model_validate(target)}
