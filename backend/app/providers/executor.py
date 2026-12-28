from __future__ import annotations

import asyncio
from typing import Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import decrypt_secret
from app.models.entities import ProviderCredential, UsageRecord
from app.providers.adapters import (
    HealthCheckResult,
    ProviderRequest,
    ProviderResponse,
    build_adapter,
)


def resolve_provider_credential(
    db: Session,
    user_id: str,
    provider_id: str,
) -> Tuple[str, Optional[str], str]:
    """Return (api_key, custom_base_url, source) where source is user | system | none."""
    pid = provider_id.lower()
    cred = (
        db.query(ProviderCredential)
        .filter(
            ProviderCredential.user_id == user_id,
            ProviderCredential.provider_id == pid,
            ProviderCredential.is_enabled.is_(True),
        )
        .first()
    )
    if cred:
        try:
            key = decrypt_secret(cred.encrypted_api_key)
            if key:
                return key, cred.custom_base_url, "user"
        except ValueError:
            pass
    sys_key = get_settings().system_provider_key(pid)
    if sys_key:
        return sys_key, None, "system"
    return "", None, "none"


def record_usage(
    db: Session,
    user_id: str,
    feature: str,
    response: ProviderResponse,
) -> None:
    db.add(
        UsageRecord(
            user_id=user_id,
            feature=feature,
            provider_id=response.provider_id,
            model_id=response.model_id,
            status=response.status,
            input_tokens=response.input_tokens,
            output_tokens=response.output_tokens,
            total_tokens=response.total_tokens,
            latency_ms=response.latency_ms,
            estimated_cost_usd=response.estimated_cost_usd,
            cost_basis=response.cost_basis,
        )
    )


async def execute_models_concurrently(
    db: Session,
    user_id: str,
    requests: List[ProviderRequest],
    feature: str = "playground",
) -> List[ProviderResponse]:
    settings = get_settings()
    sem = asyncio.Semaphore(max(1, settings.MAX_CONCURRENT_PROVIDERS))

    # Resolve credentials synchronously before parallel async HTTP calls
    resolved: Dict[str, Tuple[str, Optional[str]]] = {}
    for req in requests:
        pid = req.provider_id.lower()
        if pid not in resolved:
            key, base_url, _src = resolve_provider_credential(db, user_id, pid)
            resolved[pid] = (key, base_url)

    async def _run_one(req: ProviderRequest) -> ProviderResponse:
        async with sem:
            api_key, base_url = resolved.get(req.provider_id.lower(), ("", None))
            adapter = build_adapter(req.provider_id, api_key=api_key, base_url=base_url)
            return await adapter.generate(req)

    responses = await asyncio.gather(*(_run_one(r) for r in requests))
    for r in responses:
        record_usage(db, user_id=user_id, feature=feature, response=r)
    db.flush()
    return list(responses)


async def check_provider_health(
    db: Session,
    user_id: str,
    provider_id: str,
) -> HealthCheckResult:
    key, base_url, _src = resolve_provider_credential(db, user_id, provider_id)
    adapter = build_adapter(provider_id, api_key=key, base_url=base_url)
    return await adapter.health_check()
