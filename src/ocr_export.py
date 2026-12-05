"""Run the local PP-OCRv6 pipeline on one split and save the text as a versioned CSV.

Each run writes a new file and never overwrites an earlier one:

    ocr_outputs/ocr_<split>_ppocrv6-medium-onnx_det<side>_v<NNN>_<YYYY-MM-DD>.csv

with one row per document: `id`, `split`, `kind`, `num_pages` and `ocr_json` (the full OCR
record as JSON: `pages_text` plus per-page metadata). Every version is also logged in
`ocr_outputs/VERSIONS.md` with its date, git commit, settings, row count and SHA-256.

    uv run python -m src.ocr_export --split test --workers 4
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import re
import subprocess
from datetime import date
from pathlib import Path

from src.ocr_local import run_local_ocr

OUT_DIR = Path("ocr_outputs")
VERSION_RE = re.compile(r"_v(\d{3})_")


def next_version(out_dir: Path, split: str) -> int:
    versions = [
        int(m.group(1))
        for p in out_dir.glob(f"ocr_{split}_*.csv")
        if (m := VERSION_RE.search(p.name))
    ]
    return max(versions, default=0) + 1


def git_commit() -> str:
    try:
        sha = subprocess.check_output(["git", "rev-parse", "--short", "HEAD"], text=True).strip()
        dirty = subprocess.call(["git", "diff", "--quiet", "HEAD", "--", "src"]) != 0
        return f"{sha}{'-dirty' if dirty else ''}"
    except (OSError, subprocess.CalledProcessError):
        return "unknown"


def write_csv(jsonl_path: Path, csv_path: Path) -> int:
    records = [
        json.loads(line)
        for line in jsonl_path.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    with csv_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(["id", "split", "kind", "num_pages", "ocr_json"])
        for rec in sorted(records, key=lambda r: r["id"]):
            writer.writerow(
                [
                    rec["id"],
                    rec["split"],
                    rec["kind"],
                    rec["num_pages"],
                    json.dumps(rec, ensure_ascii=False),
                ]
            )
    return len(records)


def log_version(
    out_dir: Path, csv_path: Path, *, version: int, split: str, rows: int, summary: dict, args
) -> None:
    log = out_dir / "VERSIONS.md"
    if not log.exists():
        log.write_text(
            "# OCR output versions\n\n"
            "Each file is written once by `python -m src.ocr_export` and never overwritten.\n\n"
            "| Version | File | Date | Git commit | Split | Rows | Settings | Wall time (s) | SHA-256 (first 16) |\n"
            "| --- | --- | --- | --- | --- | ---: | --- | ---: | --- |\n",
            encoding="utf-8",
        )
    digest = hashlib.sha256(csv_path.read_bytes()).hexdigest()[:16]
    settings = f"PP-OCRv6 medium det+rec, LCNet textline ori, det_limit_side={args.det_limit_side}, workers={args.workers}"
    with log.open("a", encoding="utf-8") as f:
        f.write(
            f"| v{version:03d} | `{csv_path.name}` | {date.today().isoformat()} | `{git_commit()}` | {split} "
            f"| {rows} | {settings} | {summary['wall_s']} | `{digest}` |\n"
        )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--split", choices=["train", "test"], default="test")
    parser.add_argument("--data-dir", type=Path, default=Path("data"))
    parser.add_argument("--cache-dir", type=Path, default=Path("cache"))
    parser.add_argument("--models-dir", type=Path, default=Path("models/ppocr"))
    parser.add_argument("--out-dir", type=Path, default=OUT_DIR)
    parser.add_argument("--workers", type=int, default=max(1, min(6, (os.cpu_count() or 4) // 2)))
    parser.add_argument("--det-limit-side", type=int, default=1280)
    parser.add_argument("--force-prep", action="store_true")
    parser.add_argument("--limit", type=int, default=None)
    args = parser.parse_args()

    args.out_dir.mkdir(parents=True, exist_ok=True)
    version = next_version(args.out_dir, args.split)
    stem = f"ocr_{args.split}_ppocrv6-medium-onnx_det{args.det_limit_side}_v{version:03d}_{date.today().isoformat()}"
    jsonl_path = args.cache_dir / f"{stem}.jsonl"
    csv_path = args.out_dir / f"{stem}.csv"

    summary = run_local_ocr(
        data_dir=args.data_dir,
        cache_dir=args.cache_dir,
        models_dir=args.models_dir,
        out_path=jsonl_path,
        workers=args.workers,
        det_limit_side=args.det_limit_side,
        force_prep=args.force_prep,
        limit=args.limit,
        split=args.split,
    )
    rows = write_csv(jsonl_path, csv_path)
    log_version(
        args.out_dir,
        csv_path,
        version=version,
        split=args.split,
        rows=rows,
        summary=summary,
        args=args,
    )
    print(
        json.dumps(
            {**summary, "csv": str(csv_path), "rows": rows, "version": f"v{version:03d}"}, indent=2
        )
    )


if __name__ == "__main__":
    main()
