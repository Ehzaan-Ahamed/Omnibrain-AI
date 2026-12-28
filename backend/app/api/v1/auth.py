import re
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.api.deps import get_client_ip, get_current_user
from app.core.config import get_settings
from app.core.rate_limit import enforce_rate_limit
from app.core.security import (
    create_access_token,
    generate_opaque_token,
    hash_password,
    hash_token,
    utcnow,
    verify_password,
)
from app.db.session import get_db
from app.models.entities import AuthSession, Organization, PasswordResetToken, User
from app.schemas.api import (
    ForgotPasswordRequest,
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    ResetPasswordRequest,
    TokenResponse,
    UserOut,
)
from app.services.audit import log_audit

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug[:60] or "workspace"


def _serialize_user(db: Session, user: User) -> UserOut:
    org_name = None
    if user.organization_id:
        org = db.query(Organization).filter(Organization.id == user.organization_id).first()
        org_name = org.name if org else None
    return UserOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        job_title=user.job_title,
        organization_id=user.organization_id,
        organization_name=org_name,
        preferences=user.preferences or {},
        created_at=user.created_at,
    )


def _issue_session(db: Session, user: User, request: Request) -> TokenResponse:
    settings = get_settings()
    refresh_raw = generate_opaque_token(36)
    expires_refresh = utcnow() + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
    auth_sess = AuthSession(
        user_id=user.id,
        refresh_token_hash=hash_token(refresh_raw),
        user_agent=(request.headers.get("user-agent") or "")[:300],
        ip_address=get_client_ip(request),
        expires_at=expires_refresh,
    )
    db.add(auth_sess)
    db.flush()
    access_token, access_exp = create_access_token(
        subject=user.id,
        role=user.role,
        session_id=auth_sess.id,
    )
    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_raw,
        expires_at=access_exp,
        user=_serialize_user(db, user),
    )


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    enforce_rate_limit(request, scope="auth")
    email = payload.email.lower().strip()
    existing = db.query(User).filter(User.email == email).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists.")

    org_name = (payload.organization_name or f"{payload.full_name.split()[0]}'s Lab").strip()
    base_slug = _slugify(org_name)
    slug = base_slug
    counter = 1
    while db.query(Organization).filter(Organization.slug == slug).first():
        counter += 1
        slug = f"{base_slug}-{counter}"

    org = Organization(name=org_name, slug=slug)
    db.add(org)
    db.flush()

    user = User(
        organization_id=org.id,
        email=email,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role="admin",  # First user creating their org gets admin role
        job_title=(payload.job_title or "").strip(),
        preferences={"theme": "dark", "default_temperature": 0.2, "default_max_tokens": 1024},
    )
    db.add(user)
    db.flush()

    tokens = _issue_session(db, user, request)
    log_audit(
        db,
        user_id=user.id,
        action="auth.register",
        resource_type="user",
        resource_id=user.id,
        ip_address=get_client_ip(request),
        details={"email": email, "organization": org_name},
    )
    db.commit()
    return tokens


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    enforce_rate_limit(request, scope="auth")
    email = payload.email.lower().strip()
    user = db.query(User).filter(User.email == email).first()
    if not user or not verify_password(payload.password, user.password_hash):
        log_audit(
            db,
            user_id=user.id if user else None,
            action="auth.login_failed",
            resource_type="user",
            ip_address=get_client_ip(request),
            severity="warning",
            details={"email": email},
        )
        db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password.")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This account has been deactivated.")

    tokens = _issue_session(db, user, request)
    log_audit(
        db,
        user_id=user.id,
        action="auth.login",
        resource_type="user",
        resource_id=user.id,
        ip_address=get_client_ip(request),
    )
    db.commit()
    return tokens


@router.post("/refresh", response_model=TokenResponse)
def refresh_tokens(payload: RefreshRequest, request: Request, db: Session = Depends(get_db)):
    enforce_rate_limit(request, scope="auth")
    hashed = hash_token(payload.refresh_token)
    sess = db.query(AuthSession).filter(AuthSession.refresh_token_hash == hashed).first()
    if not sess or sess.revoked:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or revoked refresh token.")
    exp = sess.expires_at
    if exp.tzinfo is None:
        from datetime import timezone
        exp = exp.replace(tzinfo=timezone.utc)
    if exp <= utcnow():
        sess.revoked = True
        db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token expired.")

    user = db.query(User).filter(User.id == sess.user_id, User.is_active.is_(True)).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found.")

    # Rotate refresh token
    new_refresh = generate_opaque_token(36)
    settings = get_settings()
    sess.refresh_token_hash = hash_token(new_refresh)
    sess.expires_at = utcnow() + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
    sess.last_active_at = utcnow()
    access_token, access_exp = create_access_token(user.id, user.role, sess.id)
    db.commit()
    return TokenResponse(
        access_token=access_token,
        refresh_token=new_refresh,
        expires_at=access_exp,
        user=_serialize_user(db, user),
    )


@router.post("/logout")
def logout(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sid = getattr(request.state, "session_id", None)
    if sid:
        sess = db.query(AuthSession).filter(AuthSession.id == sid, AuthSession.user_id == current_user.id).first()
        if sess:
            sess.revoked = True
    log_audit(
        db,
        user_id=current_user.id,
        action="auth.logout",
        resource_type="session",
        resource_id=sid or "",
        ip_address=get_client_ip(request),
    )
    db.commit()
    return {"status": "signed_out"}


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _serialize_user(db, current_user)


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, request: Request, db: Session = Depends(get_db)):
    enforce_rate_limit(request, scope="auth")
    email = payload.email.lower().strip()
    user = db.query(User).filter(User.email == email).first()
    response = {
        "message": "If an account exists for that email, a password reset link/token has been issued.",
        "email_delivery": "not_configured",
    }
    if user:
        raw_token = generate_opaque_token(24)
        prt = PasswordResetToken(
            user_id=user.id,
            token_hash=hash_token(raw_token),
            expires_at=utcnow() + timedelta(minutes=30),
        )
        db.add(prt)
        log_audit(
            db,
            user_id=user.id,
            action="auth.password_reset_requested",
            resource_type="user",
            resource_id=user.id,
            ip_address=get_client_ip(request),
        )
        db.commit()
        # In local development only (no SMTP configured), return token for testing convenience.
        if not get_settings().is_production:
            response["dev_reset_token"] = raw_token
            response["note"] = "SMTP email delivery is not configured in development; use dev_reset_token to test reset."
    return response


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest, request: Request, db: Session = Depends(get_db)):
    enforce_rate_limit(request, scope="auth")
    hashed = hash_token(payload.token)
    prt = db.query(PasswordResetToken).filter(PasswordResetToken.token_hash == hashed).first()
    if not prt or prt.used:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or already-used reset token.")
    exp = prt.expires_at
    if exp.tzinfo is None:
        from datetime import timezone
        exp = exp.replace(tzinfo=timezone.utc)
    if exp <= utcnow():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Reset token has expired.")

    user = db.query(User).filter(User.id == prt.user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    user.password_hash = hash_password(payload.new_password)
    prt.used = True
    # Revoke all existing sessions on password reset
    db.query(AuthSession).filter(AuthSession.user_id == user.id).update({"revoked": True})
    log_audit(
        db,
        user_id=user.id,
        action="auth.password_reset_completed",
        resource_type="user",
        resource_id=user.id,
        ip_address=get_client_ip(request),
        severity="warning",
    )
    db.commit()
    return {"message": "Password updated and all prior sessions revoked."}
