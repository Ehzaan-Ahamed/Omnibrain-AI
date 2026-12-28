from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, EmailStr, Field


# ---------- Auth & Users ----------
class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=160)
    organization_name: Optional[str] = Field(default=None, max_length=160)
    job_title: Optional[str] = Field(default="", max_length=120)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class RefreshRequest(BaseModel):
    refresh_token: str = Field(min_length=10)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=10)
    new_password: str = Field(min_length=8, max_length=128)


class ProfileUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    job_title: Optional[str] = Field(default=None, max_length=120)
    preferences: Optional[Dict[str, Any]] = None


class UserOut(BaseModel):
    id: str
    email: str
    full_name: str
    role: str
    job_title: str
    organization_id: Optional[str] = None
    organization_name: Optional[str] = None
    preferences: Dict[str, Any] = {}
    created_at: datetime


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_at: datetime
    user: UserOut


# ---------- Providers ----------
class ProviderCredentialUpsert(BaseModel):
    api_key: str = Field(min_length=6, max_length=400)
    custom_base_url: Optional[str] = Field(default=None, max_length=300)
    is_enabled: bool = True


# ---------- Playground / Sessions ----------
class ModelSelection(BaseModel):
    provider_id: str = Field(min_length=2, max_length=40)
    model_id: str = Field(min_length=1, max_length=120)


class ExecutePlaygroundRequest(BaseModel):
    title: Optional[str] = Field(default=None, max_length=220)
    prompt: str = Field(min_length=1, max_length=32000)
    system_prompt: str = Field(default="", max_length=8000)
    task_category: str = Field(default="general", max_length=60)
    models: List[ModelSelection] = Field(min_length=1, max_length=8)
    temperature: float = Field(default=0.2, ge=0.0, le=2.0)
    max_tokens: int = Field(default=1024, ge=16, le=8192)
    top_p: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    tags: List[str] = Field(default_factory=list, max_length=10)
    save_session: bool = True


class RetryModelRequest(BaseModel):
    response_id: str


class HumanEvaluationRequest(BaseModel):
    response_id: str
    criteria_scores: Dict[str, float]
    overall_score: Optional[float] = Field(default=None, ge=0.0, le=100.0)
    notes: str = Field(default="", max_length=2000)


class ConsensusGenerateRequest(BaseModel):
    synthesizer: Optional[ModelSelection] = None


# ---------- Debate ----------
class CreateDebateRequest(BaseModel):
    topic: str = Field(min_length=5, max_length=4000)
    participants: List[ModelSelection] = Field(min_length=2, max_length=4)
    rounds: int = Field(default=3, ge=1, le=3)
    max_tokens: int = Field(default=600, ge=64, le=2048)
    temperature: float = Field(default=0.4, ge=0.0, le=1.5)


# ---------- Benchmarks ----------
class CreateDatasetRequest(BaseModel):
    name: str = Field(min_length=2, max_length=180)
    description: str = Field(default="", max_length=2000)
    domain: str = Field(default="general", max_length=60)
    source_format: str = Field(default="json", pattern="^(csv|json)$")
    raw_content: str = Field(min_length=2, max_length=500000)


class RunBenchmarkRequest(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    dataset_id: str
    models: List[ModelSelection] = Field(min_length=1, max_length=6)
    temperature: float = Field(default=0.0, ge=0.0, le=1.5)
    max_tokens: int = Field(default=512, ge=32, le=4096)


# ---------- Router ----------
class RouterQueryRequest(BaseModel):
    task_category: str = Field(default="general", max_length=60)
    priority: str = Field(default="balanced", pattern="^(quality|cost|latency|balanced)$")
    max_cost_per_1m_output: Optional[float] = Field(default=None, ge=0.0)
    min_context_window: Optional[int] = Field(default=None, ge=0)
    require_configured: bool = False


# ---------- Research ----------
class CreateResearchProjectRequest(BaseModel):
    title: str = Field(min_length=2, max_length=220)
    question: str = Field(min_length=5, max_length=4000)


class AddResearchSourceRequest(BaseModel):
    title: str = Field(min_length=2, max_length=220)
    url: str = Field(default="", max_length=500)
    excerpt: str = Field(min_length=5, max_length=16000)
    source_type: str = Field(default="user_provided_source", max_length=40)


class AddResearchClaimRequest(BaseModel):
    claim_text: str = Field(min_length=5, max_length=2000)
    origin: str = Field(default="model_generated", pattern="^(model_generated|retrieved_source|human)$")
    origin_model: Optional[str] = Field(default=None, max_length=120)


class RunResearchSessionRequest(BaseModel):
    models: List[ModelSelection] = Field(min_length=1, max_length=5)
    max_tokens: int = Field(default=800, ge=64, le=2048)


# ---------- Developer API ----------
class CreateApiKeyRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    scopes: List[str] = Field(default_factory=lambda: ["execute", "read"])


# ---------- Usage Limits ----------
class UsageLimitUpdateRequest(BaseModel):
    monthly_token_limit: int = Field(ge=1000, le=500_000_000)
    monthly_cost_limit_usd: float = Field(ge=1.0, le=1_000_000.0)
    alert_threshold_pct: int = Field(ge=10, le=100)


class DeleteAccountRequest(BaseModel):
    confirm_email: EmailStr
    password: str = Field(min_length=1)
