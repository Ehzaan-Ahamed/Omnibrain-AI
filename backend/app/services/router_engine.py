from __future__ import annotations

from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.entities import BenchmarkExperiment, ProviderCredential
from app.providers.executor import resolve_provider_credential
from app.providers.registry import list_all_models


def recommend_models(
    db: Session,
    user_id: str,
    *,
    task_category: str = "general",
    priority: str = "balanced",  # quality | cost | latency | balanced
    max_cost_per_1m_output: Optional[float] = None,
    min_context_window: Optional[int] = None,
    require_configured: bool = False,
) -> Dict[str, Any]:
    """
    Transparent rule- + real-benchmark-based model recommendation engine.
    Never fabricates benchmark accuracy or availability.
    """
    # Aggregate REAL historical benchmark results for this user
    experiments = (
        db.query(BenchmarkExperiment)
        .filter(BenchmarkExperiment.user_id == user_id)
        .all()
    )
    bench_stats: Dict[str, Dict[str, Any]] = {}
    for exp in experiments:
        for key, stats in (exp.summary_by_model or {}).items():
            rec = bench_stats.setdefault(key, {"runs": 0, "scores": [], "latencies": []})
            rec["runs"] += 1
            if stats.get("avg_score") is not None:
                rec["scores"].append(float(stats["avg_score"]))
            if stats.get("avg_latency_ms") is not None:
                rec["latencies"].append(float(stats["avg_latency_ms"]))

    # Determine configured status per provider
    provider_status: Dict[str, str] = {}
    for spec in list_all_models():
        if spec.provider_id not in provider_status:
            key, _base, src = resolve_provider_credential(db, user_id, spec.provider_id)
            provider_status[spec.provider_id] = src if key else "unconfigured"

    candidates: List[Dict[str, Any]] = []
    for spec in list_all_models():
        cfg_source = provider_status.get(spec.provider_id, "unconfigured")
        is_configured = cfg_source != "unconfigured"
        if require_configured and not is_configured:
            continue
        if max_cost_per_1m_output is not None and spec.output_cost_per_1m is not None:
            if spec.output_cost_per_1m > max_cost_per_1m_output:
                continue
        if min_context_window is not None and spec.context_window is not None:
            if spec.context_window < min_context_window:
                continue

        reasons: List[str] = []
        score = 50.0

        # Task alignment
        task_match = task_category.lower() in [t.lower() for t in spec.recommended_tasks]
        if task_match:
            score += 18.0
            reasons.append(f"Listed suitability for '{task_category}' workflows.")
        else:
            reasons.append(f"General capability match; not specifically tagged for '{task_category}'.")

        # Real benchmark evidence (if present)
        bkey = f"{spec.provider_id}:{spec.model_id}"
        b = bench_stats.get(bkey)
        avg_bench_score: Optional[float] = None
        avg_bench_latency: Optional[float] = None
        if b and b["scores"]:
            avg_bench_score = round(sum(b["scores"]) / len(b["scores"]), 1)
            weight = 0.35 if priority in {"quality", "balanced"} else 0.15
            score += (avg_bench_score - 50.0) * weight
            reasons.append(f"Real workspace benchmark average: {avg_bench_score}% across {b['runs']} run(s).")
        else:
            reasons.append("No workspace benchmark runs recorded yet for this model.")

        if b and b["latencies"]:
            avg_bench_latency = round(sum(b["latencies"]) / len(b["latencies"]), 0)
            if priority == "latency":
                score += max(0.0, 22.0 - (avg_bench_latency / 250.0))
                reasons.append(f"Measured average latency: {int(avg_bench_latency)} ms.")

        # Pricing signal (reference metadata only)
        if spec.output_cost_per_1m is not None:
            if priority == "cost":
                score += max(-10.0, 28.0 - (spec.output_cost_per_1m * 2.0))
                reasons.append(f"Reference output rate: ${spec.output_cost_per_1m:.2f}/1M tokens.")
            elif priority == "balanced":
                score += max(-4.0, 8.0 - (spec.output_cost_per_1m * 0.5))
        else:
            reasons.append("Reference pricing unverified/dynamic (excluded from cost scoring).")

        # Low-latency tag when no measured latency exists
        if priority == "latency" and avg_bench_latency is None and "low_latency" in spec.capabilities:
            score += 16.0
            reasons.append("Provider documents low-latency inference profile.")

        # Provider availability bonus
        if is_configured:
            score += 10.0
            reasons.append(f"API credentials configured ({cfg_source} key).")
        else:
            reasons.append("Missing API credentials — configure in Settings before executing.")

        candidates.append({
            "provider_id": spec.provider_id,
            "model_id": spec.model_id,
            "display_name": spec.display_name,
            "configured": is_configured,
            "credential_source": cfg_source,
            "context_window": spec.context_window,
            "input_cost_per_1m": spec.input_cost_per_1m,
            "output_cost_per_1m": spec.output_cost_per_1m,
            "capabilities": spec.capabilities,
            "recommended_tasks": spec.recommended_tasks,
            "benchmark_avg_score": avg_bench_score,
            "benchmark_avg_latency_ms": avg_bench_latency,
            "benchmark_runs": b["runs"] if b else 0,
            "routing_score": round(score, 1),
            "reasons": reasons,
        })

    candidates.sort(key=lambda c: (c["configured"], c["routing_score"]), reverse=True)
    return {
        "task_category": task_category,
        "priority": priority,
        "has_benchmark_data": bool(bench_stats),
        "methodology_note": (
            "Recommendations combine verified provider catalog metadata, credential availability, "
            "and your workspace's actual benchmark runs. Models without benchmark history are explicitly flagged "
            "rather than assigned fabricated scores."
        ),
        "recommendations": candidates,
    }
