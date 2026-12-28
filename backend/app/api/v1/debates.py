from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.entities import DebateSession, DebateTurn, User
from app.providers.adapters import ProviderRequest
from app.providers.executor import execute_models_concurrently
from app.schemas.api import CreateDebateRequest
from app.services.consensus import analyze_consensus

router = APIRouter(prefix="/debates", tags=["AI Debate Room"])


def _serialize_debate(d: DebateSession, include_turns: bool = True) -> dict:
    data = {
        "id": d.id,
        "topic": d.topic,
        "participants": d.participants,
        "total_rounds": d.total_rounds,
        "status": d.status,
        "unresolved_disagreements": d.unresolved_disagreements,
        "summary": d.summary,
        "created_at": d.created_at.isoformat(),
        "turn_count": len(d.turns),
    }
    if include_turns:
        data["turns"] = [
            {
                "id": t.id,
                "round_number": t.round_number,
                "sequence": t.sequence,
                "phase": t.phase,
                "provider_id": t.provider_id,
                "model_id": t.model_id,
                "status": t.status,
                "content": t.content,
                "error_message": t.error_message,
                "latency_ms": t.latency_ms,
                "tokens": t.tokens,
                "created_at": t.created_at.isoformat(),
            }
            for t in d.turns
        ]
    return data


@router.get("")
def list_debates(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(DebateSession)
        .filter(DebateSession.user_id == current_user.id)
        .order_by(DebateSession.created_at.desc())
        .limit(50)
        .all()
    )
    return {"items": [_serialize_debate(r, include_turns=False) for r in rows]}


@router.get("/{debate_id}")
def get_debate(debate_id: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = (
        db.query(DebateSession)
        .filter(DebateSession.id == debate_id, DebateSession.user_id == current_user.id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Debate session not found.")
    return _serialize_debate(row, include_turns=True)


@router.delete("/{debate_id}")
def delete_debate(debate_id: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = (
        db.query(DebateSession)
        .filter(DebateSession.id == debate_id, DebateSession.user_id == current_user.id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Debate session not found.")
    db.delete(row)
    db.commit()
    return {"deleted": True}


@router.post("", status_code=status.HTTP_201_CREATED)
async def run_debate(
    payload: CreateDebateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    debate = DebateSession(
        user_id=current_user.id,
        topic=payload.topic,
        participants=[p.model_dump() for p in payload.participants],
        total_rounds=payload.rounds,
        status="running",
    )
    db.add(debate)
    db.flush()

    seq = 1
    history_by_model: dict[str, list[str]] = {}
    any_completed = False
    any_failed = False

    # Round 1: Opening statements
    opening_reqs = [
        ProviderRequest(
            provider_id=p.provider_id,
            model_id=p.model_id,
            system_prompt="You are participating in a rigorous multi-model technical debate. State clear claims, reasoning, and assumptions.",
            prompt=f"Debate Topic:\n{payload.topic}\n\nProvide your initial reasoned position. Identify key assumptions and potential uncertainties.",
            temperature=payload.temperature,
            max_tokens=payload.max_tokens,
        )
        for p in payload.participants
    ]
    r1_results = await execute_models_concurrently(db, current_user.id, opening_reqs, feature="debate")
    for res in r1_results:
        key = f"{res.provider_id}/{res.model_id}"
        db.add(
            DebateTurn(
                debate_id=debate.id,
                round_number=1,
                sequence=seq,
                phase="opening",
                provider_id=res.provider_id,
                model_id=res.model_id,
                status=res.status,
                content=res.content,
                error_message=res.error_message,
                latency_ms=res.latency_ms,
                tokens=res.total_tokens,
            )
        )
        seq += 1
        if res.status == "completed" and res.content.strip():
            any_completed = True
            history_by_model[key] = [res.content]
        else:
            any_failed = True

    # Round 2: Critique & counterarguments
    if payload.rounds >= 2 and any_completed:
        critique_reqs = []
        for p in payload.participants:
            me = f"{p.provider_id}/{p.model_id}"
            others = [
                f"[{k}]\n{vals[-1]}"
                for k, vals in history_by_model.items()
                if k != me and vals
            ]
            other_block = "\n\n".join(others) if others else "No opposing responses completed."
            critique_reqs.append(
                ProviderRequest(
                    provider_id=p.provider_id,
                    model_id=p.model_id,
                    system_prompt="Critique peer responses constructively. Pinpoint logical gaps, unsupported claims, or overlooked trade-offs.",
                    prompt=(
                        f"Debate Topic:\n{payload.topic}\n\n"
                        f"Peer opening positions:\n{other_block}\n\n"
                        "Identify weaknesses, missing evidence, or counterarguments against the peer positions."
                    ),
                    temperature=payload.temperature,
                    max_tokens=payload.max_tokens,
                )
            )
        r2_results = await execute_models_concurrently(db, current_user.id, critique_reqs, feature="debate")
        for res in r2_results:
            key = f"{res.provider_id}/{res.model_id}"
            db.add(
                DebateTurn(
                    debate_id=debate.id,
                    round_number=2,
                    sequence=seq,
                    phase="critique",
                    provider_id=res.provider_id,
                    model_id=res.model_id,
                    status=res.status,
                    content=res.content,
                    error_message=res.error_message,
                    latency_ms=res.latency_ms,
                    tokens=res.total_tokens,
                )
            )
            seq += 1
            if res.status == "completed" and res.content.strip():
                history_by_model.setdefault(key, []).append(res.content)
            else:
                any_failed = True

    # Round 3: Revised position & unresolved disagreements
    if payload.rounds >= 3 and any_completed:
        rev_reqs = []
        for p in payload.participants:
            me = f"{p.provider_id}/{p.model_id}"
            transcript = "\n\n".join(
                f"[{k}] Latest:\n{vals[-1]}" for k, vals in history_by_model.items() if vals
            )
            rev_reqs.append(
                ProviderRequest(
                    provider_id=p.provider_id,
                    model_id=p.model_id,
                    system_prompt="Revise your position honestly based on valid critiques, and clearly state unresolved disagreements.",
                    prompt=(
                        f"Debate Topic:\n{payload.topic}\n\n"
                        f"Latest positions & critiques:\n{transcript}\n\n"
                        "Present your revised conclusion, acknowledge where peer critiques changed your mind, and list unresolved disagreements."
                    ),
                    temperature=max(0.1, payload.temperature - 0.1),
                    max_tokens=payload.max_tokens,
                )
            )
        r3_results = await execute_models_concurrently(db, current_user.id, rev_reqs, feature="debate")
        for res in r3_results:
            key = f"{res.provider_id}/{res.model_id}"
            db.add(
                DebateTurn(
                    debate_id=debate.id,
                    round_number=3,
                    sequence=seq,
                    phase="revision",
                    provider_id=res.provider_id,
                    model_id=res.model_id,
                    status=res.status,
                    content=res.content,
                    error_message=res.error_message,
                    latency_ms=res.latency_ms,
                    tokens=res.total_tokens,
                )
            )
            seq += 1
            if res.status == "completed" and res.content.strip():
                history_by_model.setdefault(key, []).append(res.content)
            else:
                any_failed = True

    db.flush()
    final_positions = [
        {"provider_id": k.split("/")[0], "model_id": "/".join(k.split("/")[1:]), "model_label": k, "content": vals[-1]}
        for k, vals in history_by_model.items()
        if vals
    ]
    if final_positions:
        cons = analyze_consensus(final_positions)
        debate.unresolved_disagreements = cons["disagreements"]
        debate.summary = cons["synthesized_answer"]
        debate.status = "partial" if any_failed else "completed"
    else:
        debate.summary = "No participant models returned completed responses. Verify API credentials in Settings & Security."
        debate.status = "failed"

    db.commit()
    db.refresh(debate)
    return _serialize_debate(debate, include_turns=True)
