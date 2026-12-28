import base64
import hashlib
import hmac
import logging
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

import jwt
from cryptography.fernet import Fernet, InvalidToken

from app.core.config import get_settings

logger = logging.getLogger(__name__)


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def hash_password(password: str) -> str:
    """Hash password with scrypt + random 16-byte salt (stdlib, strong KDF)."""
    salt = secrets.token_bytes(16)
    n, r, p = 16384, 8, 1
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=n,
        r=r,
        p=p,
        dklen=32,
    )
    return f"scrypt${n}${r}${p}${base64.b64encode(salt).decode()}${base64.b64encode(derived).decode()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, n_s, r_s, p_s, salt_b64, key_b64 = stored_hash.split("$")
        if scheme != "scrypt":
            return False
        salt = base64.b64decode(salt_b64)
        expected = base64.b64decode(key_b64)
        derived = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt,
            n=int(n_s),
            r=int(r_s),
            p=int(p_s),
            dklen=len(expected),
        )
        return hmac.compare_digest(derived, expected)
    except Exception:
        return False


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def generate_opaque_token(nbytes: int = 32) -> str:
    return secrets.token_urlsafe(nbytes)


def generate_api_key() -> tuple[str, str, str]:
    """Return (full_key, prefix, sha256_hash)."""
    short = secrets.token_hex(4)
    secret = secrets.token_urlsafe(24)
    full_key = f"ob_live_{short}_{secret}"
    prefix = f"ob_live_{short}"
    return full_key, prefix, hash_token(full_key)


def create_access_token(
    subject: str,
    role: str,
    session_id: str,
    extra: Optional[Dict[str, Any]] = None,
) -> tuple[str, datetime]:
    settings = get_settings()
    expires = utcnow() + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    payload: Dict[str, Any] = {
        "sub": subject,
        "role": role,
        "sid": session_id,
        "typ": "access",
        "iat": int(utcnow().timestamp()),
        "exp": int(expires.timestamp()),
    }
    if extra:
        payload.update(extra)
    token = jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)
    return token, expires


def decode_access_token(token: str) -> Dict[str, Any]:
    settings = get_settings()
    payload = jwt.decode(
        token,
        settings.JWT_SECRET_KEY,
        algorithms=[settings.JWT_ALGORITHM],
    )
    if payload.get("typ") != "access":
        raise jwt.InvalidTokenError("Invalid token type")
    return payload


def _get_fernet() -> Fernet:
    settings = get_settings()
    raw = settings.ENCRYPTION_KEY.strip()
    if raw:
        try:
            return Fernet(raw.encode("utf-8"))
        except Exception as exc:
            raise ValueError("ENCRYPTION_KEY must be a valid base64 Fernet key") from exc
    if settings.is_production:
        raise RuntimeError("ENCRYPTION_KEY must be explicitly configured in production.")
    # Deterministic dev key derived from JWT_SECRET_KEY so encrypted rows survive restarts
    digest = hashlib.sha256(f"omnibrain-dev-fernet:{settings.JWT_SECRET_KEY}".encode()).digest()
    derived_key = base64.urlsafe_b64encode(digest)
    return Fernet(derived_key)


def encrypt_secret(plaintext: str) -> str:
    return _get_fernet().encrypt(plaintext.encode("utf-8")).decode("utf-8")


def decrypt_secret(ciphertext: str) -> str:
    try:
        return _get_fernet().decrypt(ciphertext.encode("utf-8")).decode("utf-8")
    except InvalidToken as exc:
        logger.warning("Failed to decrypt stored credential — encryption key may have changed.")
        raise ValueError("Unable to decrypt stored API key") from exc


def mask_api_key(key: str) -> str:
    if len(key) <= 8:
        return "••••"
    return f"{key[:4]}••••{key[-4:]}"
