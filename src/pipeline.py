"""End-to-end invoice triage pipeline: PDF/photo prep -> OCR + QR -> Two-Stage Apertus -> DB submission."""

from __future__ import annotations

import argparse
import csv
import json
import os
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import Any

import cv2
import pandas as pd

from src.eval_pathb import _safe_postprocess, salvage_pred_parsed
from src.layout_v3 import build_ocr_v3_docs
from src.llm_client import (
    DEFAULT_ADAPTER_ID,
    DEFAULT_ADAPTER_REV,
    DEFAULT_BASE_MODEL,
    DEFAULT_BASE_REV,
    TwoStageInvoiceClient,
    build_llm_client,
)
from src.ocr_local import ensure_models
from src.ppocr_onnx import PPOCRv6InvoiceEngine
from src.prep import prepare_dataset
from src.qr_extract import extract_swiss_qr_from_pdf
from src.rules import ElsinoreDB, resolve_printed_vat_amounts
from utils.constants import Disposition, SubmissionColumn
from utils.metric import Scorer, SubmissionReader

_PIPE_OCR_ENGINE: PPOCRv6InvoiceEngine | None = None
_PIPE_CACHE_DIR: Path | None = None


def _ocr_worker_init(models_dir_str: str, cache_dir_str: str) -> None:
    global _PIPE_OCR_ENGINE, _PIPE_CACHE_DIR
    _PIPE_CACHE_DIR = Path(cache_dir_str)
    _PIPE_OCR_ENGINE = PPOCRv6InvoiceEngine(
        models_root=Path(models_dir_str),
        det_limit_side=1280,
        use_orientation=True,
        verify_digests=True,
        intra_op_threads=2,
    )


def _ocr_worker_run(rec: dict[str, Any]) -> tuple[str, list[list[list[Any]]]]:
    assert _PIPE_OCR_ENGINE is not None and _PIPE_CACHE_DIR is not None
    pages_boxes: list[list[list[Any]]] = []
    for rel in rec["image_relpaths"]:
        img = cv2.imread(str(_PIPE_CACHE_DIR / rel))
        if img is None:
            raise FileNotFoundError(f"Missing prepared page image: {_PIPE_CACHE_DIR / rel}")
        lines = _PIPE_OCR_ENGINE.recognize_image(img)
        pages_boxes.append([[list(ln.bbox_norm), ln.text, ln.conf, ln.rotated_180] for ln in lines])
    return rec["id"], pages_boxes


def prepare_ocr_documents(
    *,
    data_dir: Path,
    cache_dir: Path,
    models_dir: Path,
    split: str = "test",
    use_vlm: bool = False,
    limit: int | None = None,
) -> list[dict[str, Any]]:
    """Run local PDF prep, Swiss QR decoding, PP-OCRv6 ONNX, and optional VLM header/footer crops."""
    prepare_dataset(data_dir, cache_dir)
    manifest = [
        json.loads(ln)
        for ln in (cache_dir / "manifest.jsonl").read_text(encoding="utf-8").splitlines()
        if ln.strip()
    ]
    if split != "all":
        manifest = [rec for rec in manifest if rec["split"] == split]
    if limit is not None:
        manifest = manifest[:limit]

    qr_map: dict[str, dict[str, Any]] = {}
    for rec in manifest:
        pdf_path = data_dir / rec["split"] / f"{rec['id']}.pdf"
        _raw, parsed = extract_swiss_qr_from_pdf(pdf_path)
        if parsed is not None:
            qr_map[rec["id"]] = parsed

    img_docs = [rec for rec in manifest if rec["kind"] == "image"]
    boxes_path = cache_dir / f"ocr_boxes_{split}.jsonl"
    boxes_map: dict[str, list[Any]] = {}
    if boxes_path.is_file():
        for line in boxes_path.read_text(encoding="utf-8").splitlines():
            if line.strip():
                row = json.loads(line)
                boxes_map[row["id"]] = row["pages_boxes"]

    missing_img_docs = [rec for rec in img_docs if rec["id"] not in boxes_map]
    if missing_img_docs:
        ensure_models(models_dir)
        workers = min(8, max(1, os.cpu_count() or 1), len(missing_img_docs))
        if workers <= 1:
            _ocr_worker_init(str(models_dir), str(cache_dir))
            for rec in missing_img_docs:
                did, pboxes = _ocr_worker_run(rec)
                boxes_map[did] = pboxes
        else:
            with ProcessPoolExecutor(
                max_workers=workers,
                initializer=_ocr_worker_init,
                initargs=(str(models_dir), str(cache_dir)),
            ) as pool:
                for did, pboxes in pool.map(_ocr_worker_run, missing_img_docs):
                    boxes_map[did] = pboxes
        boxes_path.parent.mkdir(parents=True, exist_ok=True)
        boxes_path.write_text(
            "\n".join(json.dumps({"id": did, "pages_boxes": boxes_map[did]}) for did in boxes_map)
            + "\n",
            encoding="utf-8",
        )

    vlm_map: dict[str, dict[str, Any]] = {}
    if use_vlm and img_docs:
        from src.vlm_crop import run_vlm_crop_for_manifest

        vlm_map = run_vlm_crop_for_manifest(img_docs, cache_dir)

    return build_ocr_v3_docs(manifest, boxes_map, qr_map=qr_map, vlm_map=vlm_map)


def build_submission_from_predictions(
    *,
    docs: list[dict[str, Any]],
    stage1_preds: list[dict[str, Any]],
    stage2_vat_preds: list[dict[str, Any]],
    data_dir: Path,
    split: str,
    out_csv: Path,
) -> dict[str, Any]:
    """Post-process raw Two-Stage model JSON outputs into a schema-validated Kaggle/Elsinore CSV."""
    db = ElsinoreDB(data_dir / "elsinore.sqlite")
    ocr_map = {d["id"]: d["pages_text"] for d in docs}
    s1_map = {r["id"]: r for r in stage1_preds}
    s2_map = {r["id"]: r for r in stage2_vat_preds}

    tmpl_path = data_dir / ("train.csv" if split == "train" else "submission.csv")
    if tmpl_path.is_file():
        tmpl_df = pd.read_csv(tmpl_path, dtype=str, keep_default_na=False)
        doc_ids = [
            str(did) for did in tmpl_df[SubmissionColumn.ID.value].tolist() if str(did) in ocr_map
        ]
    else:
        tmpl_df = pd.DataFrame(columns=[SubmissionColumn.ID.value])
        doc_ids = sorted(ocr_map)

    out_csv.parent.mkdir(parents=True, exist_ok=True)
    rows: list[dict[str, str]] = []
    disp_counts: dict[str, int] = {"pay": 0, "not_pay": 0}
    with out_csv.open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(
            [
                SubmissionColumn.ID.value,
                SubmissionColumn.EXTRACTION.value,
                SubmissionColumn.DISPOSITION.value,
            ]
        )
        for did in doc_ids:
            vp = (s2_map.get(did) or {}).get("parsed")
            ext = _safe_postprocess(
                salvage_pred_parsed(s1_map[did]),
                ocr_map[did],
                db,
                enable_guards=True,
                vat_parsed=vp,
            )
            printed_vat = resolve_printed_vat_amounts(vp, subtotal=ext.subtotal, total=ext.total)
            reasons = db.check_invoice(ext, printed_vat_amounts=printed_vat)
            disp = Disposition.NOT_PAY if reasons else Disposition.PAY
            disp_counts[disp.value] = disp_counts.get(disp.value, 0) + 1
            ext_json = ext.model_dump_json()
            writer.writerow([did, ext_json, disp.value])
            rows.append(
                {
                    SubmissionColumn.ID.value: did,
                    SubmissionColumn.EXTRACTION.value: ext_json,
                    SubmissionColumn.DISPOSITION.value: disp.value,
                }
            )

    validated = SubmissionReader.read_predictions(
        pd.read_csv(out_csv, dtype=str, keep_default_na=False)
    )
    summary: dict[str, Any] = {
        "out_csv": str(out_csv),
        "split": split,
        "rows": len(validated),
        "dispositions": disp_counts,
    }
    if split == "train":
        truth_df = tmpl_df[tmpl_df[SubmissionColumn.ID.value].isin(set(doc_ids))]
        gold = SubmissionReader.read_ground_truths(truth_df)
        pred_items = SubmissionReader.read_predictions(pd.DataFrame(rows))
        score = Scorer().run(gold, pred_items)
        summary["extraction_score"] = round(score.extraction_score, 4)
        summary["decision_score"] = round(score.classification_score, 4)
        summary["leaderboard_score"] = round(score.final_score, 4)
    return summary


def run_pipeline(
    *,
    data_dir: Path,
    cache_dir: Path,
    models_dir: Path,
    out_csv: Path,
    split: str = "test",
    use_vlm: bool = False,
    prep_only: bool = False,
    ocr_cache: Path | None = None,
    limit: int | None = None,
    llm_client: TwoStageInvoiceClient | None = None,
    base_model: str = DEFAULT_BASE_MODEL,
    base_rev: str = DEFAULT_BASE_REV,
    adapter_id: str = DEFAULT_ADAPTER_ID,
    adapter_rev: str = DEFAULT_ADAPTER_REV,
) -> dict[str, Any]:
    """Run full E2E pipeline from raw PDFs or cached OCR JSONL."""
    if ocr_cache is not None and ocr_cache.is_file():
        docs = [
            json.loads(ln)
            for ln in ocr_cache.read_text(encoding="utf-8").splitlines()
            if ln.strip()
        ]
        if split != "all":
            docs = [d for d in docs if d["split"] == split]
        if limit is not None:
            docs = docs[:limit]
    else:
        docs = prepare_ocr_documents(
            data_dir=data_dir,
            cache_dir=cache_dir,
            models_dir=models_dir,
            split=split,
            use_vlm=use_vlm,
            limit=limit,
        )
        ocr_out = cache_dir / (f"ocr_v3_{split}_vlm.jsonl" if use_vlm else f"ocr_v3_{split}.jsonl")
        ocr_out.parent.mkdir(parents=True, exist_ok=True)
        ocr_out.write_text(
            "\n".join(json.dumps(d, ensure_ascii=False) for d in docs) + "\n", encoding="utf-8"
        )
        if prep_only:
            return {
                "mode": "prep-only",
                "split": split,
                "docs": len(docs),
                "ocr_file": str(ocr_out),
            }

    if prep_only:
        return {"mode": "prep-only", "split": split, "docs": len(docs)}

    client = llm_client or build_llm_client(
        base_model=base_model,
        base_rev=base_rev,
        adapter_id=adapter_id,
        adapter_rev=adapter_rev,
    )
    stage1_preds = client.predict_stage1(docs)
    stage2_preds = client.predict_stage2_vat(docs)

    raw_dir = cache_dir / "pipeline_runs"
    raw_dir.mkdir(parents=True, exist_ok=True)
    (raw_dir / f"{split}_stage1.jsonl").write_text(
        "\n".join(json.dumps(r, ensure_ascii=False) for r in stage1_preds) + "\n", encoding="utf-8"
    )
    (raw_dir / f"{split}_stage2_vat.jsonl").write_text(
        "\n".join(json.dumps(r, ensure_ascii=False) for r in stage2_preds) + "\n", encoding="utf-8"
    )

    return build_submission_from_predictions(
        docs=docs,
        stage1_preds=stage1_preds,
        stage2_vat_preds=stage2_preds,
        data_dir=data_dir,
        split=split,
        out_csv=out_csv,
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Apertus-v1.5-8B Basel v3 invoice pipeline.")
    parser.add_argument("--data-dir", type=Path, default=Path("data"))
    parser.add_argument("--cache-dir", type=Path, default=Path("cache"))
    parser.add_argument("--models-dir", type=Path, default=Path("models/ppocr"))
    parser.add_argument("--split", choices=("test", "train"), default="test")
    parser.add_argument("--out", type=Path, default=Path("submission.csv"))
    parser.add_argument(
        "--ocr-cache", type=Path, default=None, help="Reuse precomputed ocr_v3*.jsonl cache."
    )
    parser.add_argument(
        "--prep-only", action="store_true", help="Run CPU OCR + QR prep only and exit."
    )
    parser.add_argument(
        "--use-vlm", action="store_true", help="Enable optional Qwen2.5-VL header/footer crops."
    )
    parser.add_argument("--limit", type=int, default=None)
    parser.add_argument("--base-model", default=DEFAULT_BASE_MODEL)
    parser.add_argument("--base-rev", default=DEFAULT_BASE_REV)
    parser.add_argument("--adapter-id", default=DEFAULT_ADAPTER_ID)
    parser.add_argument("--adapter-rev", default=DEFAULT_ADAPTER_REV)
    args = parser.parse_args()

    use_vlm = args.use_vlm or os.environ.get("USE_VLM_CROP", "").strip() in (
        "1",
        "true",
        "TRUE",
        "yes",
    )
    res = run_pipeline(
        data_dir=args.data_dir,
        cache_dir=args.cache_dir,
        models_dir=args.models_dir,
        out_csv=args.out,
        split=args.split,
        use_vlm=use_vlm,
        prep_only=args.prep_only,
        ocr_cache=args.ocr_cache,
        limit=args.limit,
        base_model=args.base_model,
        base_rev=args.base_rev,
        adapter_id=args.adapter_id,
        adapter_rev=args.adapter_rev,
    )
    print(json.dumps(res, indent=2))


if __name__ == "__main__":
    main()
