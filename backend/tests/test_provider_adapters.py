import pytest

from app.providers.adapters import (
    AnthropicAdapter,
    CohereAdapter,
    GeminiAdapter,
    OpenAICompatibleAdapter,
    ProviderRequest,
    build_adapter,
)


def test_openai_compatible_request_and_parsing():
    adapter = OpenAICompatibleAdapter("openai", api_key="sk-test")
    req = ProviderRequest("openai", "gpt-4o", "Hello", system_prompt="Be concise", temperature=0.3, max_tokens=200)
    url, headers, payload = adapter._build_request(req)
    assert url == "https://api.openai.com/v1/chat/completions"
    assert headers["Authorization"] == "Bearer sk-test"
    assert payload["temperature"] == 0.3
    assert payload["messages"][0]["role"] == "system"

    text, in_tok, out_tok = adapter._parse_response({
        "choices": [{"message": {"content": "Hi there"}}],
        "usage": {"prompt_tokens": 12, "completion_tokens": 4},
    })
    assert text == "Hi there" and in_tok == 12 and out_tok == 4


def test_reasoning_model_omits_temperature():
    adapter = build_adapter("openai", api_key="sk-test")
    req = ProviderRequest("openai", "o3-mini", "Prove sqrt(2) irrational", temperature=0.7, max_tokens=500)
    _, _, payload = adapter._build_request(req)
    assert "temperature" not in payload


def test_anthropic_adapter_format():
    adapter = AnthropicAdapter(api_key="ant-test")
    req = ProviderRequest("anthropic", "claude-3-7-sonnet-latest", "Hi", system_prompt="Sys", max_tokens=150)
    url, headers, payload = adapter._build_request(req)
    assert url == "https://api.anthropic.com/v1/messages"
    assert headers["x-api-key"] == "ant-test"
    assert headers["anthropic-version"] == "2023-06-01"
    assert payload["system"] == "Sys"

    text, i, o = adapter._parse_response({
        "content": [{"type": "text", "text": "Claude answer"}],
        "usage": {"input_tokens": 9, "output_tokens": 3},
    })
    assert text == "Claude answer" and i == 9 and o == 3


def test_gemini_adapter_format():
    adapter = GeminiAdapter(api_key="gem-test")
    req = ProviderRequest("gemini", "gemini-2.5-flash", "Explain TLS", system_prompt="Expert", max_tokens=300)
    url, headers, payload = adapter._build_request(req)
    assert url.endswith("/models/gemini-2.5-flash:generateContent")
    assert headers["x-goog-api-key"] == "gem-test"
    assert "systemInstruction" in payload

    text, i, o = adapter._parse_response({
        "candidates": [{"content": {"parts": [{"text": "TLS overview"}]}}],
        "usageMetadata": {"promptTokenCount": 7, "candidatesTokenCount": 5},
    })
    assert text == "TLS overview" and i == 7 and o == 5


def test_cohere_adapter_format():
    adapter = CohereAdapter(api_key="coh-test")
    req = ProviderRequest("cohere", "command-a-03-2025", "Summarize RAG", max_tokens=200)
    url, headers, _payload = adapter._build_request(req)
    assert url == "https://api.cohere.com/v2/chat"
    assert headers["Authorization"] == "Bearer coh-test"

    text, i, o = adapter._parse_response({
        "message": {"content": [{"type": "text", "text": "RAG summary"}]},
        "usage": {"tokens": {"input_tokens": 8, "output_tokens": 4}},
    })
    assert text == "RAG summary" and i == 8 and o == 4


@pytest.mark.asyncio
async def test_missing_key_returns_unconfigured_without_network():
    adapter = build_adapter("deepseek", api_key="")
    res = await adapter.generate(ProviderRequest("deepseek", "deepseek-chat", "Hi"))
    assert res.status == "unconfigured"
    assert res.error_code == "missing_api_key"
    assert res.content == ""
