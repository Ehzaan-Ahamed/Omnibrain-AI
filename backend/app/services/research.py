from __future__ import annotations

from typing import Any, Dict, List

from app.services.evaluation import extract_numbers, tokenize_keywords
from app.services.consensus import _has_negation


def verify_claim_against_sources(
    claim_text: str,
    sources: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """
    Deterministic lexical & numeric evidence alignment check between a claim
    and user-supplied / retrieved source excerpts.
    """
    if not sources:
        return {
            "support_status": "unverified",
            "matched_source_ids": [],
            "confidence": 0.0,
            "evidence_notes": "No retrieved sources available in this research project.",
        }

    c_kw = tokenize_keywords(claim_text)
    c_neg = _has_negation(claim_text)
    c_nums = extract_numbers(claim_text)

    best_overlap = 0.0
    matched_ids: List[str] = []
    notes: List[str] = []
    contradicted = False

    for src in sources:
        excerpt = f"{src.get('title', '')} {src.get('excerpt', '')}"
        s_kw = tokenize_keywords(excerpt)
        if not c_kw:
            continue
        overlap = len(c_kw & s_kw) / len(c_kw)
        if overlap >= 0.30:
            matched_ids.append(src["id"])
            best_overlap = max(best_overlap, overlap)
            s_neg = _has_negation(excerpt)
            if overlap >= 0.45 and c_neg != s_neg:
                contradicted = True
                notes.append(f"Polarity mismatch with source '{src.get('title', src['id'])}'.")
            elif c_nums:
                s_nums = extract_numbers(excerpt)
                if s_nums and not any(cn in s_nums for cn in c_nums):
                    notes.append(f"Numbers in claim not found verbatim in '{src.get('title', src['id'])}'.")
                else:
                    notes.append(f"Term overlap {round(overlap * 100)}% with source '{src.get('title', src['id'])}'.")
            else:
                notes.append(f"Term overlap {round(overlap * 100)}% with source '{src.get('title', src['id'])}'.")

    if contradicted:
        status = "contradicted"
        conf = 0.55
    elif best_overlap >= 0.62:
        status = "supported"
        conf = round(min(0.82, 0.45 + best_overlap * 0.40), 2)
    elif best_overlap >= 0.30:
        status = "partially_supported"
        conf = round(min(0.60, 0.25 + best_overlap * 0.40), 2)
    else:
        status = "unverified"
        conf = 0.15
        notes.append("Insufficient lexical alignment with attached sources.")

    return {
        "support_status": status,
        "matched_source_ids": matched_ids,
        "confidence": conf,
        "evidence_notes": " ".join(notes)[:500],
    }
