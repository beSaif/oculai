"""Evaluate 5-fold grouped OOF CV, release gates, and refit test submission for Apertus v2."""

from __future__ import annotations

import argparse
import csv
import json
from collections import Counter
from pathlib import Path
from typing import Any

import pandas as pd

from src.eval_pathb import (
    _eval_noisy_stress,
    _safe_postprocess,
    _score_predictions,
    salvage_pred_parsed,
)
from src.rules import ElsinoreDB, resolve_printed_vat_amounts
from utils.constants import Disposition, SubmissionColumn
from utils.metric import SubmissionReader


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Score 5-fold v2 OOF CV, noisy release gate, and optional test refit."
    )
    parser.add_argument("--data-dir", type=Path, default=Path("data"))
    parser.add_argument("--ocr-file", type=Path, default=Path("cache/ocr_v2.jsonl"))
    parser.add_argument("--folds-dir", type=Path, default=Path("cache/v2_folds"))
    parser.add_argument("--runs-dir", type=Path, default=Path("cache/v2_runs/v2-r16-lr1e4"))
    parser.add_argument("--test-out", type=Path, default=Path("submission_v2.csv"))
    args = parser.parse_args()

    db = ElsinoreDB(args.data_dir / "elsinore.sqlite")
    gold_df = pd.read_csv(args.data_dir / "train.csv", dtype=str, keep_default_na=False)
    ocr_map = {
        r["id"]: r["pages_text"]
        for r in map(json.loads, args.ocr_file.read_text(encoding="utf-8").splitlines())
        if r
    }

    report: dict[str, Any] = {}
    ep2_all: list[dict[str, Any]] = []
    ep3_all: list[dict[str, Any]] = []
    vat_map: dict[str, dict[str, Any]] = {}
    noisy_pres_scores: list[float] = []
    nulltrap_hits = 0
    nulltrap_total = 0

    for fi in range(5):
        ep2_p = args.runs_dir / f"fold_{fi}_ep2.jsonl"
        ep3_p = args.runs_dir / f"fold_{fi}_ep3.jsonl"
        vat_p = args.runs_dir / f"fold_{fi}_vat.jsonl"
        noisy_p = args.runs_dir / f"fold_{fi}_noisy.jsonl"
        if not ep3_p.is_file():
            continue
        ep2_all.extend(
            json.loads(l) for l in ep2_p.read_text(encoding="utf-8").splitlines() if l.strip()
        )
        ep3_all.extend(
            json.loads(l) for l in ep3_p.read_text(encoding="utf-8").splitlines() if l.strip()
        )
        if vat_p.is_file():
            for l in vat_p.read_text(encoding="utf-8").splitlines():
                if l.strip():
                    obj = json.loads(l)
                    vat_map[obj["id"]] = obj
        if noisy_p.is_file():
            np_rows = [
                json.loads(l) for l in noisy_p.read_text(encoding="utf-8").splitlines() if l.strip()
            ]
            ns = _eval_noisy_stress(
                np_rows, args.folds_dir / f"fold_{fi}_noisy.jsonl", db, enable_guards=True
            )
            noisy_pres_scores.append(ns["noisy_pres_field_acc"])
            nulltrap_total += ns["nulltrap_n"]
            nulltrap_hits += round(ns["nulltrap_null_recall"] * ns["nulltrap_n"])

    for name, preds in [("oof_ep2", ep2_all), ("oof_ep3", ep3_all)]:
        if not preds:
            continue
        report[f"{name}_raw"] = _score_predictions(preds, gold_df, ocr_map, db, enable_guards=False)
        report[f"{name}_guarded"] = _score_predictions(
            preds, gold_df, ocr_map, db, enable_guards=True
        )
        if vat_map:
            report[f"{name}_guarded_stage2"] = _score_predictions(
                preds, gold_df, ocr_map, db, enable_guards=True, vat_map=vat_map
            )

    if noisy_pres_scores:
        report["oof_noisy_gate"] = {
            "folds": len(noisy_pres_scores),
            "mean_pres_field_acc": round(sum(noisy_pres_scores) / len(noisy_pres_scores), 4),
            "nulltrap_hits": nulltrap_hits,
            "nulltrap_total": nulltrap_total,
            "nulltrap_null_recall": round(nulltrap_hits / max(1, nulltrap_total), 4),
        }

    # Check if full-400 refit test predictions exist
    refit_test = sorted(args.runs_dir.glob("refit_*_test.jsonl"))
    refit_vat = sorted(args.runs_dir.glob("refit_*_vat.jsonl"))
    if refit_test:
        test_preds = {
            r["id"]: r
            for r in map(json.loads, refit_test[-1].read_text(encoding="utf-8").splitlines())
            if r
        }
        test_vat = (
            {
                r["id"]: r
                for r in map(json.loads, refit_vat[-1].read_text(encoding="utf-8").splitlines())
                if r
            }
            if refit_vat
            else {}
        )
        tmpl_df = pd.read_csv(args.data_dir / "submission.csv", dtype=str, keep_default_na=False)
        out_rows = []
        disp_counts: Counter = Counter()
        for _, tmpl in tmpl_df.iterrows():
            did = tmpl["id"]
            vp = (test_vat.get(did) or {}).get("parsed")
            ext = _safe_postprocess(
                salvage_pred_parsed(test_preds.get(did)),
                ocr_map[did],
                db,
                enable_guards=True,
                vat_parsed=vp,
            )
            pv = resolve_printed_vat_amounts(vp, ext.subtotal, ext.total) if test_vat else None
            reasons = db.check_invoice(ext, printed_vat_amounts=pv)
            disp = Disposition.NOT_PAY if reasons else Disposition.PAY
            disp_counts[disp.value] += 1
            out_rows.append(
                {
                    SubmissionColumn.ID.value: did,
                    SubmissionColumn.EXTRACTION.value: ext.model_dump_json(),
                    SubmissionColumn.DISPOSITION.value: disp.value,
                }
            )
        cols = [
            SubmissionColumn.ID.value,
            SubmissionColumn.EXTRACTION.value,
            SubmissionColumn.DISPOSITION.value,
        ]
        with args.test_out.open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=cols)
            writer.writeheader()
            writer.writerows(out_rows)
        SubmissionReader.read_predictions(
            pd.read_csv(args.test_out, dtype=str, keep_default_na=False)
        )
        report["test_submission"] = {
            "file": str(args.test_out),
            "rows": len(out_rows),
            "dispositions": dict(disp_counts),
        }

    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
