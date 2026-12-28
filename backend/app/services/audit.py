from typing import Any, Dict, Optional

from sqlalchemy.orm import Session

from app.models.entities import AuditEvent


def log_audit(
    db: Session,
    *,
    user_id: Optional[str],
    action: str,
    resource_type: str = "",
    resource_id: str = "",
    ip_address: str = "",
    severity: str = "info",
    details: Optional[Dict[str, Any]] = None,
) -> None:
    db.add(
        AuditEvent(
            user_id=user_id,
            action=action,
            resource_type=resource_type,
            resource_id=resource_id,
            ip_address=ip_address,
            severity=severity,
            details=details or {},
        )
    )
    db.flush()
