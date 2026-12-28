from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.entities import (
    BenchmarkCase,
    BenchmarkDataset,
    BenchmarkExperiment,
    BenchmarkResult,
    User,
)
from app.providers.adapters import ProviderRequest
from app.providers.executor import execute_models_concurrently
from app.schemas.api import CreateDatasetRequest, RunBenchmarkRequest
from app.services.benchmark import parse_benchmark_dataset
from app.services.evaluation import evaluate_ground_truth

router = APIRouter(prefix="/benchmarks", tags=["Benchmark Laboratory"])


@router.get("/datasets")
def list_datasets(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(BenchmarkDataset)
        .filter(BenchmarkDataset.user_id == current_user.id)
        .order_by(BenchmarkDataset.created_at.desc())
        .all()
    )
    return {
        "items": [
            {
                "id": d.id,
                "name": d.name,
                "description": d.description,
                "domain": d.domain,
                "source_format": d.source_format,
                "case_count": d.case_count,
                "created_at": d.created_at.isoformat(),
            }
            for d in rows
        ]
    }


@router.post("/datasets", status_code=status.HTTP_201_CREATED)
def create_dataset(
    payload: CreateDatasetRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cases, errors = parse_benchmark_dataset(payload.raw_content, payload.source_format)
    if not cases:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"message": "Dataset validation failed.", "errors": errors},
        )
    if len(cases) > 200:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Maximum 200 cases per dataset upload.")

    ds = BenchmarkDataset(
        user_id=current_user.id,
        name=payload.name.strip(),
        description=payload.description.strip(),
        domain=payload.domain.strip().lower(),
        source_format=payload.source_format,
        case_count=len(cases),
    )
    db.add(ds)
    db.flush()
    for c in cases:
        db.add(
            BenchmarkCase(
                dataset_id=ds.id,
                prompt=c["prompt"],
                expected_answer=c["expected_answer"],
                evaluation_type=c["evaluation_type"],
                domain=c["domain"],
                extra_meta=c["extra_meta"],
            )
        )
    db.commit()
    db.refresh(ds)
    return {
        "id": ds.id,
        "name": ds.name,
        "domain": ds.domain,
        "case_count": ds.case_count,
        "warnings": errors,
        "created_at": ds.created_at.isoformat(),
    }


@router.get("/datasets/{dataset_id}")
def get_dataset(dataset_id: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ds = (
        db.query(BenchmarkDataset)
        .filter(BenchmarkDataset.id == dataset_id, BenchmarkDataset.user_id == current_user.id)
        .first()
    )
    if not ds:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dataset not found.")
    return {
        "id": ds.id,
        "name": ds.name,
        "description": ds.description,
        "domain": ds.domain,
        "source_format": ds.source_format,
        "case_count": ds.case_count,
        "created_at": ds.created_at.isoformat(),
        "cases": [
            {
                "id": c.id,
                "prompt": c.prompt,
                "expected_answer": c.expected_answer,
                "evaluation_type": c.evaluation_type,
                "domain": c.domain,
            }
            for c in ds.cases
        ],
    }


@router.delete("/datasets/{dataset_id}")
def delete_dataset(dataset_id: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ds = (
        db.query(BenchmarkDataset)
        .filter(BenchmarkDataset.id == dataset_id, BenchmarkDataset.user_id == current_user.id)
        .first()
    )
    if not ds:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dataset not found.")
    db.delete(ds)
    db.commit()
    return {"deleted": True}


@router.get("/experiments")
def list_experiments(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(BenchmarkExperiment)
        .filter(BenchmarkExperiment.user_id == current_user.id)
        .order_by(BenchmarkExperiment.created_at.desc())
        .limit(50)
        .all()
    )
    return {
        "items": [
            {
                "id": e.id,
                "dataset_id": e.dataset_id,
                "name": e.name,
                "status": e.status,
                "models_tested": e.models_tested,
                "config_snapshot": e.config_snapshot,
                "summary_by_model": e.summary_by_model,
                "created_at": e.created_at.isoformat(),
            }
            for e in rows
        ]
    }


@router.get("/experiments/{experiment_id}")
def get_experiment(experiment_id: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    exp = (
        db.query(BenchmarkExperiment)
        .filter(BenchmarkExperiment.id == experiment_id, BenchmarkExperiment.user_id == current_user.id)
        .first()
    )
    if not exp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Experiment not found.")
    case_map = {
        c.id: c
        for c in db.query(BenchmarkCase).filter(BenchmarkCase.dataset_id == exp.dataset_id).all()
    }
    return {
        "id": exp.id,
        "dataset_id": exp.dataset_id,
        "name": exp.name,
        "status": exp.status,
        "models_tested": exp.models_tested,
        "config_snapshot": exp.config_snapshot,
        "summary_by_model": exp.summary_by_model,
        "created_at": exp.created_at.isoformat(),
        "results": [
            {
                "id": r.id,
                "case_id": r.case_id,
                "prompt": case_map[r.case_id].prompt if r.case_id in case_map else "",
                "expected_answer": case_map[r.case_id].expected_answer if r.case_id in case_map else "",
                "provider_id": r.provider_id,
                "model_id": r.model_id,
                "status": r.status,
                "output": r.output,
                "error_message": r.error_message,
                "score": r.score,
                "passed": r.passed,
                "evaluation_method": r.evaluation_method,
                "latency_ms": r.latency_ms,
                "tokens": r.tokens,
                "estimated_cost_usd": r.estimated_cost_usd,
            }
            for r in exp.results
        ],
    }


@router.post("/experiments/run", status_code=status.HTTP_201_CREATED)
async def run_benchmark(
    payload: RunBenchmarkRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ds = (
        db.query(BenchmarkDataset)
        .filter(BenchmarkDataset.id == payload.dataset_id, BenchmarkDataset.user_id == current_user.id)
        .first()
    )
    if not ds:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dataset not found.")
    cases = db.query(BenchmarkCase).filter(BenchmarkCase.dataset_id == ds.id).all()
    if not cases:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Dataset has no cases.")

    exp = BenchmarkExperiment(
        user_id=current_user.id,
        dataset_id=ds.id,
        name=payload.name.strip(),
        status="running",
        models_tested=[m.model_dump() for m in payload.models],
        config_snapshot={
            "dataset_name": ds.name,
            "domain": ds.domain,
            "case_count": len(cases),
            "temperature": payload.temperature,
            "max_tokens": payload.max_tokens,
        },
        summary_by_model={},
    )
    db.add(exp)
    db.flush()

    rollup: dict = {}
    any_ok = False
    any_err = False

    # Cap per-case execution to keep interactive latency bounded
    for case in cases[:40]:
        reqs = [
            ProviderRequest(
                provider_id=m.provider_id,
                model_id=m.model_id,
                prompt=case.prompt,
                temperature=payload.temperature,
                max_tokens=payload.max_tokens,
            )
            for m in payload.models
        ]
        results = await execute_models_concurrently(db, current_user.id, reqs, feature="benchmark")
        for res in results:
            mkey = f"{res.provider_id}:{res.model_id}"
            agg = rollup.setdefault(
                mkey,
                {
                    "provider_id": res.provider_id,
                    "model_id": res.model_id,
                    "model_label": res.model_label,
                    "total_cases": 0,
                    "completed": 0,
                    "failed": 0,
                    "passed": 0,
                    "scores": [],
                    "latencies": [],
                    "total_tokens": 0,
                    "total_cost_usd": 0.0,
                    "cost_known": False,
                },
            )
            agg["total_cases"] += 1

            score = None
            passed = None
            ev_method = "none"
            if res.status == "completed":
                any_ok = True
                agg["completed"] += 1
                score, passed, ev_method, _ = evaluate_ground_truth(
                    res.content,
                    case.expected_answer,
                    evaluation_type=case.evaluation_type,
                )
                if ev_method != "no_ground_truth":
                    agg["scores"].append(score)
                    if passed:
                        agg["passed"] += 1
                if res.latency_ms is not None:
                    agg["latencies"].append(res.latency_ms)
                agg["total_tokens"] += res.total_tokens
                if res.estimated_cost_usd is not None:
                    agg["total_cost_usd"] += res.estimated_cost_usd
                    agg["cost_known"] = True
            else:
                any_err = True
                agg["failed"] += 1

            db.add(
                BenchmarkResult(
                    experiment_id=exp.id,
                    case_id=case.id,
                    provider_id=res.provider_id,
                    model_id=res.model_id,
                    status=res.status,
                    output=res.content,
                    error_message=res.error_message,
                    score=score,
                    passed=passed,
                    evaluation_method=ev_method,
                    latency_ms=res.latency_ms,
                    tokens=res.total_tokens,
                    estimated_cost_usd=res.estimated_cost_usd,
                )
            )

    summary = {}
    for mkey, agg in rollup.items():
        summary[mkey] = {
            "provider_id": agg["provider_id"],
            "model_id": agg["model_id"],
            "model_label": agg["model_label"],
            "total_cases": agg["total_cases"],
            "completed": agg["completed"],
            "failed": agg["failed"],
            "passed": agg["passed"],
            "avg_score": round(sum(agg["scores"]) / len(agg["scores"]), 1) if agg["scores"] else None,
            "pass_rate": round((agg["passed"] / len(agg["scores"])) * 100, 1) if agg["scores"] else None,
            "avg_latency_ms": round(sum(agg["latencies"]) / len(agg["latencies"])) if agg["latencies"] else None,
            "total_tokens": agg["total_tokens"],
            "total_cost_usd": round(agg["total_cost_usd"], 6) if agg["cost_known"] else None,
        }

    exp.summary_by_model = summary
    exp.status = "completed" if (any_ok and not any_err) else ("partial" if any_ok else "failed")
    db.commit()
    db.refresh(exp)
    return {
        "id": exp.id,
        "dataset_id": exp.dataset_id,
        "name": exp.name,
        "status": exp.status,
        "models_tested": exp.models_tested,
        "config_snapshot": exp.config_snapshot,
        "summary_by_model": exp.summary_by_model,
        "created_at": exp.created_at.isoformat(),
    }
