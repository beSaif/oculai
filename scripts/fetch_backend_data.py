"""Fetch published backend JSON bundles and rendered page images from Hugging Face.

    uv run python scripts/fetch_backend_data.py          # fetch JSON + rendered JPG pages
    uv run python scripts/fetch_backend_data.py --json   # JSON bundles only (~1 MB)

Downloads public artifacts from RishyanthReddy/artificialy-invoice-classification-eval into:
  - web/src/data/generated/{train,test,db,boxes,qr,heldout}.json
  - results/{submission.csv,submission.meta.json,train-finetunedgenerated.csv,val_pathb_82.csv}
  - cache/web-pages/<doc_id>/p*.jpg (unless --json is passed)
"""

from __future__ import annotations

import argparse
import shutil
from pathlib import Path

from huggingface_hub import snapshot_download

DATASET_REPO = "RishyanthReddy/artificialy-invoice-classification-eval"
ROOT = Path(__file__).resolve().parent.parent

WEB_JSON_FILES = (
    "train.json",
    "test.json",
    "db.json",
    "boxes.json",
    "qr.json",
    "heldout.json",
)
RESULT_FILES = (
    "submission.csv",
    "submission.meta.json",
    "train-finetunedgenerated.csv",
    "val_pathb_82.csv",
)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--json", action="store_true", help="Fetch JSON/CSV files only (skip 218 MB page JPEGs)")
    args = parser.parse_args()

    patterns = ["web_data/*"] if args.json else ["web_data/*", "web_pages/**/*"]
    snap = Path(snapshot_download(repo_id=DATASET_REPO, repo_type="dataset", allow_patterns=patterns))

    gen_dir = ROOT / "web" / "src" / "data" / "generated"
    gen_dir.mkdir(parents=True, exist_ok=True)
    for name in WEB_JSON_FILES:
        src = snap / "web_data" / name
        if src.exists():
            shutil.copy2(src, gen_dir / name)

    res_dir = ROOT / "results"
    res_dir.mkdir(parents=True, exist_ok=True)
    for name in RESULT_FILES:
        src = snap / "web_data" / name
        if src.exists():
            shutil.copy2(src, res_dir / name)

    pages_copied = 0
    if not args.json and (snap / "web_pages").exists():
        dst_pages = ROOT / "cache" / "web-pages"
        shutil.copytree(snap / "web_pages", dst_pages, dirs_exist_ok=True)
        pages_copied = sum(1 for p in dst_pages.rglob("*.jpg") if p.is_file())

    print(f"Synced web JSONs to {gen_dir} and CSVs to {res_dir}; page JPEGs={pages_copied}.")


if __name__ == "__main__":
    main()
