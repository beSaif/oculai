"""Compare extractions with `data/train.csv`: official score, per-field accuracy, mismatches.

    uv run python -m src.evaluate --extractions cache/extractions_train.jsonl

Writes `train_submission.csv` (submission format, scorable with `make score`) and
`cache/eval/mismatches.jsonl` (every wrong field, with the true and predicted value).
"""

from __future__ import annotations

import argparse
import csv
import json
from collections import defaultdict
from pathlib import Path

import pandas as pd

from src.llm import REPO_ROOT
from utils.constants import FIELD_WEIGHTS, ExtractionScoringField
from utils.metric import Scorer, SubmissionReader
from utils.models import InvoiceExtraction


def write_submission(rows: list[dict], path: Path) -> None:
    with path.open("w", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["id", "extraction", "disposition"])
        for row in rows:
            writer.writerow(
                [row["id"], json.dumps(row["extraction"], ensure_ascii=False),
                 row.get("disposition") or ""]
            )  # fmt: skip


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--extractions", type=Path,
                        default=REPO_ROOT / "cache" / "extractions_train.jsonl")  # fmt: skip
    parser.add_argument("--truth", type=Path, default=REPO_ROOT / "data" / "train.csv")
    parser.add_argument("--submission", type=Path, default=REPO_ROOT / "train_submission.csv")
    args = parser.parse_args()

    rows = [json.loads(line) for line in args.extractions.read_text().splitlines() if line]
    rows = [r for r in rows if r["split"] == "train"]
    write_submission(rows, args.submission)

    truth_table = pd.read_csv(args.truth, dtype=str, keep_default_na=False)
    truths = {t.id: t for t in SubmissionReader.read_ground_truths(truth_table)}

    field_hits: dict[str, list[float]] = defaultdict(list)
    per_doc: list[float] = []
    mismatches = []
    for row in rows:
        truth = truths[row["id"]].extraction
        predicted = InvoiceExtraction.model_validate(row["extraction"])
        score = Scorer.score_extraction(truth, predicted)
        per_doc.append(score.weighted_mean)
        for field, value in score.field_scores.items():
            field_hits[field.value].append(value)
            if value < 1:
                mismatches.append({
                    "id": row["id"], "field": field.value, "score": value,
                    "true": _get(truth, field), "pred": _get(predicted, field),
                })  # fmt: skip

    n = len(per_doc)
    print(f"\nInvoices scored: {n}   extraction score: {sum(per_doc) / n:.4f}\n")
    print(f"{'field':<20}{'weight':>7}{'accuracy':>10}{'wrong':>7}{'lost pts':>10}")
    for field in sorted(ExtractionScoringField, key=lambda f: -FIELD_WEIGHTS[f]):
        hits = field_hits[field.value]
        acc = sum(hits) / len(hits)
        lost = FIELD_WEIGHTS[field] * (len(hits) - sum(hits)) / 26 / n
        wrong = sum(h < 1 for h in hits)
        print(f"{field.value:<20}{FIELD_WEIGHTS[field]:>7}{acc:>10.3f}{wrong:>7}{lost:>10.4f}")

    out = REPO_ROOT / "cache" / "eval" / "mismatches.jsonl"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text("".join(json.dumps(m, ensure_ascii=False) + "\n" for m in mismatches))
    print(f"\nSubmission: {args.submission}\nMismatches: {out} ({len(mismatches)})")


def _get(extraction: InvoiceExtraction, field: ExtractionScoringField):
    value = extraction
    for part in field.value.split("."):
        value = getattr(value, part)
    return value.model_dump(mode="json") if hasattr(value, "model_dump") else (
        value.isoformat() if hasattr(value, "isoformat") else value
    )


if __name__ == "__main__":
    main()
