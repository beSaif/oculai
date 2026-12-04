"""Page images and text positions for every invoice, so the web app can show where each value was read.

    uv run python scripts/build_doc_layout.py      (or: make web-layout)

Reads   data/{train,test}/*.pdf                  the original invoices (make download-data)
Writes  cache/layout/<id>.json                   per page: size, text lines with their boxes,
                                                 and for straightened photos the photo <-> page mapping
        cache/web-pages/<id>/p<n>.jpg            the page as read (straightened when it was a photo)
        cache/web-pages/<id>/p<n>-photo.jpg      the photo before straightening, only when it was straightened

Text PDFs give word boxes directly (pymupdf). Image PDFs go through the same preparation as the
OCR pipeline (src/prep.py) and PP-OCRv6 (src/ppocr_onnx.py), which gives one box per text line.
Done documents are skipped, so a stopped run picks up where it left off.

Then run scripts/build_field_boxes.py to match the extracted values to these boxes.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import cv2
import numpy as np
import pymupdf

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from src.ocr_local import ensure_models
from src.ppocr_onnx import PPOCRv6InvoiceEngine
from src.prep import MIN_TEXT_CHARS, _extract_page_bgr, _resize_long_edge, desk_quad_warp

LAYOUT = ROOT / "cache" / "layout"
PAGES = ROOT / "cache" / "web-pages"
SHOW_EDGE = 1400  # long edge of the images the browser shows
OCR_EDGE = 1600  # long edge OCR reads, as in src/prep.py
JPEG = [cv2.IMWRITE_JPEG_QUALITY, 82]

_ENGINE: PPOCRv6InvoiceEngine | None = None


def _init(models: str, threads: int) -> None:
    global _ENGINE
    _ENGINE = PPOCRv6InvoiceEngine(
        models_root=Path(models),
        det_limit_side=1280,
        use_orientation=True,
        verify_digests=True,
        intra_op_threads=threads,
    )


def r4(x: float) -> float:
    return round(float(x), 4)


def text_page(page: pymupdf.Page, out: Path) -> dict:
    """A page with a text layer: render it, and take the words with their boxes."""
    rect = page.rect
    zoom = SHOW_EDGE / max(rect.width, rect.height)
    page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom)).save(str(out), jpg_quality=82)
    W, H = rect.width, rect.height
    lines: dict[tuple[int, int], list] = {}
    for x0, y0, x1, y1, word, block, line, _ in page.get_text("words"):
        lines.setdefault((block, line), []).append((x0, y0, x1, y1, word))
    out_lines = []
    for words in lines.values():
        text, spans = "", []
        for x0, y0, x1, y1, word in words:
            if text:
                text += " "
            spans.append(
                [len(text), len(text) + len(word), r4(x0 / W), r4(y0 / H), r4(x1 / W), r4(y1 / H)]
            )
            text += word
        xs = [s[2] for s in spans] + [s[4] for s in spans]
        ys = [s[3] for s in spans] + [s[5] for s in spans]
        out_lines.append(
            {"t": text, "b": [min(xs), min(ys), max(xs), max(ys)], "c": 1.0, "w": spans}
        )
    return {"w": round(W), "h": round(H), "lines": out_lines}


def photo_page(doc: pymupdf.Document, idx: int, out: Path, photo_out: Path) -> dict:
    """A scanned or photographed page: straighten it like the OCR pipeline does, then read it."""
    assert _ENGINE is not None
    bgr = _extract_page_bgr(doc, idx)
    straight, M = desk_quad_warp(bgr)
    ocr_img = _resize_long_edge(straight, OCR_EDGE)
    show = _resize_long_edge(straight, SHOW_EDGE)
    cv2.imwrite(str(out), show, JPEG)
    sh, sw = straight.shape[:2]
    rec: dict = {"w": sw, "h": sh}
    if M is not None:
        ph, pw = bgr.shape[:2]
        cv2.imwrite(str(photo_out), _resize_long_edge(bgr, SHOW_EDGE), JPEG)
        # Straightened page, as 0..1 coordinates -> photo, as 0..1 coordinates.
        to_photo = np.diag([1 / pw, 1 / ph, 1.0]) @ np.linalg.inv(M) @ np.diag([sw, sh, 1.0])
        to_photo /= to_photo[2, 2]
        rec["photo"] = {"w": pw, "h": ph, "H": [round(float(v), 6) for v in to_photo.ravel()]}
    lines = []
    for ln in _ENGINE.recognize_image(ocr_img):
        t = ln.text.strip()
        if t and ln.conf >= 0.45:
            lines.append({"t": t, "b": [r4(v) for v in ln.bbox_norm], "c": round(ln.conf, 3)})
    rec["lines"] = lines
    return rec


def one(job: tuple[str, str]) -> str:
    split, doc_id = job
    pdf = pymupdf.open(ROOT / "data" / split / f"{doc_id}.pdf")
    out_dir = PAGES / doc_id
    out_dir.mkdir(parents=True, exist_ok=True)
    chars = sum(len(p.get_text("text").strip()) for p in pdf)
    has_images = any(p.get_images() for p in pdf)
    kind = "text" if chars >= MIN_TEXT_CHARS and not has_images else "image"
    pages = []
    for i, page in enumerate(pdf):
        out, photo = out_dir / f"p{i + 1}.jpg", out_dir / f"p{i + 1}-photo.jpg"
        pages.append(text_page(page, out) if kind == "text" else photo_page(pdf, i, out, photo))
    tmp = LAYOUT / f"{doc_id}.json.tmp"
    tmp.write_text(
        json.dumps(
            {"id": doc_id, "split": split, "kind": kind, "pages": pages},
            ensure_ascii=False,
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )
    tmp.replace(LAYOUT / f"{doc_id}.json")
    return doc_id


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--workers", type=int, default=max(1, min(6, (os.cpu_count() or 4) // 2)))
    ap.add_argument("--limit", type=int, default=None)
    ap.add_argument("--models-dir", type=Path, default=ROOT / "models" / "ppocr")
    args = ap.parse_args()

    LAYOUT.mkdir(parents=True, exist_ok=True)
    jobs = [
        (split, p.stem)
        for split in ("train", "test")
        for p in sorted((ROOT / "data" / split).glob("*.pdf"))
    ]
    if not jobs:
        raise SystemExit("No PDFs in data/. Run `make download-data` first.")
    # Done means both the layout and the page images exist: the layouts are committed, the images are not.
    todo = [
        j
        for j in jobs
        if not ((LAYOUT / f"{j[1]}.json").exists() and (PAGES / j[1] / "p1.jpg").exists())
    ][: args.limit]
    print(f"{len(jobs)} invoices, {len(jobs) - len(todo)} done, {len(todo)} to do", flush=True)
    if not todo:
        return
    ensure_models(args.models_dir)
    threads = max(1, (os.cpu_count() or 4) // args.workers)
    t0 = time.perf_counter()
    with ProcessPoolExecutor(
        args.workers, initializer=_init, initargs=(str(args.models_dir), threads)
    ) as ex:
        for n, _ in enumerate(ex.map(one, todo, chunksize=2), start=1):
            if n % 20 == 0 or n == len(todo):
                print(f"{n}/{len(todo)}  {time.perf_counter() - t0:.0f}s", flush=True)


if __name__ == "__main__":
    main()
