from __future__ import annotations

import csv
import io
import json
from typing import Any, Dict, List, Tuple


def parse_benchmark_dataset(raw_text: str, fmt: str) -> Tuple[List[Dict[str, Any]], List[str]]:
    """
    Parse and validate CSV or JSON benchmark cases.
    Returns (cases, errors).
    """
    errors: List[str] = []
    cases: List[Dict[str, Any]] = []
    fmt_clean = fmt.lower().strip()

    if fmt_clean == "json":
        try:
            payload = json.loads(raw_text)
        except json.JSONDecodeError as exc:
            return [], [f"Invalid JSON: {exc.msg} (line {exc.lineno})"]
        if isinstance(payload, dict) and "cases" in payload:
            payload = payload["cases"]
        if not isinstance(payload, list):
            return [], ["JSON dataset must be an array of case objects or {'cases': [...] }."]
        for idx, row in enumerate(payload, start=1):
            if not isinstance(row, dict):
                errors.append(f"Row {idx}: expected object.")
                continue
            prompt = str(row.get("prompt") or row.get("question") or "").strip()
            if not prompt:
                errors.append(f"Row {idx}: missing 'prompt' field.")
                continue
            cases.append({
                "prompt": prompt,
                "expected_answer": str(row.get("expected_answer") or row.get("expected") or row.get("answer") or "").strip(),
                "evaluation_type": str(row.get("evaluation_type") or row.get("eval_type") or "contains").strip().lower(),
                "domain": str(row.get("domain") or "general").strip().lower(),
                "extra_meta": row.get("metadata") if isinstance(row.get("metadata"), dict) else {},
            })
    elif fmt_clean == "csv":
        reader = csv.DictReader(io.StringIO(raw_text.strip()))
        if not reader.fieldnames:
            return [], ["CSV header row is missing."]
        norm_fields = {f.lower().strip() for f in reader.fieldnames if f}
        if not (norm_fields & {"prompt", "question"}):
            return [], ["CSV must contain a 'prompt' (or 'question') column."]
        for idx, row in enumerate(reader, start=2):
            lower_row = {str(k).lower().strip(): (v or "").strip() for k, v in row.items() if k}
            prompt = lower_row.get("prompt") or lower_row.get("question") or ""
            if not prompt:
                errors.append(f"Line {idx}: empty prompt.")
                continue
            cases.append({
                "prompt": prompt,
                "expected_answer": lower_row.get("expected_answer") or lower_row.get("expected") or lower_row.get("answer") or "",
                "evaluation_type": (lower_row.get("evaluation_type") or lower_row.get("eval_type") or "contains").lower(),
                "domain": (lower_row.get("domain") or "general").lower(),
                "extra_meta": {},
            })
    else:
        return [], [f"Unsupported format '{fmt}'. Use 'csv' or 'json'."]

    allowed_types = {"exact", "contains", "numeric", "json_schema", "rubric"}
    for c in cases:
        if c["evaluation_type"] not in allowed_types:
            c["evaluation_type"] = "contains"

    if not cases and not errors:
        errors.append("Dataset contains zero valid test cases.")
    return cases, errors
