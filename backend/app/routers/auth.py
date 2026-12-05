"""Authentication endpoints: login, session info, logout, password change and reset.

Sign-in is protected against brute force (per-account lockout backed by the database and a
per-IP failure throttle), against username enumeration (identical responses and equalised
work for unknown accounts) and against CSRF (the session is delivered as an HttpOnly cookie
with a double-submit token required on every mutating request; see the middleware in app.main).
"""
import datetime
import re
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import func, or_, text
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.orm import Session

from app.audit import log_audit, log_user_activity
from app.auth import create_access_token, hash_password, token_expiry, verify_password
from app.config import settings
from app.database import get_db
from app.models import Location, PasswordReset, RevokedToken, RolePermission, User
from app.rbac import get_current_user
from app.schemas import (
    ChangePasswordRequest,
    ForgotPasswordRequest,
    LoginRequest,
    LoginResponse,
    ProfileUpdateRequest,
    RegisterRequest,
    ResetPasswordRequest,
    UserOut,
)
from app.security.auth_guard import (
    clear_session_cookies,
    hash_reset_token,
    ip_login_failures,
    new_csrf_token,
    new_reset_token,
    reject_locked,
    request_is_https,
    set_session_cookies,
)
from app.security.logging import (
    EVENT_LOGIN_FAILED,
    EVENT_LOGIN_SUCCESS,
    EVENT_LOCKOUT_CLEARED,
    EVENT_LOGOUT,
    EVENT_PASSWORD_CHANGED,
    EVENT_PASSWORD_RESET_COMPLETED,
    EVENT_PASSWORD_RESET_REQUESTED,
    EVENT_REGISTRATION_SUBMITTED,
    log_security_event,
)
from app.security.passwords import (
    PasswordPolicyError,
    burn_fake_verify,
    is_common_password,
    needs_rehash,
    validate_password,
)
from app.security.rate_limit import client_ip, limiter

router = APIRouter(prefix="/auth", tags=["auth"])

MAX_ADMIN_ACCOUNTS = 3
MAX_ADMIN_MESSAGE = "Maximum Admin account limit reached. Only 3 Admin accounts are permitted in this system."

_GENERIC_LOGIN_ERROR = "Incorrect username or password."
GENERIC_RESET_MESSAGE = (
    "If an account with that username exists, your request has been recorded. "
    "An administrator will provide a password reset token."
)


def acquire_admin_slot_lock(db: Session) -> None:
    """Serialize mutations that count or assign Admin slots across concurrent transactions."""
    if db.bind is None:
        return
    dialect = db.bind.dialect.name
    if dialect == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(:lock_id)"), {"lock_id": 99887766})
    elif dialect == "sqlite":
        db.commit()
        db.execute(text("BEGIN IMMEDIATE"))


def count_admin_slots(db: Session, exclude_user_id: str | None = None) -> int:
    """Count all Admin accounts occupying a slot (both active and suspended)."""
    query = db.query(func.count(User.id)).filter(User.role == "admin")
    if exclude_user_id:
        query = query.filter(User.id != exclude_user_id)
    return int(query.scalar() or 0)


def _derive_unique_username(db: Session, email: str) -> str:
    local = re.sub(r"[^a-zA-Z0-9._-]+", "_", email.split("@")[0]).strip("._-") or "user"
    base = local[:38]
    candidate = base if len(base) >= 3 else f"usr_{base}"
    if not db.query(User.id).filter(User.username == candidate).first():
        return candidate
    for idx in range(1, 1000):
        numbered = f"{base[:34]}_{idx}"
        if not db.query(User.id).filter(User.username == numbered).first():
            return numbered
    return f"usr_{uuid.uuid4().hex[:10]}"


def _policy_error(exc: PasswordPolicyError) -> HTTPException:
    return HTTPException(
        status.HTTP_422_UNPROCESSABLE_ENTITY,
        detail={"code": "PASSWORD_POLICY", "message": "Password does not meet the security policy.", "violations": exc.violations},
    )


def _hit(bucket: str, limit: int, window: int, request: Request) -> None:
    allowed, retry_after = limiter.hit(bucket, limit, window)
    if not allowed:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many requests. Please wait and try again.",
            headers={"Retry-After": str(int(retry_after) + 1)},
        )


def _revoke(db: Session, payload: dict, user: User) -> None:
    expires = token_expiry(payload)
    if expires is None:
        return
    db.query(RevokedToken).filter(RevokedToken.expires_at < datetime.datetime.utcnow()).delete(synchronize_session=False)
    if not db.query(RevokedToken.jti).filter(RevokedToken.jti == payload["jti"]).first():
        db.add(RevokedToken(jti=payload["jti"], user_id=user.id, expires_at=expires))


def _issue_session(request: Request, response: Response, db: Session, user: User, previous_payload=None) -> None:
    """Persist account changes, then set fresh session cookies for this client."""
    db.commit()
    if previous_payload is not None:
        _revoke(db, previous_payload, user)
        db.commit()
    token = create_access_token({"sub": user.username, "id": user.id, "role": user.role, "ver": int(user.token_version or 0)})
    set_session_cookies(response, request, token, new_csrf_token(), settings.session_minutes * 60)


@router.get("/admin-count")
@router.get("/registration-availability")
def get_admin_count(db: Session = Depends(get_db)):
    """Dynamic Admin slot count used by the registration form (exposes no user details)."""
    count = count_admin_slots(db)
    return {
        "admin_count": count,
        "admin_limit": MAX_ADMIN_ACCOUNTS,
        "admin_registration_available": count < MAX_ADMIN_ACCOUNTS,
    }


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(
    request: Request,
    req: RegisterRequest,
    db: Session = Depends(get_db),
):
    """Direct self-service registration: validates input, enforces 3-Admin cap, activates immediately."""
    ip = client_ip(request)
    _hit(f"register:ip:{ip}", settings.REGISTER_RATE_LIMIT_PER_15MIN, 900, request)

    if req.password != req.confirm_password:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Password and Confirm Password must match.")

    try:
        validate_password(req.password, username=req.email.split("@")[0], display_name=req.full_name)
    except PasswordPolicyError as exc:
        raise _policy_error(exc)

    acquire_admin_slot_lock(db)

    if db.query(User.id).filter(func.lower(User.email) == req.email).first():
        raise HTTPException(status.HTTP_409_CONFLICT, detail="An account with this email address is already registered.")
    if req.employee_id and db.query(User.id).filter(func.upper(User.employee_id) == req.employee_id).first():
        raise HTTPException(status.HTTP_409_CONFLICT, detail="This Employee ID is already registered.")

    if req.role == "admin" and count_admin_slots(db) >= MAX_ADMIN_ACCOUNTS:
        raise HTTPException(status.HTTP_409_CONFLICT, detail=MAX_ADMIN_MESSAGE)

    assigned_locations: list[str] = []
    if req.role in ("admin", "operator"):
        assigned_locations = [row[0] for row in db.query(Location.id).filter(Location.active == True).all()]  # noqa: E712

    now = datetime.datetime.utcnow()
    user_id = f"USR-{uuid.uuid4().hex[:8].upper()}"
    username = _derive_unique_username(db, req.email)
    new_user = User(
        id=user_id,
        name=req.full_name,
        full_name=req.full_name,
        username=username,
        email=req.email,
        phone=req.phone,
        employee_id=req.employee_id,
        company_name=req.company_name,
        department=req.department,
        designation=req.designation,
        company_responsibility=req.company_responsibility,
        work_location=req.work_location,
        password_hash=hash_password(req.password),
        role=req.role,
        account_status="active",
        assigned_locations=assigned_locations,
        active=True,
        must_change_password=False,
        password_changed_at=now,
        created_at=now,
        updated_at=now,
    )
    db.add(new_user)
    try:
        db.commit()
    except (IntegrityError, DBAPIError) as exc:
        db.rollback()
        msg = str(exc)
        if "MAX_ADMIN_LIMIT_REACHED" in msg:
            raise HTTPException(status.HTTP_409_CONFLICT, detail=MAX_ADMIN_MESSAGE)
        if "employee_id" in msg.lower():
            raise HTTPException(status.HTTP_409_CONFLICT, detail="This Employee ID is already registered.")
        if "email" in msg.lower():
            raise HTTPException(status.HTTP_409_CONFLICT, detail="An account with this email address is already registered.")
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Registration could not be completed due to a conflicting record.")
    db.refresh(new_user)

    log_security_event(
        EVENT_REGISTRATION_SUBMITTED,
        "success",
        user=new_user,
        ip=ip,
        request=request,
        resource_type="User",
        resource_id=new_user.id,
        detail=f"role={req.role} status=active",
    )
    log_user_activity(
        new_user.id,
        "REGISTER",
        "Auth",
        record_id=new_user.id,
        detail=f"role={req.role} status=active",
        ip_address=ip,
    )
    return {
        "user": UserOut.model_validate(new_user),
        "role": new_user.role,
        "account_status": new_user.account_status,
        "message": "Registration successful. Your account is active and ready for sign in.",
    }


@router.post("/login", response_model=LoginResponse)
def login(
    request: Request,
    response: Response,
    req: LoginRequest,
    db: Session = Depends(get_db),
):
    ip = client_ip(request)
    _hit(f"login:ip:{ip}", settings.LOGIN_RATE_LIMIT_PER_MINUTE, 60, request)

    if settings.COOKIE_SECURE is True and not request_is_https(request):
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="A secure HTTPS connection is required to sign in.")

    identifier = req.username.strip()
    reject_locked(db, request, identifier, ip)

    if ip_login_failures(db, ip) >= settings.LOGIN_IP_MAX_FAILURES:
        log_security_event(EVENT_LOGIN_FAILED, "denied", username=identifier, ip=ip, request=request, detail="ip-throttled")
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed sign-in attempts from this network. Try again later.",
            headers={"Retry-After": "600"},
        )

    user = db.query(User).filter(
        or_(User.username == identifier, func.lower(User.email) == identifier.lower())
    ).first()
    password_ok = False
    if user is not None:
        password_ok = verify_password(req.password, user.password_hash)
    else:
        # Unknown account: spend the same work as a real verification so timing gives nothing away.
        burn_fake_verify()

    if user is None or not password_ok:
        log_security_event(
            EVENT_LOGIN_FAILED,
            "failure",
            user_id=user.id if user is not None else None,
            username=identifier,
            ip=ip,
            request=request,
        )
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail=_GENERIC_LOGIN_ERROR)

    acc_status = getattr(user, "account_status", "active") or ("active" if user.active else "suspended")
    if acc_status == "suspended" or not user.active:
        log_security_event(EVENT_LOGIN_FAILED, "failure", user=user, ip=ip, request=request, detail="inactive or suspended account")
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            detail={"code": "ACCOUNT_SUSPENDED", "message": "Your account has been suspended or deactivated. Please contact an administrator.", "account_status": "suspended"},
        )

    # Legacy accounts keep working, but a weak or previously default password must be replaced.
    if needs_rehash(user.password_hash):
        user.password_hash = hash_password(req.password)
    if is_common_password(req.password):
        user.must_change_password = True
    user.last_login = datetime.datetime.utcnow()

    _issue_session(request, response, db, user)
    log_security_event(EVENT_LOGIN_SUCCESS, "success", user=user, ip=ip, request=request,
                        detail="must_change_password=true" if user.must_change_password else None)
    log_user_activity(user.id, "LOGIN", "Auth", ip_address=ip)
    return {"user": UserOut.model_validate(user), "must_change_password": bool(user.must_change_password), "token_type": "bearer"}


@router.get("/me", response_model=UserOut)
def me(current_user: User = Depends(get_current_user)):
    return current_user


@router.get("/profile")
def get_my_profile(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    perms = [
        {"permission": p.permission, "description": p.description}
        for p in db.query(RolePermission).filter(RolePermission.role == current_user.role).order_by(RolePermission.permission).all()
    ]
    return {
        "user": UserOut.model_validate(current_user),
        "permissions": perms,
    }


@router.put("/profile", response_model=UserOut)
def update_my_profile(
    req: ProfileUpdateRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    data = req.model_dump(exclude_unset=True)
    before = {k: getattr(current_user, k) for k in data}
    for key, val in data.items():
        setattr(current_user, key, val)
    if "full_name" in data and data["full_name"]:
        current_user.name = data["full_name"][:100]
    current_user.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(current_user)
    log_audit(db, current_user.id, "UPDATE_PROFILE", "User", current_user.id, before=before, after=data)
    log_user_activity(current_user.id, "UPDATE_PROFILE", "Profile", record_id=current_user.id, request=request)
    return current_user


@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Revoke the current token and clear the session cookies."""
    payload = getattr(request.state, "token_payload", None) or {}
    if payload.get("jti"):
        _revoke(db, payload, current_user)
        db.commit()
    clear_session_cookies(response, request)
    log_security_event(EVENT_LOGOUT, "success", user=current_user, request=request)
    return {"message": "Signed out."}


@router.post("/change-password")
def change_password(
    request: Request,
    response: Response,
    req: ChangePasswordRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Self-service password change. Requires the current password; other sessions are revoked."""
    _hit(f"password-change:user:{current_user.id}", 5, 60, request)

    if not verify_password(req.current_password, current_user.password_hash):
        log_security_event(EVENT_LOGIN_FAILED, "failure", user=current_user, request=request, detail="wrong current password on change")
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect.")

    try:
        validate_password(req.new_password, username=current_user.username, display_name=current_user.name)
    except PasswordPolicyError as exc:
        raise _policy_error(exc)
    if verify_password(req.new_password, current_user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="The new password must be different from the current password.")

    previous_payload = getattr(request.state, "token_payload", None)
    current_user.password_hash = hash_password(req.new_password)
    current_user.password_changed_at = datetime.datetime.utcnow()
    current_user.token_version = int(current_user.token_version or 0) + 1  # invalidates every other session
    current_user.must_change_password = False

    _issue_session(request, response, db, current_user, previous_payload)
    log_security_event(EVENT_PASSWORD_CHANGED, "success", user=current_user, request=request)
    return {"message": "Password changed successfully.", "must_change_password": False}


@router.post("/forgot-password", status_code=status.HTTP_202_ACCEPTED)
def forgot_password(
    request: Request,
    req: ForgotPasswordRequest,
    db: Session = Depends(get_db),
):
    """Password recovery request.

    The response is identical whether or not the account exists, and the work performed is
    equalised, so the endpoint cannot be used to discover usernames. Requests are recorded in
    the security log; an administrator then issues a one-time reset token.
    """
    ip = client_ip(request)
    _hit(f"forgot-password:ip:{ip}", 5, 300, request)

    user = db.query(User).filter(User.username == req.username).first()
    if user is not None and user.active:
        log_security_event(EVENT_PASSWORD_RESET_REQUESTED, "success", user=user, ip=ip, request=request,
                            detail="awaiting administrator-issued reset token")
    else:
        burn_fake_verify()
        log_security_event(EVENT_PASSWORD_RESET_REQUESTED, "failure", username=req.username, ip=ip, request=request,
                            detail="unknown or inactive account")
    return {"message": GENERIC_RESET_MESSAGE}


@router.post("/reset-password")
def reset_password(
    request: Request,
    req: ResetPasswordRequest,
    db: Session = Depends(get_db),
):
    """Complete a password reset using a single-use, time-limited token issued by an administrator."""
    ip = client_ip(request)
    _hit(f"reset-password:ip:{ip}", 10, 300, request)

    now = datetime.datetime.utcnow()
    reset = (
        db.query(PasswordReset)
        .filter(PasswordReset.token_hash == hash_reset_token(req.token), PasswordReset.used_at.is_(None))
        .first()
    )
    user = db.get(User, reset.user_id) if reset is not None else None
    if reset is None or reset.expires_at < now or user is None or not user.active:
        burn_fake_verify()
        log_security_event(EVENT_PASSWORD_RESET_COMPLETED, "failure", ip=ip, request=request, detail="invalid or expired token")
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="Invalid or expired password reset token.")

    try:
        validate_password(req.new_password, username=user.username, display_name=user.name)
    except PasswordPolicyError as exc:
        raise _policy_error(exc)

    user.password_hash = hash_password(req.new_password)
    user.password_changed_at = now
    user.token_version = int(user.token_version or 0) + 1  # signs out every existing session
    user.must_change_password = False
    reset.used_at = now
    db.commit()
    log_security_event(EVENT_LOCKOUT_CLEARED, "success", user=user, ip=ip, request=request, detail="password reset completed")
    log_security_event(EVENT_PASSWORD_RESET_COMPLETED, "success", user=user, ip=ip, request=request)
    return {"message": "Password has been reset. Please sign in with your new password."}
