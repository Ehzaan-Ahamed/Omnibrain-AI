from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import get_client_ip, get_current_user
from app.core.security import generate_api_key, utcnow, verify_password
from app.db.session import get_db
from app.models.entities import (
    ApiKey,
    ApiRequestLog,
    AuditEvent,
    AuthSession,
    BenchmarkDataset,
    BenchmarkExperiment,
    ComparisonSession,
    DebateSession,
    ModelResponse,
    ProviderCredential,
    ResearchProject,
    UsageLimit,
    UsageRecord,
    User,
)
from app.providers.registry import PROVIDER_REGISTRY
from app.core.config import get_settings
from app.schemas.api import (
    CreateApiKeyRequest,
    DeleteAccountRequest,
    ProfileUpdateRequest,
    UsageLimitUpdateRequest,
)
from app.services.audit import log_audit

router = APIRouter(tags=["Dashboard, Developer, Usage & Settings"])


@router.get("/dashboard/overview")
def dashboard_overview(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    uid = current_user.id
    session_count = db.query(func.count(ComparisonSession.id)).filter(ComparisonSession.user_id == uid).scalar() or 0
    debate_count = db.query(func.count(DebateSession.id)).filter(DebateSession.user_id == uid).scalar() or 0
    exp_count = db.query(func.count(BenchmarkExperiment.id)).filter(BenchmarkExperiment.user_id == uid).scalar() or 0
    research_count = db.query(func.count(ResearchProject.id)).filter(ResearchProject.user_id == uid).scalar() or 0
    dataset_count = db.query(func.count(BenchmarkDataset.id)).filter(BenchmarkDataset.user_id == uid).scalar() or 0

    usage_rows = db.query(UsageRecord).filter(UsageRecord.user_id == uid).all()
    total_tokens = sum(u.total_tokens for u in usage_rows)
    total_cost = sum(u.estimated_cost_usd for u in usage_rows if u.estimated_cost_usd is not None)
    cost_known = any(u.estimated_cost_usd is not None for u in usage_rows)

    by_provider: dict = {}
    daily: dict = {}
    for u in usage_rows:
        p = by_provider.setdefault(u.provider_id, {"provider_id": u.provider_id, "calls": 0, "tokens": 0, "cost_usd": 0.0, "completed": 0, "failed": 0})
        p["calls"] += 1
        p["tokens"] += u.total_tokens
        if u.estimated_cost_usd is not None:
            p["cost_usd"] += u.estimated_cost_usd
        if u.status == "completed":
            p["completed"] += 1
        else:
            p["failed"] += 1
        day = u.created_at.strftime("%Y-%m-%d")
        d = daily.setdefault(day, {"date": day, "tokens": 0, "calls": 0, "cost_usd": 0.0})
        d["tokens"] += u.total_tokens
        d["calls"] += 1
        if u.estimated_cost_usd is not None:
            d["cost_usd"] += u.estimated_cost_usd

    creds = {
        c.provider_id: c
        for c in db.query(ProviderCredential).filter(ProviderCredential.user_id == uid).all()
    }
    settings = get_settings()
    configured_providers = []
    for pid, spec in PROVIDER_REGISTRY.items():
        has_user = pid in creds and creds[pid].is_enabled
        has_sys = bool(settings.system_provider_key(pid))
        configured_providers.append({
            "provider_id": pid,
            "name": spec.name,
            "configured": has_user or has_sys,
            "source": "user" if has_user else ("system" if has_sys else "none"),
            "health_status": creds[pid].health_status if pid in creds else ("unverified" if has_sys else "unconfigured"),
        })

    recent_sessions = (
        db.query(ComparisonSession)
        .filter(ComparisonSession.user_id == uid)
        .order_by(ComparisonSession.created_at.desc())
        .limit(6)
        .all()
    )
    recent_exps = (
        db.query(BenchmarkExperiment)
        .filter(BenchmarkExperiment.user_id == uid)
        .order_by(BenchmarkExperiment.created_at.desc())
        .limit(5)
        .all()
    )
    api_calls_30d = (
        db.query(func.count(ApiRequestLog.id))
        .filter(ApiRequestLog.user_id == uid, ApiRequestLog.created_at >= utcnow() - timedelta(days=30))
        .scalar()
        or 0
    )

    return {
        "metrics": {
            "comparison_sessions": session_count,
            "debate_sessions": debate_count,
            "benchmark_experiments": exp_count,
            "benchmark_datasets": dataset_count,
            "research_projects": research_count,
            "total_tokens": total_tokens,
            "estimated_cost_usd": round(total_cost, 6) if cost_known else None,
            "configured_providers": sum(1 for p in configured_providers if p["configured"]),
            "total_providers": len(configured_providers),
            "api_calls_30d": api_calls_30d,
        },
        "provider_status": configured_providers,
        "usage_by_provider": sorted(by_provider.values(), key=lambda x: x["tokens"], reverse=True),
        "usage_timeline": [daily[k] for k in sorted(daily.keys())][-14:],
        "recent_sessions": [
            {
                "id": s.id,
                "title": s.title,
                "task_category": s.task_category,
                "model_count": len(s.selected_models or []),
                "completed_count": sum(1 for r in s.responses if r.status == "completed"),
                "failed_count": sum(1 for r in s.responses if r.status != "completed"),
                "created_at": s.created_at.isoformat(),
            }
            for s in recent_sessions
        ],
        "recent_benchmarks": [
            {
                "id": e.id,
                "name": e.name,
                "status": e.status,
                "summary_by_model": e.summary_by_model,
                "created_at": e.created_at.isoformat(),
            }
            for e in recent_exps
        ],
    }


# ---------- Developer API Studio ----------
@router.get("/developer/keys")
def list_api_keys(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(ApiKey)
        .filter(ApiKey.user_id == current_user.id)
        .order_by(ApiKey.created_at.desc())
        .all()
    )
    return {
        "items": [
            {
                "id": k.id,
                "name": k.name,
                "key_prefix": k.key_prefix,
                "scopes": k.scopes,
                "is_active": k.is_active,
                "request_count": k.request_count,
                "last_used_at": k.last_used_at.isoformat() if k.last_used_at else None,
                "created_at": k.created_at.isoformat(),
            }
            for k in rows
        ]
    }


@router.post("/developer/keys", status_code=status.HTTP_201_CREATED)
def create_api_key(
    payload: CreateApiKeyRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    full_key, prefix, key_hash = generate_api_key()
    rec = ApiKey(
        user_id=current_user.id,
        name=payload.name.strip(),
        key_prefix=prefix,
        key_hash=key_hash,
        scopes=payload.scopes,
    )
    db.add(rec)
    db.flush()
    log_audit(
        db,
        user_id=current_user.id,
        action="api_key.created",
        resource_type="api_key",
        resource_id=rec.id,
        ip_address=get_client_ip(request),
        details={"name": rec.name, "prefix": prefix},
    )
    db.commit()
    return {
        "id": rec.id,
        "name": rec.name,
        "key_prefix": prefix,
        "api_key": full_key,  # Displayed ONCE only; only hash is persisted.
        "scopes": rec.scopes,
        "warning": "Store this key securely now. It will not be shown again.",
    }


@router.delete("/developer/keys/{key_id}")
def revoke_api_key(
    key_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rec = db.query(ApiKey).filter(ApiKey.id == key_id, ApiKey.user_id == current_user.id).first()
    if not rec:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API key not found.")
    rec.is_active = False
    log_audit(
        db,
        user_id=current_user.id,
        action="api_key.revoked",
        resource_type="api_key",
        resource_id=rec.id,
        ip_address=get_client_ip(request),
        severity="warning",
    )
    db.commit()
    return {"id": rec.id, "is_active": False}


@router.get("/developer/logs")
def list_api_logs(
    limit: int = Query(default=50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(ApiRequestLog)
        .filter(ApiRequestLog.user_id == current_user.id)
        .order_by(ApiRequestLog.created_at.desc())
        .limit(limit)
        .all()
    )
    settings = get_settings()
    return {
        "rate_limit": {
            "requests_per_minute": settings.RATE_LIMIT_REQUESTS_PER_MINUTE,
            "auth_requests_per_minute": settings.AUTH_RATE_LIMIT_PER_MINUTE,
        },
        "items": [
            {
                "id": l.id,
                "method": l.method,
                "path": l.path,
                "status_code": l.status_code,
                "latency_ms": l.latency_ms,
                "error_message": l.error_message,
                "created_at": l.created_at.isoformat(),
            }
            for l in rows
        ],
    }


# ---------- Usage & Billing ----------
@router.get("/usage/summary")
def usage_summary(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    uid = current_user.id
    rows = (
        db.query(UsageRecord)
        .filter(UsageRecord.user_id == uid)
        .order_by(UsageRecord.created_at.desc())
        .all()
    )
    limit_row = db.query(UsageLimit).filter(UsageLimit.user_id == uid).first()
    if not limit_row:
        limit_row = UsageLimit(user_id=uid)
        db.add(limit_row)
        db.commit()
        db.refresh(limit_row)

    total_in = sum(r.input_tokens for r in rows)
    total_out = sum(r.output_tokens for r in rows)
    total_tok = sum(r.total_tokens for r in rows)
    cost_known = any(r.estimated_cost_usd is not None for r in rows)
    total_cost = round(sum(r.estimated_cost_usd for r in rows if r.estimated_cost_usd is not None), 6) if cost_known else None

    by_provider: dict = {}
    by_feature: dict = {}
    daily: dict = {}
    for r in rows:
        p = by_provider.setdefault(r.provider_id, {"provider_id": r.provider_id, "calls": 0, "tokens": 0, "cost_usd": 0.0, "completed": 0, "failed": 0})
        p["calls"] += 1
        p["tokens"] += r.total_tokens
        if r.estimated_cost_usd is not None:
            p["cost_usd"] += r.estimated_cost_usd
        p["completed" if r.status == "completed" else "failed"] += 1

        f = by_feature.setdefault(r.feature, {"feature": r.feature, "calls": 0, "tokens": 0})
        f["calls"] += 1
        f["tokens"] += r.total_tokens

        day = r.created_at.strftime("%Y-%m-%d")
        d = daily.setdefault(day, {"date": day, "tokens": 0, "calls": 0, "cost_usd": 0.0})
        d["tokens"] += r.total_tokens
        d["calls"] += 1
        if r.estimated_cost_usd is not None:
            d["cost_usd"] += r.estimated_cost_usd

    return {
        "totals": {
            "requests": len(rows),
            "input_tokens": total_in,
            "output_tokens": total_out,
            "total_tokens": total_tok,
            "estimated_cost_usd": total_cost,
            "billing_note": "Reference estimates only. No payment processor is configured or charged.",
        },
        "limits": {
            "monthly_token_limit": limit_row.monthly_token_limit,
            "monthly_cost_limit_usd": limit_row.monthly_cost_limit_usd,
            "alert_threshold_pct": limit_row.alert_threshold_pct,
        },
        "by_provider": sorted(by_provider.values(), key=lambda x: x["tokens"], reverse=True),
        "by_feature": sorted(by_feature.values(), key=lambda x: x["tokens"], reverse=True),
        "daily": [daily[k] for k in sorted(daily.keys())][-30:],
        "recent": [
            {
                "id": r.id,
                "feature": r.feature,
                "provider_id": r.provider_id,
                "model_id": r.model_id,
                "status": r.status,
                "input_tokens": r.input_tokens,
                "output_tokens": r.output_tokens,
                "total_tokens": r.total_tokens,
                "latency_ms": r.latency_ms,
                "estimated_cost_usd": r.estimated_cost_usd,
                "cost_basis": r.cost_basis,
                "created_at": r.created_at.isoformat(),
            }
            for r in rows[:50]
        ],
    }


@router.put("/usage/limits")
def update_usage_limits(
    payload: UsageLimitUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    limit_row = db.query(UsageLimit).filter(UsageLimit.user_id == current_user.id).first()
    if not limit_row:
        limit_row = UsageLimit(user_id=current_user.id)
        db.add(limit_row)
    limit_row.monthly_token_limit = payload.monthly_token_limit
    limit_row.monthly_cost_limit_usd = payload.monthly_cost_limit_usd
    limit_row.alert_threshold_pct = payload.alert_threshold_pct
    db.commit()
    return {
        "monthly_token_limit": limit_row.monthly_token_limit,
        "monthly_cost_limit_usd": limit_row.monthly_cost_limit_usd,
        "alert_threshold_pct": limit_row.alert_threshold_pct,
    }


# ---------- Settings & Security ----------
@router.put("/settings/profile")
def update_profile(
    payload: ProfileUpdateRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()
    if payload.job_title is not None:
        current_user.job_title = payload.job_title.strip()
    if payload.preferences is not None:
        merged = dict(current_user.preferences or {})
        merged.update(payload.preferences)
        current_user.preferences = merged
    log_audit(
        db,
        user_id=current_user.id,
        action="settings.profile_updated",
        resource_type="user",
        resource_id=current_user.id,
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(current_user)
    return {
        "id": current_user.id,
        "full_name": current_user.full_name,
        "job_title": current_user.job_title,
        "preferences": current_user.preferences,
    }


@router.get("/settings/sessions")
def list_auth_sessions(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    current_sid = getattr(request.state, "session_id", None)
    rows = (
        db.query(AuthSession)
        .filter(AuthSession.user_id == current_user.id)
        .order_by(AuthSession.last_active_at.desc())
        .limit(30)
        .all()
    )
    return {
        "items": [
            {
                "id": s.id,
                "user_agent": s.user_agent,
                "ip_address": s.ip_address,
                "revoked": s.revoked,
                "is_current": s.id == current_sid,
                "last_active_at": s.last_active_at.isoformat(),
                "created_at": s.created_at.isoformat(),
            }
            for s in rows
        ]
    }


@router.delete("/settings/sessions/{session_id}")
def revoke_auth_session(
    session_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sess = (
        db.query(AuthSession)
        .filter(AuthSession.id == session_id, AuthSession.user_id == current_user.id)
        .first()
    )
    if not sess:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found.")
    sess.revoked = True
    log_audit(
        db,
        user_id=current_user.id,
        action="settings.session_revoked",
        resource_type="auth_session",
        resource_id=session_id,
        ip_address=get_client_ip(request),
        severity="warning",
    )
    db.commit()
    return {"revoked": True, "id": session_id}


@router.get("/settings/audit")
def list_audit_events(
    limit: int = Query(default=60, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(AuditEvent)
        .filter(AuditEvent.user_id == current_user.id)
        .order_by(AuditEvent.created_at.desc())
        .limit(limit)
        .all()
    )
    return {
        "items": [
            {
                "id": e.id,
                "action": e.action,
                "resource_type": e.resource_type,
                "resource_id": e.resource_id,
                "ip_address": e.ip_address,
                "severity": e.severity,
                "details": e.details,
                "created_at": e.created_at.isoformat(),
            }
            for e in rows
        ]
    }


@router.get("/settings/export")
def export_user_data(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    uid = current_user.id
    sessions = db.query(ComparisonSession).filter(ComparisonSession.user_id == uid).all()
    debates = db.query(DebateSession).filter(DebateSession.user_id == uid).all()
    research = db.query(ResearchProject).filter(ResearchProject.user_id == uid).all()
    benchmarks = db.query(BenchmarkExperiment).filter(BenchmarkExperiment.user_id == uid).all()
    return {
        "exported_at": utcnow().isoformat(),
        "user": {
            "id": uid,
            "email": current_user.email,
            "full_name": current_user.full_name,
            "role": current_user.role,
            "job_title": current_user.job_title,
        },
        "comparison_sessions": [
            {"id": s.id, "title": s.title, "prompt": s.prompt, "task_category": s.task_category, "created_at": s.created_at.isoformat()}
            for s in sessions
        ],
        "debates": [
            {"id": d.id, "topic": d.topic, "status": d.status, "created_at": d.created_at.isoformat()}
            for d in debates
        ],
        "research_projects": [
            {"id": r.id, "title": r.title, "question": r.question, "created_at": r.created_at.isoformat()}
            for r in research
        ],
        "benchmark_experiments": [
            {"id": b.id, "name": b.name, "status": b.status, "summary_by_model": b.summary_by_model}
            for b in benchmarks
        ],
    }


@router.post("/settings/delete-account")
def delete_account(
    payload: DeleteAccountRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.confirm_email.lower().strip() != current_user.email.lower():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Confirmation email does not match account.")
    if not verify_password(payload.password, current_user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Password verification failed.")
    db.delete(current_user)
    db.commit()
    return {"deleted": True}
