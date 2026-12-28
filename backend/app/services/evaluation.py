from __future__ import annotations

import ast
import json
import math
import re
from typing import Any, Dict, List, Optional, Set, Tuple

STOPWORDS: Set[str] = {
    "the", "and", "for", "that", "with", "this", "from", "are", "was", "were",
    "have", "has", "had", "not", "but", "what", "when", "where", "which", "who",
    "how", "why", "into", "about", "than", "then", "them", "they", "their", "there",
    "been", "being", "will", "would", "could", "should", "can", "may", "might",
    "also", "more", "most", "some", "such", "only", "very", "just", "over", "each",
    "does", "did", "your", "our", "its", "one", "two", "use", "using", "used",
}

_NUMBER_RE = re.compile(r"-?\d+(?:\.\d+)?")
_URL_RE = re.compile(r"https?://\S+")
_CITATION_RE = re.compile(r"\[(?:\d+|[A-Za-z][^\]\n]{1,40})\]")
_CODE_BLOCK_RE = re.compile(r"```(?:python|py)?\s*\n(.*?)```", re.DOTALL | re.IGNORECASE)


def tokenize_keywords(text: str) -> Set[str]:
    words = re.findall(r"[a-zA-Z0-9_]{3,}", text.lower())
    return {w for w in words if w not in STOPWORDS}


def extract_numbers(text: str) -> List[float]:
    vals: List[float] = []
    for m in _NUMBER_RE.findall(text):
        try:
            vals.append(float(m))
        except ValueError:
            pass
    return vals


def evaluate_ground_truth(
    output: str,
    expected: str,
    evaluation_type: str = "contains",
) -> Tuple[float, bool, str, List[str]]:
    """Deterministic ground-truth evaluation. Returns (score 0..100, passed, method, evidence)."""
    out_clean = output.strip()
    exp_clean = expected.strip()
    if not exp_clean:
        return 0.0, False, "no_ground_truth", ["No expected answer provided for deterministic scoring."]

    ev_type = (evaluation_type or "contains").lower()

    if ev_type == "exact":
        matched = out_clean.lower() == exp_clean.lower()
        return (
            100.0 if matched else 0.0,
            matched,
            "deterministic_exact",
            [f"Exact case-insensitive comparison: {'matched' if matched else 'mismatch'}."],
        )

    if ev_type == "numeric":
        exp_nums = extract_numbers(exp_clean)
        out_nums = extract_numbers(out_clean)
        if not exp_nums:
            return 0.0, False, "deterministic_numeric", ["Expected answer contained no parseable number."]
        target = exp_nums[-1]
        matched = any(math.isclose(n, target, rel_tol=1e-3, abs_tol=1e-3) for n in out_nums)
        return (
            100.0 if matched else 0.0,
            matched,
            "deterministic_numeric",
            [
                f"Target value: {target}. Extracted numbers from output: {out_nums[:8]}.",
                f"Numeric match (tol=1e-3): {'passed' if matched else 'failed'}.",
            ],
        )

    if ev_type == "json_schema":
        try:
            raw = out_clean
            fence = re.search(r"```(?:json)?\s*\n(.*?)```", raw, re.DOTALL | re.IGNORECASE)
            if fence:
                raw = fence.group(1).strip()
            parsed = json.loads(raw)
            expected_obj = json.loads(exp_clean)
            if isinstance(expected_obj, dict) and isinstance(parsed, dict):
                required_keys = set(expected_obj.keys())
                present = required_keys.intersection(parsed.keys())
                ratio = len(present) / max(1, len(required_keys))
                return (
                    round(ratio * 100, 1),
                    ratio == 1.0,
                    "deterministic_json_keys",
                    [f"Valid JSON. Matched {len(present)}/{len(required_keys)} expected keys."],
                )
            matched = parsed == expected_obj
            return (
                100.0 if matched else 50.0,
                matched,
                "deterministic_json_value",
                [f"Valid JSON parsed; structural equality: {matched}."],
            )
        except json.JSONDecodeError as exc:
            return 0.0, False, "deterministic_json_keys", [f"Output is not valid JSON: {exc.msg}"]

    # Default: contains + keyword overlap
    lower_out = out_clean.lower()
    lower_exp = exp_clean.lower()
    if lower_exp in lower_out:
        return (
            100.0,
            True,
            "deterministic_contains",
            [f"Expected substring '{exp_clean[:80]}' found verbatim in output."],
        )
    exp_kw = tokenize_keywords(exp_clean)
    if exp_kw:
        out_kw = tokenize_keywords(out_clean)
        overlap = len(exp_kw & out_kw) / len(exp_kw)
        return (
            round(overlap * 100, 1),
            overlap >= 0.75,
            "deterministic_keyword_overlap",
            [f"Keyword overlap against reference: {len(exp_kw & out_kw)}/{len(exp_kw)} terms matched."],
        )
    return 0.0, False, "deterministic_contains", ["Expected substring not found in output."]


def evaluate_response_heuristic(
    prompt: str,
    response_text: str,
    task_category: str = "general",
) -> Dict[str, Any]:
    """
    Transparent heuristic + deterministic structural evaluation.
    Explicitly DOES NOT claim objective factual verification without external evidence.
    """
    text = response_text.strip()
    if not text:
        return {
            "method": "deterministic_heuristic",
            "criteria_scores": {
                "relevance": 0.0,
                "completeness": 0.0,
                "clarity": 0.0,
                "instruction_following": 0.0,
                "citation_presence": 0.0,
                "reasoning_markers": 0.0,
                "factual_correctness": None,
            },
            "overall_score": 0.0,
            "confidence": 0.9,
            "evidence": ["Response content is empty."],
            "limitations": "Empty response; factual verification requires non-empty output.",
        }

    evidence: List[str] = []
    prompt_kw = tokenize_keywords(prompt)
    resp_kw = tokenize_keywords(text)
    overlap_ratio = len(prompt_kw & resp_kw) / max(1, len(prompt_kw)) if prompt_kw else 0.5
    relevance = round(min(100.0, max(25.0, overlap_ratio * 120.0)), 1)
    evidence.append(f"Prompt keyword alignment: {len(prompt_kw & resp_kw)}/{max(1, len(prompt_kw))} content terms.")

    words = text.split()
    word_count = len(words)
    sentences = [s.strip() for s in re.split(r"[.!?]+", text) if s.strip()]
    has_structure = bool(re.search(r"(^|\n)\s*(#{1,4}\s|\- |\* |\d+\.)", text))

    # Completeness based on substantive length + structure
    len_score = min(80.0, (word_count / 140.0) * 80.0)
    completeness = round(min(100.0, len_score + (20.0 if has_structure else 8.0)), 1)
    evidence.append(f"Length: {word_count} words, {len(sentences)} sentences; structured formatting: {has_structure}.")

    # Clarity based on average sentence length + paragraph breaks
    avg_words = word_count / max(1, len(sentences))
    if 10 <= avg_words <= 26:
        clarity = 88.0
    elif 6 <= avg_words <= 34:
        clarity = 74.0
    else:
        clarity = 58.0
    if "\n\n" in text:
        clarity = min(100.0, clarity + 8.0)
    clarity = round(clarity, 1)

    # Instruction following heuristics (format checks)
    inst_score = 72.0
    p_low = prompt.lower()
    if "json" in p_low:
        try:
            raw = text
            m = re.search(r"```(?:json)?\s*\n(.*?)```", text, re.DOTALL | re.IGNORECASE)
            if m:
                raw = m.group(1).strip()
            json.loads(raw)
            inst_score = 96.0
            evidence.append("Deterministic check: output parsed as valid JSON.")
        except Exception:
            inst_score = 32.0
            evidence.append("Deterministic check: prompt requested JSON, but output did not parse cleanly.")
    elif any(k in p_low for k in ["bullet", "list", "steps"]):
        if has_structure:
            inst_score = 92.0
            evidence.append("Format check: list/step structure detected as requested.")
        else:
            inst_score = 45.0
            evidence.append("Format check: list/steps requested but no list markers detected.")

    # Python syntax deterministic check when code blocks exist
    py_blocks = _CODE_BLOCK_RE.findall(text)
    if task_category == "coding" and py_blocks:
        syntax_ok = 0
        for blk in py_blocks:
            try:
                ast.parse(blk)
                syntax_ok += 1
            except SyntaxError:
                pass
        evidence.append(f"Python AST syntax check: {syntax_ok}/{len(py_blocks)} fenced blocks parsed cleanly.")
        if syntax_ok < len(py_blocks):
            inst_score = max(25.0, inst_score - 25.0)
        else:
            inst_score = min(100.0, inst_score + 10.0)

    # Citations
    urls = _URL_RE.findall(text)
    brackets = _CITATION_RE.findall(text)
    cite_count = len(urls) + len(brackets)
    citation_presence = round(min(100.0, cite_count * 25.0), 1)
    if cite_count:
        evidence.append(f"Detected {len(urls)} URL(s) and {len(brackets)} bracketed reference marker(s) (not externally verified).")
    else:
        evidence.append("No explicit URLs or bracketed citations detected.")

    # Reasoning markers
    reasoning_terms = re.findall(
        r"\b(because|therefore|however|consequently|trade-?off|assumption|evidence|first|second|third|whereas|limitation|risk)\b",
        text.lower(),
    )
    reasoning_markers = round(min(100.0, 40.0 + len(set(reasoning_terms)) * 12.0), 1)

    weighted = (
        relevance * 0.28
        + completeness * 0.22
        + clarity * 0.18
        + inst_score * 0.20
        + reasoning_markers * 0.12
    )
    return {
        "method": "deterministic_heuristic",
        "criteria_scores": {
            "relevance": relevance,
            "completeness": completeness,
            "clarity": clarity,
            "instruction_following": round(inst_score, 1),
            "citation_presence": citation_presence,
            "reasoning_markers": reasoning_markers,
            # Intentionally None: factual correctness CANNOT be asserted by lexical heuristics alone.
            "factual_correctness": None,
        },
        "overall_score": round(weighted, 1),
        "confidence": 0.42,
        "evidence": evidence,
        "limitations": (
            "Computed via deterministic structural and lexical heuristics only. "
            "Factual correctness is intentionally left unscored because automated "
            "heuristics cannot verify real-world truth without ground-truth data or "
            "external retrieved evidence. Do not treat this score as proof of accuracy."
        ),
    }
