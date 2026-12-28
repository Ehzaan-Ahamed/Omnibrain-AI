from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.entities import ResearchClaim, ResearchProject, ResearchSource, User
from app.providers.adapters import ProviderRequest
from app.providers.executor import execute_models_concurrently
from app.schemas.api import (
    AddResearchClaimRequest,
    AddResearchSourceRequest,
    CreateResearchProjectRequest,
    RouterQueryRequest,
    RunResearchSessionRequest,
)
from app.services.consensus import split_claims
from app.services.research import verify_claim_against_sources
from app.services.router_engine import recommend_models

router = APIRouter(tags=["Router & Research"])


@router.post("/router/recommend")
def router_recommend(
    payload: RouterQueryRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return recommend_models(
        db,
        current_user.id,
        task_category=payload.task_category,
        priority=payload.priority,
        max_cost_per_1m_output=payload.max_cost_per_1m_output,
        min_context_window=payload.min_context_window,
        require_configured=payload.require_configured,
    )


def _serialize_project(p: ResearchProject, details: bool = True) -> dict:
    data = {
        "id": p.id,
        "title": p.title,
        "question": p.question,
        "summary_markdown": p.summary_markdown,
        "summary_origin": p.summary_origin,
        "status": p.status,
        "source_count": len(p.sources),
        "claim_count": len(p.claims),
        "created_at": p.created_at.isoformat(),
        "updated_at": p.updated_at.isoformat(),
    }
    if details:
        data["sources"] = [
            {
                "id": s.id,
                "title": s.title,
                "url": s.url,
                "excerpt": s.excerpt,
                "source_type": s.source_type,
                "created_at": s.created_at.isoformat(),
            }
            for s in p.sources
        ]
        data["claims"] = [
            {
                "id": c.id,
                "claim_text": c.claim_text,
                "origin": c.origin,
                "origin_model": c.origin_model,
                "support_status": c.support_status,
                "evidence_notes": c.evidence_notes,
                "matched_source_ids": c.matched_source_ids,
                "confidence": c.confidence,
                "created_at": c.created_at.isoformat(),
            }
            for c in p.claims
        ]
    return data


def _owned_project(db: Session, user_id: str, project_id: str) -> ResearchProject:
    proj = (
        db.query(ResearchProject)
        .filter(ResearchProject.id == project_id, ResearchProject.user_id == user_id)
        .first()
    )
    if not proj:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Research project not found.")
    return proj


@router.get("/research")
def list_research(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(ResearchProject)
        .filter(ResearchProject.user_id == current_user.id)
        .order_by(ResearchProject.updated_at.desc())
        .all()
    )
    return {"items": [_serialize_project(p, details=False) for p in rows]}


@router.post("/research", status_code=status.HTTP_201_CREATED)
def create_research(
    payload: CreateResearchProjectRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    proj = ResearchProject(user_id=current_user.id, title=payload.title.strip(), question=payload.question.strip())
    db.add(proj)
    db.commit()
    db.refresh(proj)
    return _serialize_project(proj, details=True)


@router.get("/research/{project_id}")
def get_research(project_id: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _serialize_project(_owned_project(db, current_user.id, project_id), details=True)


@router.delete("/research/{project_id}")
def delete_research(project_id: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    proj = _owned_project(db, current_user.id, project_id)
    db.delete(proj)
    db.commit()
    return {"deleted": True}


@router.post("/research/{project_id}/sources", status_code=status.HTTP_201_CREATED)
def add_source(
    project_id: str,
    payload: AddResearchSourceRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    proj = _owned_project(db, current_user.id, project_id)
    src = ResearchSource(
        project_id=proj.id,
        title=payload.title.strip(),
        url=payload.url.strip(),
        excerpt=payload.excerpt.strip(),
        source_type=payload.source_type,
    )
    db.add(src)
    db.flush()

    # Re-verify existing claims against updated source pool
    all_sources = [{"id": s.id, "title": s.title, "excerpt": s.excerpt} for s in proj.sources] + [
        {"id": src.id, "title": src.title, "excerpt": src.excerpt}
    ]
    for clm in proj.claims:
        res = verify_claim_against_sources(clm.claim_text, all_sources)
        clm.support_status = res["support_status"]
        clm.matched_source_ids = res["matched_source_ids"]
        clm.confidence = res["confidence"]
        clm.evidence_notes = res["evidence_notes"]

    db.commit()
    db.refresh(proj)
    return _serialize_project(proj, details=True)


@router.post("/research/{project_id}/claims", status_code=status.HTTP_201_CREATED)
def add_claim(
    project_id: str,
    payload: AddResearchClaimRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    proj = _owned_project(db, current_user.id, project_id)
    src_dicts = [{"id": s.id, "title": s.title, "excerpt": s.excerpt} for s in proj.sources]
    ver = verify_claim_against_sources(payload.claim_text, src_dicts)
    clm = ResearchClaim(
        project_id=proj.id,
        claim_text=payload.claim_text.strip(),
        origin=payload.origin,
        origin_model=payload.origin_model,
        support_status=ver["support_status"],
        matched_source_ids=ver["matched_source_ids"],
        confidence=ver["confidence"],
        evidence_notes=ver["evidence_notes"],
    )
    db.add(clm)
    db.commit()
    db.refresh(proj)
    return _serialize_project(proj, details=True)


@router.post("/research/{project_id}/run")
async def run_research_models(
    project_id: str,
    payload: RunResearchSessionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    proj = _owned_project(db, current_user.id, project_id)
    src_dicts = [{"id": s.id, "title": s.title, "excerpt": s.excerpt} for s in proj.sources]
    src_block = "\n\n".join(
        f"[SOURCE: {s.title}] ({s.url or 'user excerpt'})\n{s.excerpt}" for s in proj.sources
    )
    prompt = (
        f"Research Question:\n{proj.question}\n\n"
        + (f"Retrieved / Attached Sources:\n{src_block}\n\n" if src_block else "No external sources attached.\n\n")
        + "Answer clearly. Distinguish facts explicitly present in the provided sources from your own reasoning or unverified claims."
    )
    reqs = [
        ProviderRequest(
            provider_id=m.provider_id,
            model_id=m.model_id,
            prompt=prompt,
            temperature=0.1,
            max_tokens=payload.max_tokens,
        )
        for m in payload.models
    ]
    results = await execute_models_concurrently(db, current_user.id, reqs, feature="research")
    summary_parts = []
    errors = []
    for res in results:
        if res.status == "completed" and res.content.strip():
            model_label = f"{res.provider_id}/{res.model_id}"
            summary_parts.append(f"### Model-Generated Response: {model_label}\n\n{res.content}")
            for clm_text in split_claims(res.content, max_claims=5):
                ver = verify_claim_against_sources(clm_text, src_dicts)
                db.add(
                    ResearchClaim(
                        project_id=proj.id,
                        claim_text=clm_text,
                        origin="model_generated",
                        origin_model=model_label,
                        support_status=ver["support_status"],
                        matched_source_ids=ver["matched_source_ids"],
                        confidence=ver["confidence"],
                        evidence_notes=ver["evidence_notes"],
                    )
                )
        else:
            errors.append({"model": f"{res.provider_id}/{res.model_id}", "status": res.status, "error": res.error_message})

    if summary_parts:
        proj.summary_markdown = "\n\n---\n\n".join(summary_parts)
        proj.summary_origin = "model_generated"
    db.commit()
    db.refresh(proj)
    out = _serialize_project(proj, details=True)
    out["execution_errors"] = errors
    return out


@router.get("/research/{project_id}/export")
def export_research(project_id: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    proj = _owned_project(db, current_user.id, project_id)
    lines = [
        f"# {proj.title}",
        "",
        f"**Research Question:** {proj.question}",
        "",
        f"## Retrieved / User-Provided Sources ({len(proj.sources)})",
        "",
    ]
    for s in proj.sources:
        lines.append(f"- **{s.title}** ({s.url or 'No URL'}) — `{s.source_type}`")
        lines.append(f"  > {s.excerpt}")
    lines.extend(["", f"## Extracted Claims & Verification ({len(proj.claims)})", ""])
    for c in proj.claims:
        lines.append(
            f"- [{c.support_status.upper()}] *{c.origin}{f' ({c.origin_model})' if c.origin_model else ''}:* {c.claim_text}"
        )
        if c.evidence_notes:
            lines.append(f"  - Verification note: {c.evidence_notes}")
    lines.extend(["", f"## Model-Generated Analysis (Origin: `{proj.summary_origin}`)", "", proj.summary_markdown or "_No model synthesis generated yet._"])
    return {"filename": f"research-{proj.id[:8]}.md", "markdown": "\n".join(lines)}
