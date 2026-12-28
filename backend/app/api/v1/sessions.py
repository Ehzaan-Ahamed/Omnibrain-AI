from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.entities import (
    ComparisonSession,
    ConsensusReport,
    EvaluationResult,
    ModelResponse,
    User,
)
from app.providers.adapters import ProviderRequest
from app.providers.executor import execute_models_concurrently
from app.schemas.api import (
    ConsensusGenerateRequest,
    ExecutePlaygroundRequest,
    HumanEvaluationRequest,
    RetryModelRequest,
)
from app.services.consensus import analyze_consensus, compute_response_comparison_insights
from app.services.evaluation import evaluate_response_heuristic

router = APIRouter(prefix="/sessions", tags=["Playground, Comparison & Consensus"])


def _serialize_session(session: ComparisonSession, include_details: bool = True) -> dict:
    data = {
        "id": session.id,
        "title": session.title,
        "prompt": session.prompt,
        "system_prompt": session.system_prompt,
        "task_category": session.task_category,
        "parameters": session.parameters,
        "selected_models": session.selected_models,
        "tags": session.tags,
        "created_at": session.created_at.isoformat(),
        "updated_at": session.updated_at.isoformat(),
        "response_count": len(session.responses),
        "completed_count": sum(1 for r in session.responses if r.status == "completed"),
        "failed_count": sum(1 for r in session.responses if r.status in {"failed", "timeout", "unconfigured"}),
        "total_tokens": sum(r.total_tokens for r in session.responses),
        "estimated_cost_usd": round(
            sum(r.estimated_cost_usd for r in session.responses if r.estimated_cost_usd is not None), 6
        ) if any(r.estimated_cost_usd is not None for r in session.responses) else None,
    }
    if include_details:
        evals_by_resp: dict = {}
        for ev in session.evaluations:
            evals_by_resp.setdefault(ev.response_id, []).append({
                "id": ev.id,
                "method": ev.method,
                "criteria_scores": ev.criteria_scores,
                "overall_score": ev.overall_score,
                "confidence": ev.confidence,
                "evidence": ev.evidence,
                "limitations": ev.limitations,
                "evaluator_model": ev.evaluator_model,
                "notes": ev.notes,
                "created_at": ev.created_at.isoformat(),
            })
        data["responses"] = [
            {
                "id": r.id,
                "provider_id": r.provider_id,
                "model_id": r.model_id,
                "model_label": r.model_label or r.model_id,
                "status": r.status,
                "content": r.content,
                "error_code": r.error_code,
                "error_message": r.error_message,
                "latency_ms": r.latency_ms,
                "input_tokens": r.input_tokens,
                "output_tokens": r.output_tokens,
                "total_tokens": r.total_tokens,
                "estimated_cost_usd": r.estimated_cost_usd,
                "cost_basis": r.cost_basis,
                "request_params": r.request_params,
                "evaluations": evals_by_resp.get(r.id, []),
                "created_at": r.created_at.isoformat(),
            }
            for r in session.responses
        ]
        if session.consensus_reports:
            latest = sorted(session.consensus_reports, key=lambda c: c.created_at, reverse=True)[0]
            data["consensus"] = {
                "id": latest.id,
                "synthesis_method": latest.synthesis_method,
                "synthesizer_model": latest.synthesizer_model,
                "synthesized_answer": latest.synthesized_answer,
                "confidence": latest.confidence,
                "limitations": latest.limitations,
                "claims": latest.claims,
                "agreements": latest.agreements,
                "disagreements": latest.disagreements,
                "unsupported_claims": latest.unsupported_claims,
                "model_count": latest.model_count,
                "created_at": latest.created_at.isoformat(),
            }
        else:
            data["consensus"] = None
    return data


def _get_owned_session(db: Session, user_id: str, session_id: str) -> ComparisonSession:
    sess = (
        db.query(ComparisonSession)
        .filter(ComparisonSession.id == session_id, ComparisonSession.user_id == user_id)
        .first()
    )
    if not sess:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Comparison session not found.")
    return sess


@router.get("")
def list_sessions(
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    task_category: str | None = Query(default=None),
    search: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(ComparisonSession).filter(ComparisonSession.user_id == current_user.id)
    if task_category and task_category != "all":
        q = q.filter(ComparisonSession.task_category == task_category)
    if search:
        like = f"%{search.strip()}%"
        q = q.filter((ComparisonSession.title.ilike(like)) | (ComparisonSession.prompt.ilike(like)))
    total = q.count()
    items = q.order_by(ComparisonSession.created_at.desc()).offset(offset).limit(limit).all()
    return {
        "total": total,
        "items": [_serialize_session(s, include_details=False) for s in items],
    }


@router.post("/execute", status_code=status.HTTP_201_CREATED)
async def execute_playground(
    payload: ExecutePlaygroundRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    title = (payload.title or "").strip() or (payload.prompt.strip()[:72] + ("..." if len(payload.prompt.strip()) > 72 else ""))
    params = {
        "temperature": payload.temperature,
        "max_tokens": payload.max_tokens,
        "top_p": payload.top_p,
    }
    session = ComparisonSession(
        user_id=current_user.id,
        organization_id=current_user.organization_id,
        title=title,
        prompt=payload.prompt,
        system_prompt=payload.system_prompt,
        task_category=payload.task_category,
        parameters=params,
        selected_models=[m.model_dump() for m in payload.models],
        tags=payload.tags,
        is_saved=payload.save_session,
    )
    db.add(session)
    db.flush()

    reqs = [
        ProviderRequest(
            provider_id=m.provider_id,
            model_id=m.model_id,
            prompt=payload.prompt,
            system_prompt=payload.system_prompt,
            temperature=payload.temperature,
            max_tokens=payload.max_tokens,
            top_p=payload.top_p,
        )
        for m in payload.models
    ]

    results = await execute_models_concurrently(db, current_user.id, reqs, feature="playground")
    saved_responses = []
    for res in results:
        row = ModelResponse(
            session_id=session.id,
            provider_id=res.provider_id,
            model_id=res.model_id,
            model_label=res.model_label,
            status=res.status,
            content=res.content,
            error_code=res.error_code,
            error_message=res.error_message,
            latency_ms=res.latency_ms,
            input_tokens=res.input_tokens,
            output_tokens=res.output_tokens,
            total_tokens=res.total_tokens,
            estimated_cost_usd=res.estimated_cost_usd,
            cost_basis=res.cost_basis,
            request_params=params,
        )
        db.add(row)
        db.flush()
        saved_responses.append(row)

        if res.status == "completed" and res.content.strip():
            ev = evaluate_response_heuristic(payload.prompt, res.content, task_category=payload.task_category)
            db.add(
                EvaluationResult(
                    session_id=session.id,
                    response_id=row.id,
                    method=ev["method"],
                    criteria_scores=ev["criteria_scores"],
                    overall_score=ev["overall_score"],
                    confidence=ev["confidence"],
                    evidence=ev["evidence"],
                    limitations=ev["limitations"],
                )
            )

    completed_dicts = [
        {
            "response_id": r.id,
            "provider_id": r.provider_id,
            "model_id": r.model_id,
            "model_label": r.model_label,
            "content": r.content,
        }
        for r in saved_responses
        if r.status == "completed" and r.content.strip()
    ]
    if completed_dicts:
        cons = analyze_consensus(completed_dicts)
        db.add(
            ConsensusReport(
                session_id=session.id,
                synthesis_method=cons["synthesis_method"],
                synthesizer_model=cons["synthesizer_model"],
                synthesized_answer=cons["synthesized_answer"],
                confidence=cons["confidence"],
                limitations=cons["limitations"],
                claims=cons["claims"],
                agreements=cons["agreements"],
                disagreements=cons["disagreements"],
                unsupported_claims=cons["unsupported_claims"],
                model_count=cons["model_count"],
            )
        )

    db.commit()
    db.refresh(session)
    return _serialize_session(session, include_details=True)


@router.get("/{session_id}")
def get_session(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sess = _get_owned_session(db, current_user.id, session_id)
    data = _serialize_session(sess, include_details=True)
    completed = [
        {
            "response_id": r.id,
            "provider_id": r.provider_id,
            "model_id": r.model_id,
            "model_label": r.model_label or r.model_id,
            "content": r.content,
        }
        for r in sess.responses
        if r.status == "completed" and r.content.strip()
    ]
    data["comparison_insights"] = compute_response_comparison_insights(completed)
    return data


@router.delete("/{session_id}")
def delete_session(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sess = _get_owned_session(db, current_user.id, session_id)
    db.delete(sess)
    db.commit()
    return {"deleted": True, "id": session_id}


@router.post("/{session_id}/retry")
async def retry_model_response(
    session_id: str,
    payload: RetryModelRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sess = _get_owned_session(db, current_user.id, session_id)
    resp = (
        db.query(ModelResponse)
        .filter(ModelResponse.id == payload.response_id, ModelResponse.session_id == sess.id)
        .first()
    )
    if not resp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Model response not found.")

    params = resp.request_params or sess.parameters or {}
    req = ProviderRequest(
        provider_id=resp.provider_id,
        model_id=resp.model_id,
        prompt=sess.prompt,
        system_prompt=sess.system_prompt,
        temperature=float(params.get("temperature", 0.2)),
        max_tokens=int(params.get("max_tokens", 1024)),
        top_p=params.get("top_p"),
    )
    results = await execute_models_concurrently(db, current_user.id, [req], feature="playground")
    res = results[0]
    resp.status = res.status
    resp.content = res.content
    resp.error_code = res.error_code
    resp.error_message = res.error_message
    resp.latency_ms = res.latency_ms
    resp.input_tokens = res.input_tokens
    resp.output_tokens = res.output_tokens
    resp.total_tokens = res.total_tokens
    resp.estimated_cost_usd = res.estimated_cost_usd
    resp.cost_basis = res.cost_basis

    if res.status == "completed" and res.content.strip():
        ev = evaluate_response_heuristic(sess.prompt, res.content, task_category=sess.task_category)
        db.add(
            EvaluationResult(
                session_id=sess.id,
                response_id=resp.id,
                method=ev["method"],
                criteria_scores=ev["criteria_scores"],
                overall_score=ev["overall_score"],
                confidence=ev["confidence"],
                evidence=ev["evidence"],
                limitations=ev["limitations"],
            )
        )
    db.commit()
    db.refresh(sess)
    return _serialize_session(sess, include_details=True)


@router.post("/{session_id}/evaluate/human")
def add_human_evaluation(
    session_id: str,
    payload: HumanEvaluationRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sess = _get_owned_session(db, current_user.id, session_id)
    resp = (
        db.query(ModelResponse)
        .filter(ModelResponse.id == payload.response_id, ModelResponse.session_id == sess.id)
        .first()
    )
    if not resp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Response not found.")

    vals = [v for v in payload.criteria_scores.values() if isinstance(v, (int, float))]
    overall = payload.overall_score if payload.overall_score is not None else (round(sum(vals) / len(vals), 1) if vals else None)
    ev = EvaluationResult(
        session_id=sess.id,
        response_id=resp.id,
        method="human",
        criteria_scores=payload.criteria_scores,
        overall_score=overall,
        confidence=0.85,
        evidence=["Human reviewer assessment recorded."],
        limitations="Subjective human rating; inter-annotator variance may apply.",
        notes=payload.notes,
    )
    db.add(ev)
    db.commit()
    db.refresh(ev)
    return {
        "id": ev.id,
        "method": ev.method,
        "criteria_scores": ev.criteria_scores,
        "overall_score": ev.overall_score,
        "notes": ev.notes,
        "created_at": ev.created_at.isoformat(),
    }


@router.post("/{session_id}/consensus")
async def generate_consensus(
    session_id: str,
    payload: ConsensusGenerateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sess = _get_owned_session(db, current_user.id, session_id)
    completed = [
        {
            "response_id": r.id,
            "provider_id": r.provider_id,
            "model_id": r.model_id,
            "model_label": r.model_label or r.model_id,
            "content": r.content,
        }
        for r in sess.responses
        if r.status == "completed" and r.content.strip()
    ]
    if not completed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No completed model responses exist in this session to synthesize.",
        )

    cons = analyze_consensus(completed)

    # Optional LLM-assisted synthesis when user chooses a configured synthesizer model
    if payload.synthesizer:
        joined = "\n\n".join(
            f"### {r['model_label']} ({r['provider_id']}/{r['model_id']})\n{r['content']}"
            for r in completed
        )
        synth_prompt = (
            "You are an impartial research synthesis analyst.\n"
            f"Original question:\n{sess.prompt}\n\n"
            f"Model responses:\n{joined}\n\n"
            "Produce a disciplined evidence-based synthesis that:\n"
            "1. Summarizes points of agreement (noting majority agreement does NOT guarantee truth).\n"
            "2. Explicitly preserves meaningful disagreements and opposing positions.\n"
            "3. Flags unsupported or uncited claims.\n"
            "4. States clear confidence limits and verification steps."
        )
        req = ProviderRequest(
            provider_id=payload.synthesizer.provider_id,
            model_id=payload.synthesizer.model_id,
            prompt=synth_prompt,
            temperature=0.1,
            max_tokens=1200,
        )
        res = (await execute_models_concurrently(db, current_user.id, [req], feature="consensus"))[0]
        if res.status == "completed" and res.content.strip():
            cons["synthesis_method"] = "llm_assisted_consensus"
            cons["synthesizer_model"] = f"{res.provider_id}/{res.model_id}"
            cons["synthesized_answer"] = res.content
            cons["limitations"] = (
                "Synthesized by an LLM evaluator alongside structural claim extraction. "
                "Synthesizer models can introduce bias toward fluent responses; inspect the claim ledger and raw model outputs."
            )
        else:
            cons["limitations"] += (
                f" Requested synthesizer ({payload.synthesizer.provider_id}/{payload.synthesizer.model_id}) "
                f"was unavailable ({res.error_message or res.status}); fell back to structural synthesis."
            )

    report = ConsensusReport(
        session_id=sess.id,
        synthesis_method=cons["synthesis_method"],
        synthesizer_model=cons["synthesizer_model"],
        synthesized_answer=cons["synthesized_answer"],
        confidence=cons["confidence"],
        limitations=cons["limitations"],
        claims=cons["claims"],
        agreements=cons["agreements"],
        disagreements=cons["disagreements"],
        unsupported_claims=cons["unsupported_claims"],
        model_count=cons["model_count"],
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return {
        "id": report.id,
        "session_id": report.session_id,
        "synthesis_method": report.synthesis_method,
        "synthesizer_model": report.synthesizer_model,
        "synthesized_answer": report.synthesized_answer,
        "confidence": report.confidence,
        "limitations": report.limitations,
        "claims": report.claims,
        "agreements": report.agreements,
        "disagreements": report.disagreements,
        "unsupported_claims": report.unsupported_claims,
        "model_count": report.model_count,
        "created_at": report.created_at.isoformat(),
    }
