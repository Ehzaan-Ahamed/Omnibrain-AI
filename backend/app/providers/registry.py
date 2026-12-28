from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, List, Optional


@dataclass(frozen=True)
class ModelSpec:
    model_id: str
    provider_id: str
    display_name: str
    context_window: Optional[int]  # None if variable/unverified
    input_cost_per_1m: Optional[float]  # Reference USD per 1M input tokens; None if dynamic/unverified
    output_cost_per_1m: Optional[float]  # Reference USD per 1M output tokens; None if dynamic/unverified
    capabilities: List[str] = field(default_factory=list)
    recommended_tasks: List[str] = field(default_factory=list)
    pricing_note: str = "Reference list pricing; verify current rates with provider."


@dataclass(frozen=True)
class ProviderSpec:
    provider_id: str
    name: str
    description: str
    base_url: str
    docs_url: str
    env_var: str
    auth_style: str  # bearer | x-api-key | x-goog-api-key
    models: List[ModelSpec] = field(default_factory=list)


PROVIDER_REGISTRY: Dict[str, ProviderSpec] = {
    "openai": ProviderSpec(
        provider_id="openai",
        name="OpenAI",
        description="GPT and reasoning model family via OpenAI Chat Completions API.",
        base_url="https://api.openai.com/v1",
        docs_url="https://platform.openai.com/docs/api-reference/chat",
        env_var="OPENAI_API_KEY",
        auth_style="bearer",
        models=[
            ModelSpec(
                model_id="gpt-4o",
                provider_id="openai",
                display_name="GPT-4o",
                context_window=128000,
                input_cost_per_1m=2.50,
                output_cost_per_1m=10.00,
                capabilities=["chat", "reasoning", "coding", "vision", "structured_output"],
                recommended_tasks=["general", "coding", "research", "analysis"],
            ),
            ModelSpec(
                model_id="gpt-4o-mini",
                provider_id="openai",
                display_name="GPT-4o mini",
                context_window=128000,
                input_cost_per_1m=0.15,
                output_cost_per_1m=0.60,
                capabilities=["chat", "coding", "structured_output"],
                recommended_tasks=["summarization", "general", "extraction"],
            ),
            ModelSpec(
                model_id="gpt-4.1",
                provider_id="openai",
                display_name="GPT-4.1",
                context_window=1047576,
                input_cost_per_1m=2.00,
                output_cost_per_1m=8.00,
                capabilities=["chat", "reasoning", "coding", "long_context", "structured_output"],
                recommended_tasks=["coding", "research", "reasoning"],
            ),
            ModelSpec(
                model_id="o3-mini",
                provider_id="openai",
                display_name="o3-mini",
                context_window=200000,
                input_cost_per_1m=1.10,
                output_cost_per_1m=4.40,
                capabilities=["reasoning", "coding", "math"],
                recommended_tasks=["reasoning", "math", "coding"],
            ),
        ],
    ),
    "anthropic": ProviderSpec(
        provider_id="anthropic",
        name="Anthropic",
        description="Claude model family via Anthropic Messages API.",
        base_url="https://api.anthropic.com/v1",
        docs_url="https://docs.anthropic.com/en/api/messages",
        env_var="ANTHROPIC_API_KEY",
        auth_style="x-api-key",
        models=[
            ModelSpec(
                model_id="claude-3-7-sonnet-latest",
                provider_id="anthropic",
                display_name="Claude 3.7 Sonnet",
                context_window=200000,
                input_cost_per_1m=3.00,
                output_cost_per_1m=15.00,
                capabilities=["chat", "reasoning", "coding", "long_context", "analysis"],
                recommended_tasks=["coding", "reasoning", "research", "writing"],
            ),
            ModelSpec(
                model_id="claude-3-5-sonnet-latest",
                provider_id="anthropic",
                display_name="Claude 3.5 Sonnet",
                context_window=200000,
                input_cost_per_1m=3.00,
                output_cost_per_1m=15.00,
                capabilities=["chat", "coding", "reasoning", "analysis"],
                recommended_tasks=["coding", "analysis", "summarization"],
            ),
            ModelSpec(
                model_id="claude-3-5-haiku-latest",
                provider_id="anthropic",
                display_name="Claude 3.5 Haiku",
                context_window=200000,
                input_cost_per_1m=0.80,
                output_cost_per_1m=4.00,
                capabilities=["chat", "coding"],
                recommended_tasks=["summarization", "general", "extraction"],
            ),
        ],
    ),
    "gemini": ProviderSpec(
        provider_id="gemini",
        name="Google Gemini",
        description="Gemini generative models via Google AI Generative Language API.",
        base_url="https://generativelanguage.googleapis.com/v1beta",
        docs_url="https://ai.google.dev/api/generate-content",
        env_var="GEMINI_API_KEY",
        auth_style="x-goog-api-key",
        models=[
            ModelSpec(
                model_id="gemini-3-flash-preview",
                provider_id="gemini",
                display_name="Gemini 3 Flash Preview",
                context_window=1048576,
                input_cost_per_1m=None,
                output_cost_per_1m=None,
                capabilities=["chat", "reasoning", "coding", "long_context"],
                recommended_tasks=["general", "reasoning", "research", "coding"],
                pricing_note="Preview model; verify current pricing with Google AI.",
            ),
            ModelSpec(
                model_id="gemini-3.1-flash-lite",
                provider_id="gemini",
                display_name="Gemini 3.1 Flash Lite",
                context_window=1048576,
                input_cost_per_1m=None,
                output_cost_per_1m=None,
                capabilities=["chat", "coding", "low_latency", "long_context"],
                recommended_tasks=["general", "summarization", "coding", "research"],
                pricing_note="Verify current pricing with Google AI.",
            ),
            ModelSpec(
                model_id="gemini-flash-lite-latest",
                provider_id="gemini",
                display_name="Gemini Flash Lite (Latest)",
                context_window=1048576,
                input_cost_per_1m=None,
                output_cost_per_1m=None,
                capabilities=["chat", "low_latency", "long_context"],
                recommended_tasks=["summarization", "general", "extraction"],
                pricing_note="Rolling alias; verify current pricing with Google AI.",
            ),
        ],
    ),
    "deepseek": ProviderSpec(
        provider_id="deepseek",
        name="DeepSeek",
        description="DeepSeek Chat and Reasoner models via DeepSeek API.",
        base_url="https://api.deepseek.com",
        docs_url="https://api-docs.deepseek.com/",
        env_var="DEEPSEEK_API_KEY",
        auth_style="bearer",
        models=[
            ModelSpec(
                model_id="deepseek-chat",
                provider_id="deepseek",
                display_name="DeepSeek Chat (V3)",
                context_window=64000,
                input_cost_per_1m=0.27,
                output_cost_per_1m=1.10,
                capabilities=["chat", "coding", "analysis"],
                recommended_tasks=["coding", "general", "summarization"],
                pricing_note="Reference standard rate; cache-hit rates differ. Verify with DeepSeek.",
            ),
            ModelSpec(
                model_id="deepseek-reasoner",
                provider_id="deepseek",
                display_name="DeepSeek Reasoner (R1)",
                context_window=64000,
                input_cost_per_1m=0.55,
                output_cost_per_1m=2.19,
                capabilities=["reasoning", "math", "coding"],
                recommended_tasks=["reasoning", "math", "coding"],
            ),
        ],
    ),
    "mistral": ProviderSpec(
        provider_id="mistral",
        name="Mistral AI",
        description="Mistral flagship and efficient models via La Plateforme API.",
        base_url="https://api.mistral.ai/v1",
        docs_url="https://docs.mistral.ai/api/",
        env_var="MISTRAL_API_KEY",
        auth_style="bearer",
        models=[
            ModelSpec(
                model_id="mistral-large-latest",
                provider_id="mistral",
                display_name="Mistral Large",
                context_window=128000,
                input_cost_per_1m=2.00,
                output_cost_per_1m=6.00,
                capabilities=["chat", "reasoning", "coding", "multilingual"],
                recommended_tasks=["reasoning", "general", "research"],
            ),
            ModelSpec(
                model_id="mistral-small-latest",
                provider_id="mistral",
                display_name="Mistral Small",
                context_window=32000,
                input_cost_per_1m=0.10,
                output_cost_per_1m=0.30,
                capabilities=["chat", "coding", "multilingual"],
                recommended_tasks=["summarization", "general", "extraction"],
            ),
            ModelSpec(
                model_id="codestral-latest",
                provider_id="mistral",
                display_name="Codestral",
                context_window=256000,
                input_cost_per_1m=0.30,
                output_cost_per_1m=0.90,
                capabilities=["coding", "long_context"],
                recommended_tasks=["coding"],
            ),
        ],
    ),
    "cohere": ProviderSpec(
        provider_id="cohere",
        name="Cohere",
        description="Command enterprise models via Cohere Chat v2 API.",
        base_url="https://api.cohere.com/v2",
        docs_url="https://docs.cohere.com/reference/chat",
        env_var="COHERE_API_KEY",
        auth_style="bearer",
        models=[
            ModelSpec(
                model_id="command-a-03-2025",
                provider_id="cohere",
                display_name="Command A",
                context_window=256000,
                input_cost_per_1m=2.50,
                output_cost_per_1m=10.00,
                capabilities=["chat", "rag", "enterprise", "long_context"],
                recommended_tasks=["research", "summarization", "analysis"],
            ),
            ModelSpec(
                model_id="command-r-plus-08-2024",
                provider_id="cohere",
                display_name="Command R+",
                context_window=128000,
                input_cost_per_1m=2.50,
                output_cost_per_1m=10.00,
                capabilities=["chat", "rag", "citation"],
                recommended_tasks=["research", "summarization", "general"],
            ),
        ],
    ),
    "groq": ProviderSpec(
        provider_id="groq",
        name="Groq",
        description="Low-latency inference for open-weight models via Groq OpenAI-compatible API.",
        base_url="https://api.groq.com/openai/v1",
        docs_url="https://console.groq.com/docs/api-reference",
        env_var="GROQ_API_KEY",
        auth_style="bearer",
        models=[
            ModelSpec(
                model_id="openai/gpt-oss-120b",
                provider_id="groq",
                display_name="GPT-OSS 120B (Groq)",
                context_window=None,
                input_cost_per_1m=None,
                output_cost_per_1m=None,
                capabilities=["chat", "reasoning", "coding", "low_latency"],
                recommended_tasks=["reasoning", "coding", "research", "general"],
                pricing_note="Verify current Groq pricing/free-tier limits on console.groq.com.",
            ),
            ModelSpec(
                model_id="qwen/qwen3.8-27b",
                provider_id="groq",
                display_name="Qwen 3.8 27B (Groq)",
                context_window=None,
                input_cost_per_1m=None,
                output_cost_per_1m=None,
                capabilities=["chat", "coding", "low_latency"],
                recommended_tasks=["coding", "general", "summarization"],
                pricing_note="Verify current Groq pricing/free-tier limits on console.groq.com.",
            ),
            ModelSpec(
                model_id="openai/gpt-oss-20b",
                provider_id="groq",
                display_name="GPT-OSS 20B (Groq)",
                context_window=None,
                input_cost_per_1m=None,
                output_cost_per_1m=None,
                capabilities=["chat", "low_latency"],
                recommended_tasks=["general", "summarization", "extraction"],
                pricing_note="Verify current Groq pricing/free-tier limits on console.groq.com.",
            ),
        ],
    ),
    "openrouter": ProviderSpec(
        provider_id="openrouter",
        name="OpenRouter",
        description="Unified gateway to multiple open and commercial model providers.",
        base_url="https://openrouter.ai/api/v1",
        docs_url="https://openrouter.ai/docs/api-reference/overview",
        env_var="OPENROUTER_API_KEY",
        auth_style="bearer",
        models=[
            ModelSpec(
                model_id="nvidia/nemotron-3.5-lightning:free",
                provider_id="openrouter",
                display_name="Nemotron 3.5 Lightning (Free)",
                context_window=None,
                input_cost_per_1m=0.0,
                output_cost_per_1m=0.0,
                capabilities=["chat", "reasoning", "gateway"],
                recommended_tasks=["general", "reasoning", "summarization"],
                pricing_note="Free-tier route on OpenRouter; rate limits apply.",
            ),
            ModelSpec(
                model_id="google/gemma-4-31b-it:free",
                provider_id="openrouter",
                display_name="Gemma 4 31B IT (Free)",
                context_window=None,
                input_cost_per_1m=0.0,
                output_cost_per_1m=0.0,
                capabilities=["chat", "coding", "gateway"],
                recommended_tasks=["general", "coding"],
                pricing_note="Free-tier route on OpenRouter; upstream rate limits apply.",
            ),
            ModelSpec(
                model_id="openai/gpt-4o-mini",
                provider_id="openrouter",
                display_name="OpenRouter: GPT-4o mini (Paid)",
                context_window=None,
                input_cost_per_1m=None,
                output_cost_per_1m=None,
                capabilities=["chat", "gateway"],
                recommended_tasks=["general", "summarization"],
                pricing_note="Dynamic paid routing rates; verify live pricing directly on OpenRouter.",
            ),
        ],
    ),
}


def get_provider(provider_id: str) -> Optional[ProviderSpec]:
    return PROVIDER_REGISTRY.get(provider_id.lower())


def get_model_spec(provider_id: str, model_id: str) -> Optional[ModelSpec]:
    provider = get_provider(provider_id)
    if not provider:
        return None
    for m in provider.models:
        if m.model_id == model_id:
            return m
    return None


def estimate_cost_usd(
    provider_id: str,
    model_id: str,
    input_tokens: int,
    output_tokens: int,
) -> tuple[Optional[float], str]:
    spec = get_model_spec(provider_id, model_id)
    if not spec or spec.input_cost_per_1m is None or spec.output_cost_per_1m is None:
        return None, "unverified_pricing"
    cost = (input_tokens / 1_000_000.0) * spec.input_cost_per_1m + (
        output_tokens / 1_000_000.0
    ) * spec.output_cost_per_1m
    return round(cost, 6), "reference_estimate"


def list_all_models() -> List[ModelSpec]:
    items: List[ModelSpec] = []
    for p in PROVIDER_REGISTRY.values():
        items.extend(p.models)
    return items
