"""Self-contained offline PP-OCRv6 ONNX engine (det + textline_ori + rec) for invoice OCR."""

from __future__ import annotations

import hashlib
import os
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import cv2
import numpy as np
import onnxruntime as ort
import yaml

EXPECTED_ONNX_SHA256_PREFIX: dict[str, str] = {
    "pp-ocrv6-medium-det-onnx": "eb13b44b25bb36f89528b68720af8a61d9cf381176107f465db1757b65d086e1",
    "pp-ocrv6-medium-rec-onnx": "9c09abf0957f7968c7586464b7397b84ad2387a0497a351af40e9acc71b673ba",
    "pp-lcnet-textline-ori-onnx": "38aa97cd4be591e0ad304e659f07ba30d946f27a63315433f6659c69c8778345",
}


def _softmax(logits: np.ndarray, axis: int = -1) -> np.ndarray:
    shifted = logits - np.max(logits, axis=axis, keepdims=True)
    exps = np.exp(shifted)
    return exps / np.sum(exps, axis=axis, keepdims=True)


def build_ctc_vocab(character_dict: Sequence[str]) -> list[str]:
    return ["<blank>", *character_dict, " "]


def decode_ctc_with_stats(probs: np.ndarray, vocab: Sequence[str]) -> tuple[str, float, float]:
    if probs.ndim != 2 or probs.shape[1] != len(vocab):
        raise ValueError(f"expected (T, {len(vocab)}) CTC probs, got {probs.shape}")
    if not np.all(np.isfinite(probs)):
        raise ValueError("non-finite values in CTC probabilities")

    step_ids = np.argmax(probs, axis=-1)
    step_probs = probs[np.arange(probs.shape[0]), step_ids]

    chars: list[str] = []
    confs: list[float] = []
    prev = -1
    for idx_val, conf in zip(step_ids.tolist(), step_probs.tolist()):
        if idx_val != 0 and idx_val != prev:
            chars.append(vocab[idx_val])
            confs.append(float(conf))
        prev = idx_val
    if not confs:
        return "", 0.0, 0.0
    return "".join(chars), float(sum(confs) / len(confs)), float(min(confs))


def order_quad_cyclic(pts: np.ndarray) -> np.ndarray:
    p = np.asarray(pts, dtype=np.float32).reshape(4, 2)
    if not np.all(np.isfinite(p)):
        raise ValueError("non-finite quad vertices")
    for i in range(4):
        for j in range(i + 1, 4):
            if float(np.linalg.norm(p[i] - p[j])) < 1.0:
                raise ValueError("degenerate repeated quad vertex")
    cx, cy = float(p[:, 0].mean()), float(p[:, 1].mean())
    angles = np.arctan2(p[:, 1] - cy, p[:, 0] - cx)
    cyc = p[np.argsort(angles)]
    tl_idx = int(np.argmin(cyc[:, 0] + cyc[:, 1]))
    return np.roll(cyc, -tl_idx, axis=0)


def _require_offline_model_dir(path: Path, expected_sha_prefix: str | None = None) -> Path:
    if not path.is_dir():
        raise FileNotFoundError(f"pinned local model dir missing: {path}")
    onnx_file = path / "inference.onnx"
    yml_file = path / "inference.yml"
    if not onnx_file.is_file() or not yml_file.is_file():
        raise FileNotFoundError(f"missing ONNX artifacts in {path}")
    if expected_sha_prefix:
        digest = hashlib.sha256(onnx_file.read_bytes()).hexdigest()
        if not digest.startswith(expected_sha_prefix):
            raise ValueError(f"ONNX digest mismatch for {onnx_file}: got {digest[:16]}")
    return path


@dataclass(frozen=True)
class LineRecognition:
    bbox_norm: tuple[float, float, float, float]
    det_score: float
    rotated_180: bool
    text: str
    conf: float
    min_char_conf: float


class PPOCRv6InvoiceEngine:
    """Offline CPU PP-OCRv6 detector + orientation classifier + CTC recognizer."""

    def __init__(
        self,
        models_root: Path,
        *,
        det_limit_side: int = 1280,
        use_orientation: bool = True,
        verify_digests: bool = True,
        intra_op_threads: int = 4,
    ) -> None:
        os.environ["PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK"] = "True"
        self.det_dir = _require_offline_model_dir(
            models_root / "pp-ocrv6-medium-det-onnx",
            EXPECTED_ONNX_SHA256_PREFIX["pp-ocrv6-medium-det-onnx"] if verify_digests else None,
        )
        self.rec_dir = _require_offline_model_dir(
            models_root / "pp-ocrv6-medium-rec-onnx",
            EXPECTED_ONNX_SHA256_PREFIX["pp-ocrv6-medium-rec-onnx"] if verify_digests else None,
        )
        self.ori_dir = _require_offline_model_dir(
            models_root / "pp-lcnet-textline-ori-onnx",
            EXPECTED_ONNX_SHA256_PREFIX["pp-lcnet-textline-ori-onnx"] if verify_digests else None,
        )
        self.det_limit_side = int(det_limit_side)
        self.use_orientation = bool(use_orientation)

        det_cfg = yaml.safe_load((self.det_dir / "inference.yml").read_text(encoding="utf-8"))
        rec_cfg = yaml.safe_load((self.rec_dir / "inference.yml").read_text(encoding="utf-8"))
        ori_cfg = yaml.safe_load((self.ori_dir / "inference.yml").read_text(encoding="utf-8"))

        post_det = det_cfg.get("PostProcess", {})
        self.det_thresh = float(post_det.get("thresh", 0.2))
        self.det_box_thresh = float(post_det.get("box_thresh", 0.45))
        self.det_unclip_ratio = float(post_det.get("unclip_ratio", 1.4))
        self.det_max_candidates = int(post_det.get("max_candidates", 3000))
        self.vocab = build_ctc_vocab(rec_cfg["PostProcess"]["character_dict"])
        self.ori_labels = list(
            ori_cfg.get("PostProcess", {})
            .get("Topk", {})
            .get("label_list", ["0_degree", "180_degree"])
        )

        opts = ort.SessionOptions()
        opts.log_severity_level = 3
        opts.intra_op_num_threads = int(intra_op_threads)
        self.det_sess = ort.InferenceSession(
            str(self.det_dir / "inference.onnx"),
            sess_options=opts,
            providers=["CPUExecutionProvider"],
        )
        self.rec_sess = ort.InferenceSession(
            str(self.rec_dir / "inference.onnx"),
            sess_options=opts,
            providers=["CPUExecutionProvider"],
        )
        self.ori_sess = ort.InferenceSession(
            str(self.ori_dir / "inference.onnx"),
            sess_options=opts,
            providers=["CPUExecutionProvider"],
        )

    def detect_boxes(self, image_bgr: np.ndarray) -> list[tuple[np.ndarray, np.ndarray, float]]:
        h, w = image_bgr.shape[:2]
        if h < 16 or w < 16:
            return []
        scale = min(1.0, self.det_limit_side / max(h, w))
        rw, rh = max(32, round(w * scale)), max(32, round(h * scale))
        th, tw = ((rh + 31) // 32) * 32, ((rw + 31) // 32) * 32
        rsz = cv2.resize(image_bgr, (tw, th)).astype(np.float32) / 255.0
        mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
        std = np.array([0.229, 0.224, 0.225], dtype=np.float32)
        x = ((rsz - mean) / std).transpose(2, 0, 1)[None, ...]
        in_name = self.det_sess.get_inputs()[0].name
        prob = self.det_sess.run(None, {in_name: x})[0][0, 0]
        ph, pw = prob.shape
        bitmap = (prob > self.det_thresh).astype(np.uint8)
        contours, _ = cv2.findContours(bitmap, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
        sx, sy = w / pw, h / ph

        results: list[tuple[np.ndarray, np.ndarray, float]] = []
        for c in contours[: self.det_max_candidates]:
            if len(c) < 3:
                continue
            rect = cv2.minAreaRect(c)
            rw_box, rh_box = rect[1]
            if min(rw_box, rh_box) < 3.0:
                continue
            pts = cv2.boxPoints(rect)
            mask = np.zeros_like(bitmap)
            cv2.fillPoly(mask, [pts.astype(np.int32)], 1)
            if mask.sum() == 0:
                continue
            score = float(prob[mask == 1].mean())
            if score < self.det_box_thresh:
                continue
            area = rw_box * rh_box
            perim = 2.0 * (rw_box + rh_box)
            dist = area * self.det_unclip_ratio / max(perim, 1e-5)
            exp_rect = (rect[0], (rw_box + 2.0 * dist, rh_box + 2.0 * dist), rect[2])
            box = cv2.boxPoints(exp_rect).astype(np.float32)
            box[:, 0] = np.clip(box[:, 0] * sx, 0.0, float(w))
            box[:, 1] = np.clip(box[:, 1] * sy, 0.0, float(h))
            try:
                ordered = order_quad_cyclic(box)
            except ValueError:
                continue
            bw = int(
                max(
                    np.linalg.norm(ordered[1] - ordered[0]), np.linalg.norm(ordered[2] - ordered[3])
                )
            )
            bh = int(
                max(
                    np.linalg.norm(ordered[3] - ordered[0]), np.linalg.norm(ordered[2] - ordered[1])
                )
            )
            if bw < 6 or bh < 6:
                continue
            dst = np.array([[0, 0], [bw, 0], [bw, bh], [0, bh]], dtype=np.float32)
            crop = cv2.warpPerspective(
                image_bgr,
                cv2.getPerspectiveTransform(ordered, dst),
                (bw, bh),
                flags=cv2.INTER_CUBIC,
                borderMode=cv2.BORDER_REPLICATE,
            )
            if bh > bw * 1.5:
                crop = cv2.rotate(crop, cv2.ROTATE_90_COUNTERCLOCKWISE)
            results.append((ordered, crop, score))

        results.sort(key=lambda it: (float(it[0][:, 1].mean()), float(it[0][:, 0].min())))
        return results

    def classify_orientation(self, crop_bgr: np.ndarray) -> tuple[str, float]:
        rsz = cv2.resize(crop_bgr, (160, 80)).astype(np.float32) / 255.0
        mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
        std = np.array([0.229, 0.224, 0.225], dtype=np.float32)
        x = ((rsz - mean) / std).transpose(2, 0, 1)[None, ...]
        in_name = self.ori_sess.get_inputs()[0].name
        logits = self.ori_sess.run(None, {in_name: x})[0][0]
        probs = (
            _softmax(logits, axis=-1) if np.max(logits) > 1.0 or np.min(logits) < 0.0 else logits
        )
        idx = int(np.argmax(probs))
        return self.ori_labels[idx], float(probs[idx])

    def recognize_crop(self, crop_bgr: np.ndarray) -> dict[str, Any]:
        rotated_180 = False
        if self.use_orientation:
            ori_label, ori_prob = self.classify_orientation(crop_bgr)
            if ori_label == "180_degree" and ori_prob >= 0.70:
                crop_bgr = cv2.rotate(crop_bgr, cv2.ROTATE_180)
                rotated_180 = True

        ch, cw = crop_bgr.shape[:2]
        nw = max(16, min(3200, round(48.0 * cw / max(ch, 1))))
        rimg = cv2.resize(crop_bgr, (nw, 48)).astype(np.float32) / 255.0
        rimg = (rimg - 0.5) / 0.5
        x = rimg.transpose(2, 0, 1)[None, ...]
        in_name = self.rec_sess.get_inputs()[0].name
        raw_out = self.rec_sess.run(None, {in_name: x})[0][0]
        row_sums = raw_out.sum(axis=-1)
        probs = (
            raw_out
            if (np.all(raw_out >= 0.0) and np.allclose(row_sums, 1.0, atol=1e-2))
            else _softmax(raw_out, axis=-1)
        )
        txt, mean_c, min_c = decode_ctc_with_stats(probs, self.vocab)
        return {
            "rotated_180": rotated_180,
            "text": txt,
            "conf": round(mean_c, 4),
            "min_char_conf": round(min_c, 4),
        }

    def recognize_image(self, image_bgr: np.ndarray) -> list[LineRecognition]:
        h, w = image_bgr.shape[:2]
        out: list[LineRecognition] = []
        for quad_px, crop, det_score in self.detect_boxes(image_bgr):
            r = self.recognize_crop(crop)
            x1 = float(np.clip(quad_px[:, 0].min() / max(w, 1), 0.0, 1.0))
            y1 = float(np.clip(quad_px[:, 1].min() / max(h, 1), 0.0, 1.0))
            x2 = float(np.clip(quad_px[:, 0].max() / max(w, 1), 0.0, 1.0))
            y2 = float(np.clip(quad_px[:, 1].max() / max(h, 1), 0.0, 1.0))
            out.append(
                LineRecognition(
                    bbox_norm=(x1, y1, x2, y2),
                    det_score=round(det_score, 4),
                    rotated_180=r["rotated_180"],
                    text=r["text"],
                    conf=r["conf"],
                    min_char_conf=r["min_char_conf"],
                )
            )
        return out


def lines_to_boxes(lines: list[LineRecognition], *, min_conf: float = 0.45) -> list[dict[str, Any]]:
    """The recognized lines with their boxes (0..1 of the page image), for pointing at a value on the page."""
    return [
        {"t": ln.text.strip(), "b": [round(v, 4) for v in ln.bbox_norm], "c": round(ln.conf, 3)}
        for ln in lines
        if ln.text.strip() and ln.conf >= min_conf
    ]


def layout_lines_to_text(lines: list[LineRecognition], *, min_conf: float = 0.45) -> str:
    """Group bounding boxes on the same horizontal row and sort left-to-right."""
    items = []
    for ln in lines:
        txt = ln.text.strip()
        if not txt or ln.conf < min_conf:
            continue
        cx = 0.5 * (ln.bbox_norm[0] + ln.bbox_norm[2])
        cy = 0.5 * (ln.bbox_norm[1] + ln.bbox_norm[3])
        items.append((cy, cx, ln.bbox_norm[0], txt))
    items.sort(key=lambda x: x[0])

    rows: list[str] = []
    cur: list[tuple[float, str]] = []
    cur_y: float | None = None
    for cy, _cx, x1, txt in items:
        if cur_y is None or abs(cy - cur_y) <= 0.011:
            cur.append((x1, txt))
            cur_y = cy if cur_y is None else (0.7 * cur_y + 0.3 * cy)
        else:
            cur.sort(key=lambda z: z[0])
            rows.append("  ".join(z[1] for z in cur))
            cur = [(x1, txt)]
            cur_y = cy
    if cur:
        cur.sort(key=lambda z: z[0])
        rows.append("  ".join(z[1] for z in cur))
    return "\n".join(rows)
