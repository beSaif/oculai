"""Parallel Modal CPU PP-OCRv6 runner across all 540 image PDFs (1,092 pages)."""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any

import modal

APP = modal.App("basel-artificialy-ppocr-cpu")
VOL = modal.Volume.from_name("hack-apertus")

CPU_IMAGE = (
    modal.Image.debian_slim(python_version="3.12")
    .pip_install(
        "onnxruntime==1.21.1",
        "opencv-python-headless==4.11.0.86",
        "numpy==2.2.4",
        "pyyaml==6.0.2",
    )
    .env({"PYTHONUNBUFFERED": "1"})
    .add_local_file("src/ppocr_onnx.py", "/root/src/ppocr_onnx.py")
)


@APP.cls(
    image=CPU_IMAGE,
    volumes={"/vol": VOL},
    cpu=(4, 4),
    memory=(4096, 4096),
    timeout=1200,
    max_containers=30,
)
class PPOCRCPUWorker:
    @modal.enter()
    def load(self) -> None:
        import sys

        sys.path.insert(0, "/root")
        from src.ppocr_onnx import PPOCRv6InvoiceEngine

        self.engine = PPOCRv6InvoiceEngine(
            models_root=Path("/vol/kaggle_art/ppocr_models"),
            det_limit_side=1280,
            use_orientation=True,
            verify_digests=True,
        )

    @modal.method()
    def process_shard(
        self, shard_id: str, docs: list[dict[str, Any]], overwrite: bool = False
    ) -> dict[str, Any]:
        import sys

        sys.path.insert(0, "/root")
        import cv2

        from src.ppocr_onnx import layout_lines_to_text, lines_to_boxes

        VOL.reload()
        out_dir = Path("/vol/kaggle_art/ocr_ppocr_v6")
        out_dir.mkdir(parents=True, exist_ok=True)
        out_file = out_dir / f"{shard_id}.jsonl"
        if out_file.is_file() and not overwrite:
            existing = [
                json.loads(l)
                for l in out_file.read_text(encoding="utf-8").splitlines()
                if l.strip()
            ]
            if len(existing) == len(docs):
                return {
                    "shard_id": shard_id,
                    "cached": True,
                    "docs": len(existing),
                    "results": existing,
                }

        pages_root = Path("/vol/kaggle_art")
        results: list[dict[str, Any]] = []
        total_pages = 0
        t0 = time.perf_counter()

        for doc in docs:
            pages_out: list[str] = []
            page_meta: list[dict[str, Any]] = []
            page_boxes: list[list[dict[str, Any]]] = []
            for rel in doc["image_relpaths"]:
                pt0 = time.perf_counter()
                img = cv2.imread(str(pages_root / rel))
                lines = self.engine.recognize_image(img)
                text = layout_lines_to_text(lines, min_conf=0.45)
                rot180_cnt = sum(1 for ln in lines if ln.rotated_180)
                pages_out.append(text)
                page_boxes.append(lines_to_boxes(lines, min_conf=0.45))
                total_pages += 1
                page_meta.append(
                    {
                        "lines": len(lines),
                        "rot180_lines": rot180_cnt,
                        "latency_s": round(time.perf_counter() - pt0, 3),
                    }
                )
            results.append(
                {
                    "id": doc["id"],
                    "split": doc["split"],
                    "kind": "ocr_ppocr_v6",
                    "num_pages": doc["num_pages"],
                    "pages_text": pages_out,
                    "page_meta": page_meta,
                    "page_boxes": page_boxes,
                }
            )

        total_s = round(time.perf_counter() - t0, 2)
        with out_file.open("w", encoding="utf-8") as f:
            for r in results:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
        VOL.commit()
        return {
            "shard_id": shard_id,
            "cached": False,
            "docs": len(results),
            "pages": total_pages,
            "total_s": total_s,
            "mean_s_per_page": round(total_s / max(total_pages, 1), 3),
            "results": results,
        }


@APP.local_entrypoint()
def main(shard_size: int = 27) -> None:
    cache_dir = Path("cache")
    manifest = [
        json.loads(l)
        for l in (cache_dir / "manifest.jsonl").read_text(encoding="utf-8").splitlines()
        if l.strip()
    ]
    text_docs = [r for r in manifest if r["kind"] == "text"]
    img_docs = [r for r in manifest if r["kind"] == "image"]

    shards = [
        (f"shard_{idx // shard_size:03d}", img_docs[idx : idx + shard_size])
        for idx in range(0, len(img_docs), shard_size)
    ]

    worker = PPOCRCPUWorker()
    t0 = time.perf_counter()
    ocr_by_id: dict[str, dict[str, Any]] = {}
    stats_rows = []
    for res in worker.process_shard.starmap([(sid, chunk, False) for sid, chunk in shards]):
        meta = {k: v for k, v in res.items() if k != "results"}
        print(f"OCR shard done: {meta}", flush=True)
        stats_rows.append(meta)
        for item in res["results"]:
            ocr_by_id[item["id"]] = item

    merged_path = cache_dir / "ocr_all.jsonl"
    with merged_path.open("w", encoding="utf-8") as f:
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

    print(
        json.dumps(
            {
                "wall_s": round(time.perf_counter() - t0, 2),
                "merged_docs": len(manifest),
                "text_docs": len(text_docs),
                "ocr_docs": len(ocr_by_id),
                "shards": len(shards),
                "sample_shards": stats_rows[:5],
            },
            indent=2,
        )
    )
