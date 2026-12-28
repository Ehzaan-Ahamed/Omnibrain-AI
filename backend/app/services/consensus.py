from __future__ import annotations

import re
from typing import Any, Dict, List, Set, Tuple

from app.services.evaluation import extract_numbers, tokenize_keywords

_NEGATION_WORDS = {"not", "no", "never", "cannot", "can't", "don't", "doesn't", "won't", "unlikely", "false", "incorrect", "fail", "fails", "avoid"}
_HEDGE_WORDS = {"may", "might", "could", "possibly", "potentially", "unclear", "depends", "roughly", "approximately", "estimated"}


def split_claims(text: str, max_claims: int = 12) -> List[str]:
    """Extract atomic-ish declarative statements from a model response."""
    cleaned = re.sub(r"```.*?```", " ", text, flags=re.DOTALL)
    lines = re.split(r"[\n]+", cleaned)
    candidates: List[str] = []
    for line in lines:
        line = re.sub(r"^\s*(?:[-*•]|\d+[.)]|#{1,6})\s*", "", line).strip()
        if len(line) < 24:
            continue
        for sent in re.split(r"(?<=[.!?])\s+", line):
            s = sent.strip()
            if 28 <= len(s) <= 320:
                candidates.append(s)
    # Deduplicate preserving order
    seen: Set[str] = set()
    unique: List[str] = []
    for c in candidates:
        sig = " ".join(sorted(tokenize_keywords(c)))
        if sig and sig not in seen:
            seen.add(sig)
            unique.append(c)
        if len(unique) >= max_claims:
            break
    return unique


def _jaccard(a: Set[str], b: Set[str]) -> float:
    if not a or not b:
        return 0.0
    return len(a & b) / len(a | b)


def _has_negation(text: str) -> bool:
    words = set(re.findall(r"[a-z']+", text.lower()))
    return bool(words & _NEGATION_WORDS)


def _is_hedged(text: str) -> bool:
    words = set(re.findall(r"[a-z']+", text.lower()))
    return bool(words & _HEDGE_WORDS)


def _has_citation(text: str) -> bool:
    return bool(re.search(r"https?://\S+|\[(?:\d+|[A-Za-z][^\]]{1,30})\]", text))


def analyze_consensus(responses: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    Structural multi-model claim comparison & consensus builder.
    Explicitly preserves disagreements and warns that majority agreement != truth.

    Each item in `responses`: {"response_id", "provider_id", "model_id", "model_label", "content"}
    """
    valid = [r for r in responses if (r.get("content") or "").strip()]
    if not valid:
        return {
            "synthesis_method": "structural_claim_consensus",
            "synthesizer_model": None,
            "synthesized_answer": "No completed model responses are available to synthesize.",
            "confidence": 0.0,
            "limitations": "At least two completed responses are required for meaningful cross-model consensus.",
            "claims": [],
            "agreements": [],
            "disagreements": [],
            "unsupported_claims": [],
            "model_count": 0,
        }

    # Extract claims per model
    extracted: List[Dict[str, Any]] = []
    cid = 1
    for r in valid:
        for text in split_claims(r["content"], max_claims=10):
            extracted.append({
                "id": f"CLM-{cid:03d}",
                "text": text,
                "keywords": tokenize_keywords(text),
                "negated": _has_negation(text),
                "numbers": extract_numbers(text),
                "cited": _has_citation(text),
                "hedged": _is_hedged(text),
                "model_label": r.get("model_label") or f"{r['provider_id']}/{r['model_id']}",
                "provider_id": r["provider_id"],
                "model_id": r["model_id"],
            })
            cid += 1

    # Cluster claims across models using keyword Jaccard similarity
    clusters: List[Dict[str, Any]] = []
    for clm in extracted:
        placed = False
        for cluster in clusters:
            sim = _jaccard(clm["keywords"], cluster["keywords"])
            if sim >= 0.36:
                cluster["items"].append(clm)
                cluster["keywords"] = cluster["keywords"] | clm["keywords"]
                placed = True
                break
        if not placed:
            clusters.append({
                "representative": clm,
                "keywords": set(clm["keywords"]),
                "items": [clm],
            })

    agreements: List[Dict[str, Any]] = []
    disagreements: List[Dict[str, Any]] = []
    unsupported_claims: List[Dict[str, Any]] = []
    ledger: List[Dict[str, Any]] = []

    for idx, cluster in enumerate(clusters, start=1):
        items = cluster["items"]
        models_involved = sorted({it["model_label"] for it in items})
        neg_states = {it["negated"] for it in items}
        num_sets = [tuple(round(n, 2) for n in it["numbers"]) for it in items if it["numbers"]]
        numeric_conflict = len(set(num_sets)) > 1 if len(num_sets) >= 2 else False
        polarity_conflict = len(neg_states) > 1 and len(models_involved) >= 2
        any_cited = any(it["cited"] for it in items)

        if polarity_conflict or numeric_conflict:
            status = "contradicted"
            reason = (
                "Opposing negation polarity across models."
                if polarity_conflict and not numeric_conflict
                else "Divergent numerical values reported across models."
                if numeric_conflict and not polarity_conflict
                else "Both polarity and numerical divergence detected."
            )
            disagreements.append({
                "id": f"DIS-{len(disagreements) + 1:02d}",
                "topic": cluster["representative"]["text"][:140],
                "reason": reason,
                "positions": [
                    {"model": it["model_label"], "statement": it["text"]}
                    for it in items[:6]
                ],
            })
        elif len(models_involved) >= 2:
            status = "agreement"
            agreements.append({
                "id": f"AGR-{len(agreements) + 1:02d}",
                "statement": cluster["representative"]["text"],
                "models": models_involved,
                "support_ratio": round(len(models_involved) / len(valid), 2),
                "has_citation": any_cited,
                "note": "Shared across multiple models; agreement alone does not prove factual truth.",
            })
        else:
            status = "unique_unverified" if not any_cited else "unique_cited"

        if not any_cited and status in {"unique_unverified", "contradicted"}:
            unsupported_claims.append({
                "id": cluster["representative"]["id"],
                "statement": cluster["representative"]["text"],
                "model": cluster["representative"]["model_label"],
                "reason": "No inline citation or external evidence attached to this claim.",
            })

        ledger.append({
            "id": cluster["representative"]["id"],
            "statement": cluster["representative"]["text"],
            "status": status,
            "models": models_involved,
            "support_count": len(models_involved),
            "total_models": len(valid),
            "has_citation": any_cited,
            "hedged": any(it["hedged"] for it in items),
            "evidence_note": (
                "Externally uncited; verify with primary sources."
                if not any_cited
                else "Contains inline reference marker (not yet externally fetched)."
            ),
        })

    # Compute transparent confidence (never 1.0 without external evidence!)
    model_count = len(valid)
    agree_ratio = len(agreements) / max(1, len(clusters))
    disagree_penalty = min(0.35, len(disagreements) * 0.09)
    base_conf = 0.25 if model_count == 1 else min(0.76, 0.35 + agree_ratio * 0.40 - disagree_penalty)
    confidence = round(max(0.10, base_conf), 2)

    # Synthesized structured narrative preserving disagreements
    parts: List[str] = [
        f"### Multi-Model Structural Synthesis ({model_count} model{'s' if model_count != 1 else ''})",
        "",
        "**Notice:** This synthesis is derived structurally from extracted claims without external ground-truth retrieval. Majority agreement does **not** guarantee factual correctness.",
        "",
    ]
    if agreements:
        parts.append("#### Convergent Points (Shared by 2+ Models)")
        for ag in agreements[:6]:
            parts.append(f"- {ag['statement']} *({len(ag['models'])}/{model_count} models)*")
        parts.append("")
    else:
        parts.append("#### Convergent Points")
        parts.append("- No strongly overlapping multi-model claims met the similarity threshold; inspect individual responses directly.")
        parts.append("")

    if disagreements:
        parts.append("#### Preserved Disagreements & Divergences")
        for d in disagreements[:5]:
            parts.append(f"- **{d['reason']}** — {d['topic']}")
            for pos in d["positions"][:3]:
                parts.append(f"  - *{pos['model']}:* {pos['statement']}")
        parts.append("")

    if unsupported_claims:
        parts.append(f"#### Uncited Claims Requiring Verification ({len(unsupported_claims)})")
        for uc in unsupported_claims[:4]:
            parts.append(f"- [{uc['model']}] {uc['statement']}")
        parts.append("")

    limitations = (
        f"Structural claim clustering analyzed {len(extracted)} extracted statements across {model_count} model(s). "
        "Lexical clustering may miss paraphrased equivalence or subtle factual errors shared by all models. "
        "Verify critical claims against authoritative sources."
    )

    return {
        "synthesis_method": "structural_claim_consensus",
        "synthesizer_model": None,
        "synthesized_answer": "\n".join(parts).strip(),
        "confidence": confidence,
        "limitations": limitations,
        "claims": ledger[:40],
        "agreements": agreements[:20],
        "disagreements": disagreements[:20],
        "unsupported_claims": unsupported_claims[:25],
        "model_count": model_count,
    }


def compute_response_comparison_insights(responses: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Identify shared concepts, unique points, and divergence flags across completed responses."""
    valid = [r for r in responses if (r.get("content") or "").strip()]
    if len(valid) < 2:
        return {
            "common_terms": [],
            "unique_by_model": {},
            "missing_info_notes": ["Run at least two models to inspect cross-model agreements and unique insights."],
            "consensus_preview": None,
        }

    kw_sets: Dict[str, Set[str]] = {}
    for r in valid:
        label = r.get("model_label") or f"{r['provider_id']}/{r['model_id']}"
        kw_sets[label] = tokenize_keywords(r["content"])

    common = set.intersection(*kw_sets.values()) if kw_sets else set()
    unique_by_model: Dict[str, List[str]] = {}
    for label, kws in kw_sets.items():
        others = set().union(*(s for l, s in kw_sets.items() if l != label))
        unique_by_model[label] = sorted(kws - others)[:18]

    consensus = analyze_consensus(valid)
    missing_notes: List[str] = []
    if len(valid) >= 2:
        lengths = {r.get("model_label") or r["model_id"]: len(r["content"].split()) for r in valid}
        max_m = max(lengths, key=lengths.get)
        min_m = min(lengths, key=lengths.get)
        if lengths[max_m] > max(60, lengths[min_m] * 1.8):
            missing_notes.append(
                f"{min_m} ({lengths[min_m]} words) is notably shorter than {max_m} ({lengths[max_m]} words); check for omitted edge cases or nuances."
            )
    if consensus["unsupported_claims"]:
        missing_notes.append(
            f"{len(consensus['unsupported_claims'])} claim(s) lack inline citations or verifiable source links."
        )

    return {
        "common_terms": sorted(common)[:25],
        "unique_by_model": unique_by_model,
        "missing_info_notes": missing_notes,
        "agreements": consensus["agreements"],
        "disagreements": consensus["disagreements"],
        "unsupported_claims": consensus["unsupported_claims"],
    }
