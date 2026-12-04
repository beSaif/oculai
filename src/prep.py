"""Local PDF preparation: selectable-text extraction and desk-photo perspective cleanup.

Produces:
- cache/manifest.jsonl: one JSON record per document across train and test
- cache/pages/<split>/<doc_id>/p<idx>.jpg: prepared page images for image-only PDFs
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import cv2
import numpy as np
import pymupdf

MAX_LONG_EDGE = 1600
JPEG_QUALITY = 92
MIN_TEXT_CHARS = 50


def _order_quad_tl_tr_br_bl(pts: np.ndarray) -> np.ndarray:
    """Order 4 points (x, y) deterministically as TL, TR, BR, BL."""
    c = pts.mean(axis=0)
    angles = np.arctan2(pts[:, 1] - c[1], pts[:, 0] - c[0])
    order = np.argsort(angles)
    ordered = pts[order]
    # Rotate cyclic list so top-left (smallest x+y) is index 0
    tl_idx = int(np.argmin(ordered[:, 0] + ordered[:, 1]))
    return np.roll(ordered, -tl_idx, axis=0).astype(np.float32)


def _needs_border_crop(img_bgr: np.ndarray) -> bool:
    """Return True if outer image borders look like a dark desk background rather than white paper."""
    h, w = img_bgr.shape[:2]
    gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY)
    band = max(8, int(min(h, w) * 0.02))
    strips = [gray[:band, :], gray[-band:, :], gray[:, :band], gray[:, -band:]]
    border_med = float(np.median(np.concatenate([s.ravel() for s in strips])))
    return border_med < 170.0


def _try_desk_quad_warp(img_bgr: np.ndarray) -> tuple[np.ndarray, bool]:
    """Rectify tilted paper sheet on a dark desk background when a clean 4-corner sheet quad is found."""
    warped, matrix = desk_quad_warp(img_bgr)
    return warped, matrix is not None


def desk_quad_warp(img_bgr: np.ndarray) -> tuple[np.ndarray, np.ndarray | None]:
    """Like _try_desk_quad_warp, but returns the perspective matrix (photo px -> straightened px), or None when not warped."""
    if not _needs_border_crop(img_bgr):
        return img_bgr, None

    h, w = img_bgr.shape[:2]
    frame_area = float(h * w)
    gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY)
    blur = cv2.GaussianBlur(gray, (9, 9), 0)
    # Paper is substantially brighter than dark desk surface
    _, mask = cv2.threshold(blur, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (15, 15))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel)

    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return img_bgr, None

    largest = max(contours, key=cv2.contourArea)
    area = float(cv2.contourArea(largest))
    if area < 0.45 * frame_area:
        return img_bgr, None

    peri = cv2.arcLength(largest, True)
    approx = cv2.approxPolyDP(largest, 0.02 * peri, True)
    if len(approx) == 4 and cv2.isContourConvex(approx):
        quad = _order_quad_tl_tr_br_bl(approx.reshape(4, 2).astype(np.float32))
    else:
        rect = cv2.minAreaRect(largest)
        box = cv2.boxPoints(rect)
        quad = _order_quad_tl_tr_br_bl(box.astype(np.float32))

    # Clamp slightly outward (1% pad) so edge characters near page borders are never clipped
    center = quad.mean(axis=0)
    quad = center + (quad - center) * 1.015
    quad[:, 0] = np.clip(quad[:, 0], 0, w - 1)
    quad[:, 1] = np.clip(quad[:, 1], 0, h - 1)

    w_top = float(np.linalg.norm(quad[1] - quad[0]))
    w_bot = float(np.linalg.norm(quad[2] - quad[3]))
    h_left = float(np.linalg.norm(quad[3] - quad[0]))
    h_right = float(np.linalg.norm(quad[2] - quad[1]))
    dst_w = max(1, round(max(w_top, w_bot)))
    dst_h = max(1, round(max(h_left, h_right)))

    # Reject distorted warps whose aspect deviates badly from portrait document bounds
    if dst_w < 300 or dst_h < 300 or dst_w > dst_h * 1.25:
        return img_bgr, None

    dst = np.array(
        [[0, 0], [dst_w - 1, 0], [dst_w - 1, dst_h - 1], [0, dst_h - 1]], dtype=np.float32
    )
    M = cv2.getPerspectiveTransform(quad, dst)
    warped = cv2.warpPerspective(
        img_bgr, M, (dst_w, dst_h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE
    )
    return warped, M


def _resize_long_edge(img_bgr: np.ndarray, max_edge: int = MAX_LONG_EDGE) -> np.ndarray:
    h, w = img_bgr.shape[:2]
    longest = max(h, w)
    if longest <= max_edge:
        return img_bgr
    scale = max_edge / float(longest)
    return cv2.resize(img_bgr, (round(w * scale), round(h * scale)), interpolation=cv2.INTER_AREA)


def _extract_page_bgr(doc: pymupdf.Document, page_idx: int) -> np.ndarray:
    page = doc[page_idx]
    imgs = page.get_images(full=True)
    if len(imgs) == 1:
        raw = doc.extract_image(imgs[0][0])["image"]
        arr = np.frombuffer(raw, dtype=np.uint8)
        decoded = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if decoded is not None:
            return decoded
    pix = page.get_pixmap(dpi=180)
    arr = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, pix.n)
    if pix.n == 4:
        return cv2.cvtColor(arr, cv2.COLOR_RGBA2BGR)
    if pix.n == 1:
        return cv2.cvtColor(arr, cv2.COLOR_GRAY2BGR)
    return cv2.cvtColor(arr, cv2.COLOR_RGB2BGR)


def prepare_dataset(data_dir: Path, cache_dir: Path) -> dict[str, Any]:
    """Prepare selectable-text records and cleaned page JPEGs for train and test splits."""
    pages_root = cache_dir / "pages"
    pages_root.mkdir(parents=True, exist_ok=True)
    manifest_path = cache_dir / "manifest.jsonl"

    records: list[dict[str, Any]] = []
    stats = {"text_docs": 0, "image_docs": 0, "image_pages": 0, "warped_pages": 0}

    for split in ("train", "test"):
        pdfs = sorted((data_dir / split).glob("*.pdf"))
        for pdf_path in pdfs:
            doc_id = pdf_path.stem
            doc = pymupdf.open(pdf_path)
            raw_pages = [pg.get_text("text").strip() for pg in doc]
            total_chars = sum(len(t) for t in raw_pages)
            has_images = any(len(pg.get_images()) > 0 for pg in doc)

            if total_chars >= MIN_TEXT_CHARS and not has_images:
                stats["text_docs"] += 1
                records.append(
                    {
                        "id": doc_id,
                        "split": split,
                        "kind": "text",
                        "num_pages": len(doc),
                        "pages_text": raw_pages,
                        "image_relpaths": [],
                    }
                )
                continue

            stats["image_docs"] += 1
            out_dir = pages_root / split / doc_id
            out_dir.mkdir(parents=True, exist_ok=True)
            relpaths: list[str] = []
            warped_flags: list[bool] = []
            for idx in range(len(doc)):
                bgr = _extract_page_bgr(doc, idx)
                warped, did_warp = _try_desk_quad_warp(bgr)
                resized = _resize_long_edge(warped, MAX_LONG_EDGE)
                out_file = out_dir / f"p{idx}.jpg"
                cv2.imwrite(str(out_file), resized, [cv2.IMWRITE_JPEG_QUALITY, JPEG_QUALITY])
                relpaths.append(out_file.relative_to(cache_dir).as_posix())
                warped_flags.append(did_warp)
                stats["image_pages"] += 1
                if did_warp:
                    stats["warped_pages"] += 1

            records.append(
                {
                    "id": doc_id,
                    "split": split,
                    "kind": "image",
                    "num_pages": len(doc),
                    "pages_text": [],
                    "image_relpaths": relpaths,
                    "warped_flags": warped_flags,
                }
            )

    with manifest_path.open("w", encoding="utf-8") as f:
        for rec in records:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")

    return {"manifest": str(manifest_path), "total_docs": len(records), **stats}


def main() -> None:
    parser = argparse.ArgumentParser(description="Prepare invoice PDFs for OCR and inference.")
    parser.add_argument("--data-dir", type=Path, default=Path("data"))
    parser.add_argument("--cache-dir", type=Path, default=Path("cache"))
    args = parser.parse_args()
    summary = prepare_dataset(args.data_dir, args.cache_dir)
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
