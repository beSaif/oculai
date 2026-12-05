"""Find the QR code on each invoice, so the standardized sheet can show it.

    uv run python scripts/build_qr_boxes.py        (or: make web-layout, after build_doc_layout.py)

Reads   cache/web-pages/<id>/p<n>.jpg            the pages as read (scripts/build_doc_layout.py)
Writes  web/src/data/generated/qr.json           per invoice with a QR code: [page index, x1, y1, x2, y2],
                                                 0..1 of the page, a little larger than the code

The first page with a QR code wins, looking from the last page back, since a Swiss QR-bill sits at
the foot of the invoice. OpenCV's ArUco-based detector finds codes the plain one misses on photos.
Invoices without a QR code get no entry; the sheet then shows no code.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
PAGES = ROOT / "cache" / "web-pages"
OUT = ROOT / "web" / "src" / "data" / "generated" / "qr.json"
PAD = 0.07  # of the code's size, so the quiet zone shows


def find(img: np.ndarray, detectors: list) -> list[float] | None:
    """The code's box as 0..1 of the page, or None."""
    h, w = img.shape[:2]
    for det in detectors:
        ok, pts = det.detect(img)
        if not ok or pts is None:
            continue
        p = np.asarray(pts, dtype=float).reshape(-1, 2)
        x1, y1 = p.min(axis=0)
        x2, y2 = p.max(axis=0)
        side = max(x2 - x1, y2 - y1)
        # A QR code is square; a long thin hit is something else.
        if side < 0.04 * min(w, h) or min(x2 - x1, y2 - y1) < 0.8 * side:
            continue
        pad = PAD * side
        return [
            round(max(0.0, (x1 - pad) / w), 4),
            round(max(0.0, (y1 - pad) / h), 4),
            round(min(1.0, (x2 + pad) / w), 4),
            round(min(1.0, (y2 + pad) / h), 4),
        ]
    return None


def main() -> None:
    detectors = [cv2.QRCodeDetectorAruco(), cv2.QRCodeDetector()]
    out: dict[str, list[float]] = {}
    docs = sorted(d for d in PAGES.iterdir() if d.is_dir())
    for d in docs:
        pages = sorted(
            (int(m.group(1)), f) for f in d.glob("p*.jpg") if (m := re.fullmatch(r"p(\d+)\.jpg", f.name))
        )
        for n, f in reversed(pages):
            img = cv2.imread(str(f))
            if img is None:
                continue
            box = find(img, detectors)
            if box:
                out[d.name] = [n - 1, *box]
                break
    OUT.write_text(json.dumps(out, separators=(",", ":")) + "\n")
    print(f"QR code found on {len(out)} of {len(docs)} invoices -> {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
