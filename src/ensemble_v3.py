"""Weighted field-level ensemble & Stage-2 consensus builder for Apertus v3 test submissions."""

from __future__ import annotations

import argparse
import csv
import json
from collections import defaultdict
from pathlib import Path
from typing import Any

import pandas as pd

from src.eval_pathb import _safe_postprocess, salvage_pred_parsed
from src.rules import ElsinoreDB, resolve_printed_vat_amounts
from utils.constants import Disposition, SubmissionColumn
from utils.metric import Scorer, SubmissionReader
from utils.models import InvoiceExtraction


def _field_vote_key(val: object) -> str:
    """Canonical vote key matching competition normalization semantics."""
    return Scorer._normalize_value_for_comparison(val)


def _weighted_vote(candidates: list[tuple[Any, float, str]]) -> Any:
    """Select value maximizing summed weight; ties break toward higher-weight then first (primary) model."""
    scores: dict[str, float] = defaultdict(float)
    best_rep: dict[str, tuple[float, int, Any]] = {}
    for idx, (val, w, norm_key) in enumerate(candidates):
        scores[norm_key] += w
        prev = best_rep.get(norm_key)
        if prev is None or w > prev[0] or (w == prev[0] and idx < prev[1]):
            best_rep[norm_key] = (w, idx, val)
    win_key = max(
        scores.keys(), key=lambda k: (round(scores[k], 6), best_rep[k][0], -best_rep[k][1])
    )
    return best_rep[win_key][2]


def merge_extractions(model_exts: list[tuple[InvoiceExtraction, float]]) -> InvoiceExtraction:
    """Combine multiple validated InvoiceExtraction predictions via weighted field-level consensus."""
    assert model_exts, "At least one model extraction is required"
    if len(model_exts) == 1:
        return model_exts[0][0]

    def pick(getter: Any, *, strip_spaces: bool = False) -> Any:
        cands = []
        for ext, w in model_exts:
            val = getter(ext)
            key = _field_vote_key(
                "".join(str(val).split()) if (strip_spaces and isinstance(val, str)) else val
            )
            cands.append((val, w, key))
        return _weighted_vote(cands)

    merged = {
        "number": pick(lambda e: e.number),
        "issued_on": pick(lambda e: e.issued_on),
        "due_on": pick(lambda e: e.due_on),
        "currency": pick(lambda e: e.currency.value if e.currency else None),
        "subtotal": pick(lambda e: e.subtotal),
        "total": pick(lambda e: e.total),
        "issuer": {
            "name": pick(lambda e: e.issuer.name),
            "uid": pick(lambda e: e.issuer.uid, strip_spaces=True),
            "address": {
                "street": pick(lambda e: e.issuer.address.street),
                "house_number": pick(lambda e: e.issuer.address.house_number),
                "zip": pick(lambda e: e.issuer.address.zip),
                "city": pick(lambda e: e.issuer.address.city),
                "country": pick(lambda e: e.issuer.address.country),
            },
        },
        "payment": {
            "iban": pick(lambda e: e.payment.iban, strip_spaces=True),
            "reference": pick(lambda e: e.payment.reference, strip_spaces=True),
        },
    }
    return InvoiceExtraction.model_validate(merged)


def merge_printed_vat(vat_cands: list[tuple[list[float] | None, float]]) -> list[float] | None:
    """Consensus vote over Stage 2 printed VAT lists."""
    cands = []
    for pv, w in vat_cands:
        key = json.dumps([round(float(x), 2) for x in pv]) if pv else "null"
        cands.append((pv, w, key))
    return _weighted_vote(cands)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Build weighted field-level consensus submission CSV from v3 test runs."
    )
    parser.add_argument("--data-dir", type=Path, default=Path("data"))
    parser.add_argument("--ocr-file", type=Path, default=Path("cache/ocr_v3_vlm.jsonl"))
    parser.add_argument(
        "--test-spec",
        action="append",
        required=True,
        help="Spec: weight:test_jsonl[:vat_jsonl] (primary first)",
    )
    parser.add_argument("--out-csv", type=Path, default=Path("submission_v3.csv"))
    args = parser.parse_args()

    db = ElsinoreDB(args.data_dir / "elsinore.sqlite")
    tmpl_df = pd.read_csv(args.data_dir / "submission.csv", dtype=str, keep_default_na=False)
    ocr_map = {
        r["id"]: r["pages_text"]
        for r in map(json.loads, args.ocr_file.read_text(encoding="utf-8").splitlines())
        if r
    }

    sources: list[tuple[float, dict[str, Any], dict[str, Any]]] = []
    for spec in args.test_spec:
        parts = spec.split(":")
        w = float(parts[0])
        test_p = Path(parts[1])
        vat_p = Path(parts[2]) if len(parts) > 2 and parts[2] else None
        t_map = {
            r["id"]: salvage_pred_parsed(r)
            for r in map(json.loads, test_p.read_text(encoding="utf-8").splitlines())
            if r
        }
        v_map = (
            {
                r["id"]: r.get("parsed")
                for r in map(json.loads, vat_p.read_text(encoding="utf-8").splitlines())
                if r
            }
            if vat_p and vat_p.is_file()
            else {}
        )
        sources.append((w, t_map, v_map))

    out_rows = []
    disp_counts = {"pay": 0, "not_pay": 0}
    disagree_ext = 0
    for _, tmpl in tmpl_df.iterrows():
        did = tmpl["id"]
        model_exts: list[tuple[InvoiceExtraction, float]] = []
        vat_cands: list[tuple[list[float] | None, float]] = []
        for w, t_map, v_map in sources:
            vp = v_map.get(did)
            ext = _safe_postprocess(
                t_map.get(did), ocr_map[did], db, enable_guards=True, vat_parsed=vp
            )
            model_exts.append((ext, w))
            if v_map:
                vat_cands.append((resolve_printed_vat_amounts(vp, ext.subtotal, ext.total), w))
        if len({e.model_dump_json() for e, _ in model_exts}) > 1:
            disagree_ext += 1
        final_ext = merge_extractions(model_exts)
        final_pv = merge_printed_vat(vat_cands) if vat_cands else None
        reasons = db.check_invoice(final_ext, printed_vat_amounts=final_pv)
        disp = Disposition.NOT_PAY if reasons else Disposition.PAY
        disp_counts[disp.value] += 1
        out_rows.append(
            {
                SubmissionColumn.ID.value: did,
                SubmissionColumn.EXTRACTION.value: final_ext.model_dump_json(),
                SubmissionColumn.DISPOSITION.value: disp.value,
            }
        )

    cols = [
        SubmissionColumn.ID.value,
        SubmissionColumn.EXTRACTION.value,
        SubmissionColumn.DISPOSITION.value,
    ]
    with args.out_csv.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=cols)
        writer.writeheader()
        writer.writerows(out_rows)
    SubmissionReader.read_predictions(pd.read_csv(args.out_csv, dtype=str, keep_default_na=False))
    print(
        json.dumps(
            {
                "out_csv": str(args.out_csv),
                "models": len(sources),
                "rows": len(out_rows),
                "dispositions": disp_counts,
                "docs_with_model_disagreement": disagree_ext,
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
