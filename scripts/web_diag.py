"""Per-invoice pipeline telemetry (`diag`) for the web app's checks and risk score.

Read by scripts/build_web_data.py. It needs the pipeline caches below, which are not in git:

    cache/ocr_boxes.jsonl                    OCR line boxes and confidences (scans only)
    cache/qr_all.jsonl                       decoded Swiss QR codes
    cache/stage2_vat_{train400,preds}.jsonl  printed VAT lines read by Apertus
    cache/pathb_*_pre_repair.jsonl           the model's answers before the guard repaired them

Set ARTIFICIALY_CACHE_DIR to read them from another folder. `have_caches()` says whether the
OCR and VAT caches were found; without them build_web_data.py keeps the `diag` already written.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent

_CACHE_DIRS = [ROOT / "cache"] + (
    [Path(os.environ["ARTIFICIALY_CACHE_DIR"])] if os.environ.get("ARTIFICIALY_CACHE_DIR") else []
)


def _cache_file(rel: str) -> Path | None:
    for base in _CACHE_DIRS:
        if (base / rel).exists():
            return base / rel
    return None


def have_caches() -> bool:
    return bool(_cache_file("ocr_boxes.jsonl") and _cache_file("stage2_vat_train400.jsonl"))


def _iter_jsonl(path: Path | None) -> list[dict[str, Any]]:
    if not path:
        return []
    with path.open(encoding="utf-8") as f:
        return [json.loads(line) for line in f if line.strip()]


def norm_spaces(s: str | None) -> str:
    return re.sub(r"\s+", "", s or "").upper()


def resolve_printed_vat_amounts(
    parsed_vat: dict[str, Any] | None,
    subtotal: float | None,
    total: float | None,
) -> list[float] | None:
    """Resolve Stage 2 Apertus VAT output into a deduplicated list of printed VAT amounts."""
    if not isinstance(parsed_vat, dict):
        return None

    # Reject obvious Stage 2 OCR column/decimal swaps where vat_amount exceeds 30% of base or 2.5x rate
    for row in parsed_vat.get("vat_lines") or []:
        if not isinstance(row, dict):
            continue
        rate, base, amt = row.get("rate_pct"), row.get("base"), row.get("vat_amount")
        if (
            isinstance(amt, (int, float))
            and isinstance(base, (int, float))
            and base > 0
            and (
                amt > 0.30 * base
                or (
                    isinstance(rate, (int, float))
                    and rate > 0
                    and amt > base * (rate / 100.0) * 2.5 + 1.0
                )
            )
        ):
            return None

    unique_rows: list[float] = []
    seen_keys: set[tuple[float | None, float | None, float]] = set()
    for row in parsed_vat.get("vat_lines") or []:
        if not isinstance(row, dict):
            continue
        amt = row.get("vat_amount")
        if not isinstance(amt, (int, float)) or amt < 0:
            continue
        rate = row.get("rate_pct")
        base = row.get("base")
        r_key = round(float(rate), 3) if isinstance(rate, (int, float)) else None
        b_key = round(float(base), 2) if isinstance(base, (int, float)) else None
        a_val = round(float(amt), 2)
        key = (r_key, b_key, a_val)
        same_rate_amt = any(
            sk[0] == r_key and abs(sk[2] - a_val) <= 0.01 and (sk[1] is None or b_key is None)
            for sk in seen_keys
        )
        if key not in seen_keys and not same_rate_amt:
            seen_keys.add(key)
            unique_rows.append(a_val)

    vat_total = parsed_vat.get("vat_total")
    vat_total_val = (
        round(float(vat_total), 2)
        if isinstance(vat_total, (int, float)) and vat_total >= 0
        else None
    )

    if not unique_rows and vat_total_val is None:
        return None

    if subtotal is not None and total is not None:
        if unique_rows and abs((subtotal + sum(unique_rows)) - total) <= 0.05:
            return unique_rows
        if vat_total_val is not None and abs((subtotal + vat_total_val) - total) <= 0.05:
            return [vat_total_val]
        vlines = parsed_vat.get("vat_lines") or []
        bases = [
            r.get("base")
            for r in vlines
            if isinstance(r, dict) and isinstance(r.get("base"), (int, float))
        ]
        if (
            len(unique_rows) > 1
            and total > subtotal
            and any(abs(a - (total - subtotal)) <= 0.05 for a in unique_rows)
            and len(bases) == len(vlines)
            and abs(sum(bases) - subtotal) > 0.10
        ):
            return [round(total - subtotal, 2)]
        if (
            vlines
            and len(bases) == len(vlines)
            and abs(sum(bases) - subtotal) > max(2.0, 0.01 * abs(subtotal))
        ):
            if vat_total_val is not None and abs(sum(unique_rows) - vat_total_val) <= 0.05:
                return unique_rows
            if vat_total_val is not None and abs(sum(unique_rows) - vat_total_val) > 0.10:
                return None
            for row in vlines:
                if not isinstance(row, dict):
                    continue
                rate, base, amt = row.get("rate_pct"), row.get("base"), row.get("vat_amount")
                if (
                    isinstance(rate, (int, float))
                    and isinstance(base, (int, float))
                    and isinstance(amt, (int, float))
                    and base > 0
                ):
                    exp_vat = base * (rate / 100.0)
                    if abs(amt - exp_vat) > max(2.0, 0.03 * exp_vat):
                        return None

    if unique_rows:
        return unique_rows
    return [vat_total_val] if vat_total_val is not None else None


def load_ocr_stats() -> dict[str, dict[str, Any]]:
    stats: dict[str, dict[str, Any]] = {}
    for rec in _iter_jsonl(_cache_file("ocr_boxes.jsonl")):
        confs: list[float] = []
        low_boxes: list[tuple[float, int, float, float, float, float, str]] = []
        rotated = False
        for pi, pg in enumerate(rec.get("pages_boxes", [])):
            for box in pg:
                if len(box) >= 3 and isinstance(box[2], (int, float)):
                    c = float(box[2])
                    confs.append(c)
                    coords = box[0] if isinstance(box[0], list) and len(box[0]) == 4 else None
                    txt = str(box[1]).strip() if len(box) >= 2 and box[1] is not None else ""
                    if c < 0.85 and coords and len(txt) >= 2:
                        low_boxes.append((
                            c,
                            pi,
                            round(float(coords[0]), 4),
                            round(float(coords[1]), 4),
                            round(float(coords[2]), 4),
                            round(float(coords[3]), 4),
                            txt[:48],
                        ))
                if len(box) >= 4 and box[3]:
                    rotated = True
        low_boxes.sort(key=lambda item: item[0])
        stats[rec["id"]] = {
            "scan": True,
            "ocrMin": round(min(confs), 3) if confs else None,
            "ocrLow": sum(1 for c in confs if c < 0.75),
            "ocrRot": rotated,
            "ocrLowBoxes": [
                [pi, x1, y1, x2, y2, round(c, 3), txt]
                for c, pi, x1, y1, x2, y2, txt in low_boxes[:5]
            ],
        }
    return stats


def load_qr_map() -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {}
    for rec in _iter_jsonl(_cache_file("qr_all.jsonl")):
        if rec.get("has_qr") and isinstance(rec.get("qr"), dict):
            out[rec["id"]] = rec["qr"]
    return out


def load_vat_map() -> dict[str, tuple[dict[str, Any] | None, bool]]:
    out: dict[str, tuple[dict[str, Any] | None, bool]] = {}
    for fn in ("stage2_vat_train400.jsonl", "stage2_vat_preds.jsonl"):
        for rec in _iter_jsonl(_cache_file(fn)):
            out[rec["id"]] = (rec.get("parsed"), bool(rec.get("parse_ok", True)))
    return out


def load_pre_repair() -> dict[str, tuple[dict[str, Any], bool]]:
    out: dict[str, tuple[dict[str, Any], bool]] = {}
    for fn in ("pathb_val_clean_ep3_pre_repair.jsonl", "pathb_test_preds_pre_repair.jsonl"):
        for rec in _iter_jsonl(_cache_file(fn)):
            parsed = rec.get("parsed")
            if isinstance(parsed, dict):
                out[rec["id"]] = (parsed, bool(rec.get("parse_ok", True)))
    return out


def _flat_cmp_fields(ext: dict[str, Any]) -> dict[str, Any]:
    issuer = ext.get("issuer") or {}
    addr = issuer.get("address") or {}
    pay = ext.get("payment") or {}
    return {
        "number": ext.get("number"),
        "issued_on": ext.get("issued_on"),
        "due_on": ext.get("due_on"),
        "currency": ext.get("currency"),
        "subtotal": ext.get("subtotal"),
        "total": ext.get("total"),
        "name": issuer.get("name"),
        "uid": issuer.get("uid"),
        "street": addr.get("street"),
        "house_number": addr.get("house_number"),
        "zip": addr.get("zip"),
        "city": addr.get("city"),
        "country": addr.get("country"),
        "iban": pay.get("iban"),
        "reference": pay.get("reference"),
    }


def _qr_diffs(ext: dict[str, Any], qr: dict[str, Any] | None) -> list[str]:
    if not qr:
        return []
    flat = _flat_cmp_fields(ext)
    diffs: list[str] = []
    for fkey, qkey, is_num in (
        ("iban", "iban", False),
        ("reference", "reference", False),
        ("currency", "currency", False),
        ("total", "total", True),
    ):
        qv = qr.get(qkey)
        fv = flat.get(fkey)
        if qv in (None, ""):
            continue
        if is_num:
            try:
                if fv is None or abs(float(fv) - float(qv)) > 0.02:
                    diffs.append(fkey)
            except (TypeError, ValueError):
                diffs.append(fkey)
        elif norm_spaces(str(fv)) != norm_spaces(str(qv)):
            diffs.append(fkey)
    return diffs


def build_diag(
    doc_id: str,
    model_ext: dict[str, Any],
    ref_ext: dict[str, Any],
    ocr_stats: dict[str, dict[str, Any]],
    qr_map: dict[str, dict[str, Any]],
    vat_map: dict[str, tuple[dict[str, Any] | None, bool]],
    pre_map: dict[str, tuple[dict[str, Any], bool]],
) -> dict[str, Any]:
    """Build deterministic pipeline telemetry for a single invoice."""
    ocr = ocr_stats.get(doc_id)
    vat_parsed, vat_parse_ok = vat_map.get(doc_id, (None, True))
    sub = ref_ext.get("subtotal")
    tot = ref_ext.get("total")
    resolved_vat = resolve_printed_vat_amounts(vat_parsed, subtotal=sub, total=tot)
    vat_sum = round(sum(resolved_vat), 2) if resolved_vat else None
    vat_ok: bool | None = None
    if vat_sum is not None and sub is not None and tot is not None:
        vat_ok = abs((float(sub) + vat_sum) - float(tot)) <= 0.05

    vat_lines: list[list[float | None]] = []
    if isinstance(vat_parsed, dict):
        for ln in (vat_parsed.get("vat_lines") or [])[:4]:
            if isinstance(ln, dict):
                vat_lines.append([ln.get("rate_pct"), ln.get("base"), ln.get("vat_amount")])

    qr = qr_map.get(doc_id)
    qr_diff = _qr_diffs(model_ext, qr)

    guard: list[str] = []
    s1_parse_ok = True
    if doc_id in pre_map:
        pre_ext, s1_parse_ok = pre_map[doc_id]
        a, b = _flat_cmp_fields(pre_ext), _flat_cmp_fields(model_ext)
        for k in ("number", "uid", "subtotal", "total", "iban", "reference", "currency"):
            if a.get(k) != b.get(k):
                guard.append(k)

    diag: dict[str, Any] = {
        "scan": bool(ocr),
        "ocrMin": ocr["ocrMin"] if ocr else None,
        "ocrLow": ocr["ocrLow"] if ocr else 0,
        "ocrRot": ocr["ocrRot"] if ocr else False,
        "vatSum": vat_sum,
        "vatOk": vat_ok,
        "vatLines": vat_lines,
        "qrPresent": qr is not None,
        "qrDiff": qr_diff,
        "guard": guard,
        "parseOk": bool(s1_parse_ok and vat_parse_ok),
    }
    if ocr and ocr.get("ocrLowBoxes"):
        diag["ocrLowBoxes"] = ocr["ocrLowBoxes"]
    return diag


def diag_builder():
    """Load the caches once; return `build(doc_id, model_ext, ref_ext) -> diag`."""
    maps = (load_ocr_stats(), load_qr_map(), load_vat_map(), load_pre_repair())
    return lambda doc_id, model_ext, ref_ext: build_diag(doc_id, model_ext, ref_ext, *maps)
