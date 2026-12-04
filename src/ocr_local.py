"""Standalone local CPU pipeline: download pinned PP-OCRv6 ONNX models, prepare PDFs, and run OCR."""

from __future__ import annotations

import argparse
import json
import os
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import Any

import cv2

from src.ppocr_onnx import PPOCRv6InvoiceEngine, layout_lines_to_text, lines_to_boxes
from src.prep import prepare_dataset

PINNED_HF_MODELS: dict[str, tuple[str, str]] = {
    "pp-ocrv6-medium-det-onnx": (
        "PaddlePaddle/PP-OCRv6_medium_det_onnx",
        "61323801669c338b7891481ec7bac61ce31b576a",
    ),
    "pp-ocrv6-medium-rec-onnx": (
        "PaddlePaddle/PP-OCRv6_medium_rec_onnx",
        "50c7eacafc52fa7bcf4194e8cd08e46f8558504b",
    ),
    "pp-lcnet-textline-ori-onnx": (
        "PaddlePaddle/PP-LCNet_x1_0_textline_ori_onnx",
        "7fdcf3cf7061163eda7183b224aa334bd33068f7",
    ),
}

_WORKER_ENGINE: PPOCRv6InvoiceEngine | None = None
_CACHE_DIR: Path | None = None


def ensure_models(models_dir: Path) -> Path:
    """Ensure the three pinned Apache-2.0 PP-OCRv6 ONNX directories exist locally."""
    models_dir.mkdir(parents=True, exist_ok=True)
    for local_name, (repo_id, revision) in PINNED_HF_MODELS.items():
        target = models_dir / local_name
        if (target / "inference.onnx").is_file() and (target / "inference.yml").is_file():
            continue
        from huggingface_hub import snapshot_download

        print(f"Downloading {repo_id}@{revision[:10]} -> {target} ...", flush=True)
        snapshot_download(
            repo_id=repo_id,
            revision=revision,
            local_dir=str(target),
        )
    return models_dir


def _worker_init(
    models_dir_str: str, cache_dir_str: str, det_limit_side: int, intra_op_threads: int
) -> None:
    global _WORKER_ENGINE, _CACHE_DIR
    _CACHE_DIR = Path(cache_dir_str)
    _WORKER_ENGINE = PPOCRv6InvoiceEngine(
        models_root=Path(models_dir_str),
        det_limit_side=det_limit_side,
        use_orientation=True,
        verify_digests=True,
        intra_op_threads=intra_op_threads,
    )


def _process_one_doc(rec: dict[str, Any]) -> dict[str, Any]:
    assert _WORKER_ENGINE is not None and _CACHE_DIR is not None
    pages_out: list[str] = []
    page_meta: list[dict[str, Any]] = []
    page_boxes: list[list[dict[str, Any]]] = []
    for rel in rec["image_relpaths"]:
        pt0 = time.perf_counter()
        img = cv2.imread(str(_CACHE_DIR / rel))
        if img is None:
            raise FileNotFoundError(f"Missing prepared page image: {_CACHE_DIR / rel}")
        lines = _WORKER_ENGINE.recognize_image(img)
        pages_out.append(layout_lines_to_text(lines, min_conf=0.45))
        page_boxes.append(lines_to_boxes(lines, min_conf=0.45))
        page_meta.append(
            {
                "lines": len(lines),
                "rot180_lines": sum(1 for ln in lines if ln.rotated_180),
                "latency_s": round(time.perf_counter() - pt0, 3),
            }
        )
    return {
        "id": rec["id"],
        "split": rec["split"],
        "kind": "ocr_ppocr_v6",
        "num_pages": rec["num_pages"],
        "pages_text": pages_out,
        "page_meta": page_meta,
        "page_boxes": page_boxes,
    }


def run_local_ocr(
    *,
    data_dir: Path,
    cache_dir: Path,
    models_dir: Path,
    out_path: Path,
    workers: int,
    det_limit_side: int = 1280,
    force_prep: bool = False,
    limit: int | None = None,
) -> dict[str, Any]:
    ensure_models(models_dir)
    manifest_path = cache_dir / "manifest.jsonl"
    if force_prep or not manifest_path.is_file():
        print("Preparing PDFs (pymupdf text + OpenCV desk-photo warp)...", flush=True)
        prep_stats = prepare_dataset(data_dir, cache_dir)
        print(json.dumps(prep_stats, indent=2), flush=True)

    manifest = [
        json.loads(l) for l in manifest_path.read_text(encoding="utf-8").splitlines() if l.strip()
    ]
    if limit is not None:
        manifest = manifest[:limit]

    text_docs = [r for r in manifest if r["kind"] == "text"]
    img_docs = [r for r in manifest if r["kind"] == "image"]

    t0 = time.perf_counter()
    ocr_by_id: dict[str, dict[str, Any]] = {}
    if img_docs:
        n_workers = max(1, min(workers, len(img_docs)))
        cpu_count = os.cpu_count() or 4
        threads_per_worker = max(1, cpu_count // n_workers)
        if n_workers == 1:
            _worker_init(str(models_dir), str(cache_dir), det_limit_side, threads_per_worker)
            for idx, rec in enumerate(img_docs, start=1):
                res = _process_one_doc(rec)
                ocr_by_id[res["id"]] = res
                if idx % 20 == 0 or idx == len(img_docs):
                    print(f"OCR {idx}/{len(img_docs)} image docs done", flush=True)
        else:
            with ProcessPoolExecutor(
                max_workers=n_workers,
                initializer=_worker_init,
                initargs=(str(models_dir), str(cache_dir), det_limit_side, threads_per_worker),
            ) as ex:
                for idx, res in enumerate(ex.map(_process_one_doc, img_docs, chunksize=4), start=1):
                    ocr_by_id[res["id"]] = res
                    if idx % 20 == 0 or idx == len(img_docs):
                        print(f"OCR {idx}/{len(img_docs)} image docs done", flush=True)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", encoding="utf-8") as f:
        for rec in manifest:
            if rec["kind"] == "text":
                out_rec = {
                    "id": rec["id"],
                    "split": rec["split"],
                    "kind": "pdf_text",
                    "num_pages": rec["num_pages"],
                    "pages_text": rec["pages_text"],
                    "page_meta": [],
                }
            else:
                out_rec = ocr_by_id[rec["id"]]
            f.write(json.dumps(out_rec, ensure_ascii=False) + "\n")

    return {
        "out_path": str(out_path),
        "wall_s": round(time.perf_counter() - t0, 2),
        "total_docs": len(manifest),
        "text_docs": len(text_docs),
        "ocr_docs": len(ocr_by_id),
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Run local PP-OCRv6 + pymupdf pipeline across train & test PDFs."
    )
    parser.add_argument("--data-dir", type=Path, default=Path("data"))
    parser.add_argument("--cache-dir", type=Path, default=Path("cache"))
    parser.add_argument("--models-dir", type=Path, default=Path("models/ppocr"))
    parser.add_argument("--out", type=Path, default=Path("cache/ocr_all.jsonl"))
    parser.add_argument("--workers", type=int, default=max(1, min(6, (os.cpu_count() or 4) // 2)))
    parser.add_argument("--det-limit-side", type=int, default=1280)
    parser.add_argument("--force-prep", action="store_true")
    parser.add_argument(
        "--limit",
        type=int,
        default=None,
        help="Optional cap on number of docs for quick smoke tests.",
    )
    args = parser.parse_args()

    summary = run_local_ocr(
        data_dir=args.data_dir,
        cache_dir=args.cache_dir,
        models_dir=args.models_dir,
        out_path=args.out,
        workers=args.workers,
        det_limit_side=args.det_limit_side,
        force_prep=args.force_prep,
        limit=args.limit,
    )
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
