from __future__ import annotations

import asyncio
import logging
import time
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any, Dict, Optional

import httpx

from app.core.config import get_settings
from app.providers.registry import estimate_cost_usd, get_model_spec, get_provider

logger = logging.getLogger(__name__)


@dataclass
class ProviderRequest:
    provider_id: str
    model_id: str
    prompt: str
    system_prompt: str = ""
    temperature: float = 0.2
    max_tokens: int = 1024
    top_p: Optional[float] = None
    extra_params: Dict[str, Any] = field(default_factory=dict)


@dataclass
class ProviderResponse:
    provider_id: str
    model_id: str
    model_label: str
    status: str  # completed | failed | unconfigured | timeout
    content: str = ""
    error_code: Optional[str] = None
    error_message: Optional[str] = None
    latency_ms: Optional[int] = None
    input_tokens: int = 0
    output_tokens: int = 0
    total_tokens: int = 0
    estimated_cost_usd: Optional[float] = None
    cost_basis: str = "unknown"


@dataclass
class HealthCheckResult:
    provider_id: str
    status: str  # healthy | error | unconfigured
    message: str
    latency_ms: Optional[int] = None


def _classify_http_error(status_code: int, body_text: str) -> tuple[str, str]:
    snippet = body_text[:280].replace("\n", " ").strip()
    if status_code in (401, 403):
        return "auth_error", f"Authentication failed (HTTP {status_code}). Check provider API key permissions."
    if status_code == 404:
        return "model_not_found", f"Requested model or endpoint was not found (HTTP 404). {snippet}"
    if status_code == 429:
        return "rate_limited", f"Provider rate limit or quota exceeded (HTTP 429). {snippet}"
    if status_code >= 500:
        return "provider_server_error", f"Provider upstream error (HTTP {status_code}). {snippet}"
    return "provider_error", f"Provider rejected request (HTTP {status_code}). {snippet}"


class BaseProviderAdapter(ABC):
    provider_id: str

    def __init__(self, api_key: str, base_url: Optional[str] = None) -> None:
        self.api_key = api_key.strip()
        spec = get_provider(self.provider_id)
        default_base = spec.base_url if spec else ""
        self.base_url = (base_url or default_base).rstrip("/")
        settings = get_settings()
        self.timeout_seconds = settings.PROVIDER_TIMEOUT_SECONDS
        self.max_retries = settings.PROVIDER_MAX_RETRIES

    def _model_label(self, model_id: str) -> str:
        spec = get_model_spec(self.provider_id, model_id)
        return spec.display_name if spec else model_id

    @abstractmethod
    def _build_request(self, req: ProviderRequest) -> tuple[str, Dict[str, str], Dict[str, Any]]:
        ...

    @abstractmethod
    def _parse_response(self, data: Dict[str, Any]) -> tuple[str, int, int]:
        ...

    async def generate(self, req: ProviderRequest) -> ProviderResponse:
        label = self._model_label(req.model_id)
        if not self.api_key:
            return ProviderResponse(
                provider_id=self.provider_id,
                model_id=req.model_id,
                model_label=label,
                status="unconfigured",
                error_code="missing_api_key",
                error_message=f"No API key configured for provider '{self.provider_id}'. Add one in Settings & Security.",
            )

        url, headers, payload = self._build_request(req)
        started = time.perf_counter()
        last_error_code = "provider_error"
        last_error_msg = "Request failed"

        async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
            for attempt in range(self.max_retries + 1):
                try:
                    resp = await client.post(url, headers=headers, json=payload)
                    elapsed_ms = int((time.perf_counter() - started) * 1000)

                    if resp.status_code == 200:
                        data = resp.json()
                        content, in_tok, out_tok = self._parse_response(data)
                        total_tok = in_tok + out_tok
                        cost, basis = estimate_cost_usd(self.provider_id, req.model_id, in_tok, out_tok)
                        return ProviderResponse(
                            provider_id=self.provider_id,
                            model_id=req.model_id,
                            model_label=label,
                            status="completed",
                            content=content,
                            latency_ms=elapsed_ms,
                            input_tokens=in_tok,
                            output_tokens=out_tok,
                            total_tokens=total_tok,
                            estimated_cost_usd=cost,
                            cost_basis=basis,
                        )

                    code, msg = _classify_http_error(resp.status_code, resp.text)
                    last_error_code, last_error_msg = code, msg

                    if resp.status_code in (429, 500, 502, 503, 504) and attempt < self.max_retries:
                        await asyncio.sleep(0.5 * (2 ** attempt))
                        continue

                    return ProviderResponse(
                        provider_id=self.provider_id,
                        model_id=req.model_id,
                        model_label=label,
                        status="failed",
                        error_code=code,
                        error_message=msg,
                        latency_ms=elapsed_ms,
                    )

                except httpx.TimeoutException:
                    elapsed_ms = int((time.perf_counter() - started) * 1000)
                    last_error_code = "timeout"
                    last_error_msg = f"Request timed out after {self.timeout_seconds:.0f}s."
                    if attempt < self.max_retries:
                        await asyncio.sleep(0.4 * (2 ** attempt))
                        continue
                    return ProviderResponse(
                        provider_id=self.provider_id,
                        model_id=req.model_id,
                        model_label=label,
                        status="timeout",
                        error_code=last_error_code,
                        error_message=last_error_msg,
                        latency_ms=elapsed_ms,
                    )
                except httpx.RequestError as exc:
                    elapsed_ms = int((time.perf_counter() - started) * 1000)
                    last_error_code = "network_error"
                    last_error_msg = f"Network error contacting {self.provider_id}: {type(exc).__name__}"
                    if attempt < self.max_retries:
                        await asyncio.sleep(0.4 * (2 ** attempt))
                        continue
                    return ProviderResponse(
                        provider_id=self.provider_id,
                        model_id=req.model_id,
                        model_label=label,
                        status="failed",
                        error_code=last_error_code,
                        error_message=last_error_msg,
                        latency_ms=elapsed_ms,
                    )
                except Exception as exc:  # pragma: no cover - safety net
                    elapsed_ms = int((time.perf_counter() - started) * 1000)
                    logger.exception("Unexpected provider adapter error (%s)", self.provider_id)
                    return ProviderResponse(
                        provider_id=self.provider_id,
                        model_id=req.model_id,
                        model_label=label,
                        status="failed",
                        error_code="parse_error",
                        error_message=f"Unexpected response error from {self.provider_id}: {type(exc).__name__}",
                        latency_ms=elapsed_ms,
                    )

        return ProviderResponse(
            provider_id=self.provider_id,
            model_id=req.model_id,
            model_label=label,
            status="failed",
            error_code=last_error_code,
            error_message=last_error_msg,
        )

    async def health_check(self) -> HealthCheckResult:
        if not self.api_key:
            return HealthCheckResult(
                provider_id=self.provider_id,
                status="unconfigured",
                message="No API key configured.",
            )
        url, headers = self._build_health_request()
        started = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=12.0) as client:
                resp = await client.get(url, headers=headers)
            latency_ms = int((time.perf_counter() - started) * 1000)
            if resp.status_code == 200:
                return HealthCheckResult(
                    provider_id=self.provider_id,
                    status="healthy",
                    message="Authenticated endpoint reachable.",
                    latency_ms=latency_ms,
                )
            _, msg = _classify_http_error(resp.status_code, resp.text)
            return HealthCheckResult(
                provider_id=self.provider_id,
                status="error",
                message=msg,
                latency_ms=latency_ms,
            )
        except httpx.TimeoutException:
            return HealthCheckResult(
                provider_id=self.provider_id,
                status="error",
                message="Health check timed out.",
            )
        except httpx.RequestError as exc:
            return HealthCheckResult(
                provider_id=self.provider_id,
                status="error",
                message=f"Network error during health check: {type(exc).__name__}",
            )

    def _build_health_request(self) -> tuple[str, Dict[str, str]]:
        return f"{self.base_url}/models", {"Authorization": f"Bearer {self.api_key}"}


class OpenAICompatibleAdapter(BaseProviderAdapter):
    """Adapter for OpenAI, DeepSeek, Mistral, Groq, and OpenRouter chat-completions APIs."""

    def __init__(self, provider_id: str, api_key: str, base_url: Optional[str] = None) -> None:
        self.provider_id = provider_id
        super().__init__(api_key=api_key, base_url=base_url)

    def _build_request(self, req: ProviderRequest) -> tuple[str, Dict[str, str], Dict[str, Any]]:
        messages = []
        if req.system_prompt.strip():
            messages.append({"role": "system", "content": req.system_prompt.strip()})
        messages.append({"role": "user", "content": req.prompt})

        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        if self.provider_id == "openrouter":
            headers["HTTP-Referer"] = "https://omnibrain.local"
            headers["X-Title"] = "OMNIBRAIN AI"

        payload: Dict[str, Any] = {
            "model": req.model_id,
            "messages": messages,
            "max_tokens": req.max_tokens,
        }
        # Reasoning models like o3-mini / deepseek-reasoner may disallow temperature
        is_reasoning = req.model_id.startswith("o1") or req.model_id.startswith("o3") or "reasoner" in req.model_id
        if not is_reasoning:
            payload["temperature"] = req.temperature
            if req.top_p is not None:
                payload["top_p"] = req.top_p

        return f"{self.base_url}/chat/completions", headers, payload

    def _parse_response(self, data: Dict[str, Any]) -> tuple[str, int, int]:
        choices = data.get("choices") or []
        content = ""
        if choices:
            msg = choices[0].get("message") or {}
            content = msg.get("content") or ""
            if isinstance(content, list):
                content = "".join(part.get("text", "") for part in content if isinstance(part, dict))
            if not str(content).strip() and msg.get("reasoning"):
                content = str(msg.get("reasoning"))
        usage = data.get("usage") or {}
        in_tok = int(usage.get("prompt_tokens") or 0)
        out_tok = int(usage.get("completion_tokens") or 0)
        return str(content), in_tok, out_tok


class AnthropicAdapter(BaseProviderAdapter):
    provider_id = "anthropic"

    def _build_request(self, req: ProviderRequest) -> tuple[str, Dict[str, str], Dict[str, Any]]:
        headers = {
            "x-api-key": self.api_key,
            "anthropic-version": "2023-06-01",
            "Content-Type": "application/json",
        }
        payload: Dict[str, Any] = {
            "model": req.model_id,
            "max_tokens": req.max_tokens,
            "temperature": req.temperature,
            "messages": [{"role": "user", "content": req.prompt}],
        }
        if req.system_prompt.strip():
            payload["system"] = req.system_prompt.strip()
        if req.top_p is not None:
            payload["top_p"] = req.top_p
        return f"{self.base_url}/messages", headers, payload

    def _parse_response(self, data: Dict[str, Any]) -> tuple[str, int, int]:
        blocks = data.get("content") or []
        texts = [b.get("text", "") for b in blocks if isinstance(b, dict) and b.get("type") == "text"]
        usage = data.get("usage") or {}
        in_tok = int(usage.get("input_tokens") or 0)
        out_tok = int(usage.get("output_tokens") or 0)
        return "\n".join(texts).strip(), in_tok, out_tok

    def _build_health_request(self) -> tuple[str, Dict[str, str]]:
        return (
            f"{self.base_url}/models",
            {"x-api-key": self.api_key, "anthropic-version": "2023-06-01"},
        )


class GeminiAdapter(BaseProviderAdapter):
    provider_id = "gemini"

    def _build_request(self, req: ProviderRequest) -> tuple[str, Dict[str, str], Dict[str, Any]]:
        headers = {
            "x-goog-api-key": self.api_key,
            "Content-Type": "application/json",
        }
        gen_config: Dict[str, Any] = {
            "temperature": req.temperature,
            "maxOutputTokens": req.max_tokens,
        }
        if req.top_p is not None:
            gen_config["topP"] = req.top_p
        payload: Dict[str, Any] = {
            "contents": [{"role": "user", "parts": [{"text": req.prompt}]}],
            "generationConfig": gen_config,
        }
        if req.system_prompt.strip():
            payload["systemInstruction"] = {"parts": [{"text": req.system_prompt.strip()}]}
        url = f"{self.base_url}/models/{req.model_id}:generateContent"
        return url, headers, payload

    def _parse_response(self, data: Dict[str, Any]) -> tuple[str, int, int]:
        candidates = data.get("candidates") or []
        text = ""
        if candidates:
            parts = (candidates[0].get("content") or {}).get("parts") or []
            text = "".join(p.get("text", "") for p in parts if isinstance(p, dict))
        usage = data.get("usageMetadata") or {}
        in_tok = int(usage.get("promptTokenCount") or 0)
        out_tok = int(usage.get("candidatesTokenCount") or 0)
        return text, in_tok, out_tok

    def _build_health_request(self) -> tuple[str, Dict[str, str]]:
        return f"{self.base_url}/models", {"x-goog-api-key": self.api_key}


class CohereAdapter(BaseProviderAdapter):
    provider_id = "cohere"

    def _build_request(self, req: ProviderRequest) -> tuple[str, Dict[str, str], Dict[str, Any]]:
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        messages = []
        if req.system_prompt.strip():
            messages.append({"role": "system", "content": req.system_prompt.strip()})
        messages.append({"role": "user", "content": req.prompt})
        payload: Dict[str, Any] = {
            "model": req.model_id,
            "messages": messages,
            "temperature": req.temperature,
            "max_tokens": req.max_tokens,
        }
        return f"{self.base_url}/chat", headers, payload

    def _parse_response(self, data: Dict[str, Any]) -> tuple[str, int, int]:
        msg = data.get("message") or {}
        blocks = msg.get("content") or []
        texts = [b.get("text", "") for b in blocks if isinstance(b, dict) and b.get("type") == "text"]
        tokens = ((data.get("usage") or {}).get("tokens")) or {}
        in_tok = int(tokens.get("input_tokens") or 0)
        out_tok = int(tokens.get("output_tokens") or 0)
        return "\n".join(texts).strip(), in_tok, out_tok

    def _build_health_request(self) -> tuple[str, Dict[str, str]]:
        return "https://api.cohere.com/v1/models", {"Authorization": f"Bearer {self.api_key}"}


def build_adapter(provider_id: str, api_key: str, base_url: Optional[str] = None) -> BaseProviderAdapter:
    pid = provider_id.lower()
    if pid == "anthropic":
        return AnthropicAdapter(api_key=api_key, base_url=base_url)
    if pid == "gemini":
        return GeminiAdapter(api_key=api_key, base_url=base_url)
    if pid == "cohere":
        return CohereAdapter(api_key=api_key, base_url=base_url)
    if pid in {"openai", "deepseek", "mistral", "groq", "openrouter"}:
        return OpenAICompatibleAdapter(provider_id=pid, api_key=api_key, base_url=base_url)
    raise ValueError(f"Unsupported provider: {provider_id}")
