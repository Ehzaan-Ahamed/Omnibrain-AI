from unittest.mock import AsyncMock, patch

from app.providers.adapters import ProviderResponse
from app.services.benchmark import parse_benchmark_dataset
from app.services.consensus import analyze_consensus
from app.services.evaluation import evaluate_ground_truth, evaluate_response_heuristic
from tests.conftest import auth_headers, register_user


def test_deterministic_evaluations():
    score, ok, method, _ = evaluate_ground_truth("42", "42", "exact")
    assert ok is True and score == 100.0 and method == "deterministic_exact"

    score, ok, _, _ = evaluate_ground_truth("The answer is approximately 3.14159.", "3.1416", "numeric")
    assert ok is True and score == 100.0

    score, ok, _, _ = evaluate_ground_truth('```json\n{"status":"ok","code":200}\n```', '{"status":"ok","code":200}', "json_schema")
    assert ok is True and score == 100.0

    score, ok, _, _ = evaluate_ground_truth("not json at all", '{"a":1}', "json_schema")
    assert ok is False and score == 0.0

    ev = evaluate_response_heuristic("List steps to validate JSON", "1. Parse input.\n2. Verify keys.\n3. Return status.", "general")
    assert ev["criteria_scores"]["factual_correctness"] is None
    assert 0 < ev["confidence"] < 0.7


def test_consensus_preserves_disagreements_and_flags_uncited():
    responses = [
        {
            "response_id": "r1",
            "provider_id": "openai",
            "model_id": "gpt-4o",
            "model_label": "GPT-4o",
            "content": "PostgreSQL supports row-level security natively for multi-tenant isolation. Migration fan-out does become slower beyond 5000 schemas.",
        },
        {
            "response_id": "r2",
            "provider_id": "anthropic",
            "model_id": "claude",
            "model_label": "Claude",
            "content": "PostgreSQL supports row-level security natively for multi-tenant isolation. Migration fan-out does not become slower beyond 500 schemas according to internal tests.",
        },
    ]
    report = analyze_consensus(responses)
    assert report["model_count"] == 2
    assert len(report["agreements"]) >= 1
    assert len(report["disagreements"]) >= 1
    assert report["confidence"] < 0.9
    assert "does **not** guarantee factual correctness" in report["synthesized_answer"]


def test_dataset_parser_csv_and_json():
    csv_raw = "prompt,expected_answer,evaluation_type,domain\n2+2=?,4,numeric,math\nCapital of France?,Paris,contains,general"
    cases, errs = parse_benchmark_dataset(csv_raw, "csv")
    assert len(cases) == 2 and not errs

    json_raw = '[{"prompt":"Return ok","expected_answer":"ok","evaluation_type":"contains"}]'
    jcases, jerrs = parse_benchmark_dataset(json_raw, "json")
    assert len(jcases) == 1 and not jerrs

    bad, berrs = parse_benchmark_dataset("{bad json", "json")
    assert not bad and berrs


def test_concurrent_playground_partial_failure_and_consensus(client):
    reg = register_user(client, email="lab@omnibrain.dev")
    hdr = auth_headers(reg["access_token"])

    mocked = [
        ProviderResponse(
            provider_id="openai",
            model_id="gpt-4o",
            model_label="GPT-4o",
            status="completed",
            content="Database indexing speeds up read queries significantly. Always index foreign key columns used in joins.",
            latency_ms=420,
            input_tokens=40,
            output_tokens=60,
            total_tokens=100,
            estimated_cost_usd=0.0007,
            cost_basis="reference_estimate",
        ),
        ProviderResponse(
            provider_id="anthropic",
            model_id="claude-3-5-sonnet-latest",
            model_label="Claude 3.5 Sonnet",
            status="failed",
            error_code="rate_limited",
            error_message="HTTP 429 rate limited",
            latency_ms=210,
        ),
    ]

    with patch("app.api.v1.sessions.execute_models_concurrently", new=AsyncMock(return_value=mocked)):
        resp = client.post(
            "/api/v1/sessions/execute",
            headers=hdr,
            json={
                "prompt": "How does database indexing affect reads and joins?",
                "task_category": "coding",
                "models": [
                    {"provider_id": "openai", "model_id": "gpt-4o"},
                    {"provider_id": "anthropic", "model_id": "claude-3-5-sonnet-latest"},
                ],
            },
        )
    assert resp.status_code == 201
    data = resp.json()
    assert data["completed_count"] == 1
    assert data["failed_count"] == 1
    assert data["consensus"] is not None

    # Human evaluation attaches cleanly
    ok_id = next(r["id"] for r in data["responses"] if r["status"] == "completed")
    he = client.post(
        f"/api/v1/sessions/{data['id']}/evaluate/human",
        headers=hdr,
        json={"response_id": ok_id, "criteria_scores": {"clarity": 90}, "overall_score": 90, "notes": "Concise"},
    )
    assert he.status_code == 200


def test_benchmark_research_router_api_key_flow(client):
    reg = register_user(client, email="bench@omnibrain.dev")
    hdr = auth_headers(reg["access_token"])

    # Create dataset
    ds = client.post(
        "/api/v1/benchmarks/datasets",
        headers=hdr,
        json={
            "name": "Math Sanity",
            "domain": "math",
            "source_format": "json",
            "raw_content": '[{"prompt":"Compute 15 * 4","expected_answer":"60","evaluation_type":"numeric","domain":"math"}]',
        },
    )
    assert ds.status_code == 201
    ds_id = ds.json()["id"]

    mock_bench = [
        ProviderResponse(
            provider_id="openai",
            model_id="gpt-4o-mini",
            model_label="GPT-4o mini",
            status="completed",
            content="The product is 60.",
            latency_ms=190,
            input_tokens=20,
            output_tokens=10,
            total_tokens=30,
            estimated_cost_usd=0.00001,
            cost_basis="reference_estimate",
        )
    ]
    with patch("app.api.v1.benchmarks.execute_models_concurrently", new=AsyncMock(return_value=mock_bench)):
        exp = client.post(
            "/api/v1/benchmarks/experiments/run",
            headers=hdr,
            json={"name": "Sanity Run", "dataset_id": ds_id, "models": [{"provider_id": "openai", "model_id": "gpt-4o-mini"}]},
        )
    assert exp.status_code == 201
    assert exp.json()["summary_by_model"]["openai:gpt-4o-mini"]["avg_score"] == 100.0

    # Intelligent Router picks up real benchmark history
    route = client.post("/api/v1/router/recommend", headers=hdr, json={"task_category": "math", "priority": "quality"})
    assert route.status_code == 200
    assert route.json()["has_benchmark_data"] is True

    # Research workflow
    rp = client.post("/api/v1/research", headers=hdr, json={"title": "RAG Study", "question": "Does retrieval improve grounding?"})
    pid = rp.json()["id"]
    client.post(
        f"/api/v1/research/{pid}/sources",
        headers=hdr,
        json={"title": "Paper A", "url": "https://example.org/paper", "excerpt": "Retrieval grounding reduces unsupported hallucinations in enterprise QA."},
    )
    clm = client.post(
        f"/api/v1/research/{pid}/claims",
        headers=hdr,
        json={"claim_text": "Retrieval grounding reduces unsupported hallucinations.", "origin": "model_generated", "origin_model": "test"},
    )
    assert clm.status_code == 201
    assert clm.json()["claims"][0]["support_status"] in {"supported", "partially_supported"}

    # Export markdown
    exp_md = client.get(f"/api/v1/research/{pid}/export", headers=hdr)
    assert exp_md.status_code == 200 and "Retrieved / User-Provided Sources" in exp_md.json()["markdown"]

    # Developer API key authentication works
    ak = client.post("/api/v1/developer/keys", headers=hdr, json={"name": "CI Key"})
    assert ak.status_code == 201
    raw_key = ak.json()["api_key"]
    me_via_key = client.get("/api/v1/auth/me", headers=auth_headers(raw_key))
    assert me_via_key.status_code == 200

    # Dashboard + Usage + Audit endpoints return live DB records
    assert client.get("/api/v1/dashboard/overview", headers=hdr).status_code == 200
    assert client.get("/api/v1/usage/summary", headers=hdr).status_code == 200
    assert client.get("/api/v1/settings/audit", headers=hdr).status_code == 200
    assert client.get("/api/v1/settings/export", headers=hdr).status_code == 200
