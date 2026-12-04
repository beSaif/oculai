"""Unit tests for PDF/desk-photo prep and PP-OCRv6 layout helpers."""

from __future__ import annotations

import numpy as np

from src.ppocr_onnx import (
    LineRecognition,
    build_ctc_vocab,
    decode_ctc_with_stats,
    layout_lines_to_text,
)
from src.prep import _needs_border_crop, _order_quad_tl_tr_br_bl, _try_desk_quad_warp


def test_order_quad_tl_tr_br_bl() -> None:
    pts = np.array([[500, 700], [100, 120], [100, 700], [500, 120]], dtype=np.float32)
    ordered = _order_quad_tl_tr_br_bl(pts)
    assert ordered[0].tolist() == [100.0, 120.0]
    assert ordered[1].tolist() == [500.0, 120.0]
    assert ordered[2].tolist() == [500.0, 700.0]
    assert ordered[3].tolist() == [100.0, 700.0]


def test_desk_quad_warp_recovers_white_sheet() -> None:
    canvas = np.full((1000, 800, 3), 30, dtype=np.uint8)
    sheet = np.array([[100, 120], [700, 100], [720, 880], [80, 900]], dtype=np.int32)
    import cv2

    cv2.fillConvexPoly(canvas, sheet, (240, 240, 240))
    assert _needs_border_crop(canvas)
    warped, did_warp = _try_desk_quad_warp(canvas)
    assert did_warp
    assert warped.shape[0] > 600 and warped.shape[1] > 450


def test_ctc_decode_and_layout_grouping() -> None:
    vocab = build_ctc_vocab(["A", "B", "1"])
    probs = np.zeros((5, len(vocab)), dtype=np.float32)
    # "<blank>, A, A, <blank>, 1" -> "A1"
    for t, cls_idx in enumerate([0, 1, 1, 0, 3]):
        probs[t, cls_idx] = 0.9
    text, mean_c, min_c = decode_ctc_with_stats(probs, vocab)
    assert text == "A1"
    assert abs(mean_c - 0.9) < 1e-5
    assert abs(min_c - 0.9) < 1e-5

    lines = [
        LineRecognition((0.5, 0.10, 0.8, 0.12), 0.9, False, "CHF 100.00", 0.99, 0.95),
        LineRecognition((0.1, 0.10, 0.4, 0.12), 0.9, False, "Total", 0.99, 0.95),
        LineRecognition((0.1, 0.20, 0.4, 0.22), 0.9, False, "Footer", 0.99, 0.95),
    ]
    out = layout_lines_to_text(lines, min_conf=0.45)
    assert out == "Total  CHF 100.00\nFooter"
