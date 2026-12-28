from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.api.deps import get_client_ip, get_current_user
from app.core.config import get_settings
from app.core.security import encrypt_secret, mask_api_key, utcnow
from app.db.session import get_db
from app.models.entities import BenchmarkExperiment, ModelResponse, ProviderCredential, User
from app.providers.executor import check_provider_health, resolve_provider_credential
from app.providers.registry import PROVIDER_REGISTRY, get_provider
from app.schemas.api import ProviderCredentialUpsert
from app.services.audit import log_audit

router = APIRouter(prefix="/providers", tags=["Providers & Models"])


@router.get("/catalog")
def public_catalog():
    """Public verified provider and model catalog (no secrets or user data)."""
    items = []
    for spec in PROVIDER_REGISTRY.values():
        items.append({
            "provider_id": spec.provider_id,
            "name": spec.name,
            "description": spec.description,
            "docs_url": spec.docs_url,
            "env_var": spec.env_var,
            "auth_style": spec.auth_style,
            "models": [
                {
                    "model_id": m.model_id,
                    "provider_id": m.provider_id,
                    "display_name": m.display_name,
                    "context_window": m.context_window,
                    "input_cost_per_1m": m.input_cost_per_1m,
                    "output_cost_per_1m": m.output_cost_per_1m,
                    "capabilities": m.capabilities,
                    "recommended_tasks": m.recommended_tasks,
                    "pricing_note": m.pricing_note,
                }
                for m in spec.models
            ],
        })
    return {"providers": items}


@router.get("")
def list_providers(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    creds = {
        c.provider_id: c
        for c in db.query(ProviderCredential)
        .filter(ProviderCredential.user_id == current_user.id)
        .all()
    }
    # Gather real usage latency & benchmark stats per model
    exps = db.query(BenchmarkExperiment).filter(BenchmarkExperiment.user_id == current_user.id).all()
    bench_map: dict = {}
    for exp in exps:
        for mk, st in (exp.summary_by_model or {}).items():
            entry = bench_map.setdefault(mk, {"runs": 0, "scores": [], "latencies": []})
            entry["runs"] += 1
            if st.get("avg_score") is not None:
                entry["scores"].append(st["avg_score"])
            if st.get("avg_latency_ms") is not None:
                entry["latencies"].append(st["avg_latency_ms"])

    resp_rows = (
        db.query(ModelResponse.provider_id, ModelResponse.model_id, ModelResponse.latency_ms, ModelResponse.status)
        .join(ModelResponse.session)
        .filter_by(user_id=current_user.id)
        .all()
    )
    usage_lat: dict = {}
    for pid, mid, lat, st in resp_rows:
        if st == "completed" and lat is not None:
            usage_lat.setdefault(f"{pid}:{mid}", []).append(lat)

    result = []
    settings = get_settings()
    for pid, spec in PROVIDER_REGISTRY.items():
        cred = creds.get(pid)
        sys_present = bool(settings.system_provider_key(pid))
        if cred and cred.is_enabled:
            source = "user"
            configured = True
        elif sys_present:
            source = "system"
            configured = True
        else:
            source = "none"
            configured = False

        models = []
        for m in spec.models:
            mk = f"{pid}:{m.model_id}"
            b = bench_map.get(mk)
            ul = usage_lat.get(mk, [])
            avg_lat = round(sum(ul) / len(ul)) if ul else None
            models.append({
                "model_id": m.model_id,
                "provider_id": pid,
                "display_name": m.display_name,
                "context_window": m.context_window,
                "input_cost_per_1m": m.input_cost_per_1m,
                "output_cost_per_1m": m.output_cost_per_1m,
                "capabilities": m.capabilities,
                "recommended_tasks": m.recommended_tasks,
                "pricing_note": m.pricing_note,
                "configured": configured,
                "observed_avg_latency_ms": avg_lat,
                "observed_calls": len(ul),
                "benchmark_runs": b["runs"] if b else 0,
                "benchmark_avg_score": round(sum(b["scores"]) / len(b["scores"]), 1) if (b and b["scores"]) else None,
            })

        result.append({
            "provider_id": pid,
            "name": spec.name,
            "description": spec.description,
            "docs_url": spec.docs_url,
            "env_var": spec.env_var,
            "configured": configured,
            "credential_source": source,
            "key_hint": cred.key_hint if cred else ("system env" if sys_present else None),
            "custom_base_url": cred.custom_base_url if cred else None,
            "is_enabled": cred.is_enabled if cred else sys_present,
            "health_status": cred.health_status if cred else ("unverified" if sys_present else "unconfigured"),
            "health_message": cred.health_message if cred else ("System key present (not yet tested)" if sys_present else "No API key configured."),
            "last_tested_at": cred.last_tested_at.isoformat() if (cred and cred.last_tested_at) else None,
            "models": models,
        })
    return {"providers": result}


@router.put("/{provider_id}/credential")
def upsert_credential(
    provider_id: str,
    payload: ProviderCredentialUpsert,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    spec = get_provider(provider_id)
    if not spec:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Unknown provider.")
    pid = spec.provider_id
    encrypted = encrypt_secret(payload.api_key.strip())
    hint = mask_api_key(payload.api_key.strip())

    cred = (
        db.query(ProviderCredential)
        .filter(ProviderCredential.user_id == current_user.id, ProviderCredential.provider_id == pid)
        .first()
    )
    if cred:
        cred.encrypted_api_key = encrypted
        cred.key_hint = hint
        cred.custom_base_url = payload.custom_base_url.strip() if payload.custom_base_url else None
        cred.is_enabled = payload.is_enabled
        cred.health_status = "unverified"
        cred.health_message = "Credential updated; run health check to verify."
    else:
        cred = ProviderCredential(
            user_id=current_user.id,
            provider_id=pid,
            encrypted_api_key=encrypted,
            key_hint=hint,
            custom_base_url=payload.custom_base_url.strip() if payload.custom_base_url else None,
            is_enabled=payload.is_enabled,
            health_status="unverified",
            health_message="Credential saved; run health check to verify.",
        )
        db.add(cred)

    log_audit(
        db,
        user_id=current_user.id,
        action="provider.credential_saved",
        resource_type="provider_credential",
        resource_id=pid,
        ip_address=get_client_ip(request),
        details={"provider": pid, "key_hint": hint},
    )
    db.commit()
    return {
        "provider_id": pid,
        "key_hint": hint,
        "is_enabled": cred.is_enabled,
        "health_status": cred.health_status,
        "message": "API key encrypted and stored securely.",
    }


@router.delete("/{provider_id}/credential")
def delete_credential(
    provider_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    pid = provider_id.lower()
    cred = (
        db.query(ProviderCredential)
        .filter(ProviderCredential.user_id == current_user.id, ProviderCredential.provider_id == pid)
        .first()
    )
    if not cred:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No stored user credential for this provider.")
    db.delete(cred)
    log_audit(
        db,
        user_id=current_user.id,
        action="provider.credential_deleted",
        resource_type="provider_credential",
        resource_id=pid,
        ip_address=get_client_ip(request),
        severity="warning",
    )
    db.commit()
    return {"provider_id": pid, "deleted": True}


@router.post("/{provider_id}/test")
async def test_provider(
    provider_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    spec = get_provider(provider_id)
    if not spec:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Unknown provider.")
    result = await check_provider_health(db, current_user.id, spec.provider_id)
    cred = (
        db.query(ProviderCredential)
        .filter(ProviderCredential.user_id == current_user.id, ProviderCredential.provider_id == spec.provider_id)
        .first()
    )
    if cred:
        cred.health_status = result.status
        cred.health_message = result.message
        cred.last_tested_at = utcnow()
        db.commit()
    return {
        "provider_id": result.provider_id,
        "status": result.status,
        "message": result.message,
        "latency_ms": result.latency_ms,
    }
