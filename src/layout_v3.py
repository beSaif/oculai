"""v3 OCR layout reconstruction: tilt-aware X-overlap-guarded rows + Swiss QR + optional VLM crop block."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from src.qr_extract import format_qr_evidence_block


def _cluster_x_columns(
    boxes: list[tuple[list[float], str]], gap_thresh: float = 0.022
) -> list[list[tuple[list[float], str]]]:
    """Split a small band of boxes into disjoint vertical columns along X-intervals."""
    if not boxes:
        return []
    ordered = sorted(boxes, key=lambda b: b[0][0])
    cols: list[list[tuple[list[float], str]]] = [[ordered[0]]]
    cur_max_x2 = ordered[0][0][2]
    for b in ordered[1:]:
        if b[0][0] - cur_max_x2 > gap_thresh:
            cols.append([b])
            cur_max_x2 = b[0][2]
        else:
            cols[-1].append(b)
            cur_max_x2 = max(cur_max_x2, b[0][2])
    return cols


def _x_overlap_ratio(a: list[float], b: list[float]) -> float:
    ov = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    w = min(a[2] - a[0], b[2] - b[0])
    return ov / max(w, 1e-6)


def _rows_with_col_pipes_v3(
    items: list[tuple[list[float], str]], pipe_gap: float = 0.030
) -> list[str]:
    """Group boxes into rows using vertical overlap + gentle-tilt slope while forbidding same-column X-overlap."""
    rem = sorted(items, key=lambda it: (0.5 * (it[0][1] + it[0][3]), it[0][0]))
    rows: list[list[tuple[list[float], str]]] = []
    while rem:
        seed = rem.pop(0)
        row = [seed]
        rest: list[tuple[list[float], str]] = []
        for it in rem:
            bb = it[0]
            cy = 0.5 * (bb[1] + bb[3])
            h = max(0.006, bb[3] - bb[1])
            same = False
            if not any(_x_overlap_ratio(bb, r[0]) > 0.15 for r in row):
                nearest = min(
                    row, key=lambda r: abs(0.5 * (r[0][0] + r[0][2]) - 0.5 * (bb[0] + bb[2]))
                )
                nbb = nearest[0]
                ncy = 0.5 * (nbb[1] + nbb[3])
                nh = max(0.006, nbb[3] - nbb[1])
                dx = abs(0.5 * (nbb[0] + nbb[2]) - 0.5 * (bb[0] + bb[2]))
                if abs(cy - ncy) <= 0.55 * min(h, nh) + 0.022 * dx:
                    same = True
            (row if same else rest).append(it)
        rows.append(sorted(row, key=lambda r: r[0][0]))
        rem = rest

    out_lines: list[str] = []
    for r in rows:
        parts = [r[0][1]]
        prev_x2 = r[0][0][2]
        prev_txt = r[0][1].strip()
        for bb, txt in r[1:]:
            t_s = txt.strip()
            is_logo_token = len(prev_txt) <= 3 and prev_txt.isupper() and len(parts) == 1
            gap = 0.014 if is_logo_token else pipe_gap
            sep = " | " if (bb[0] - prev_x2) > gap else "  "
            parts.append(sep + txt)
            prev_x2 = max(prev_x2, bb[2])
            prev_txt = t_s
        out_lines.append("".join(parts))
    return out_lines


def _unpack_box(entry: Any) -> tuple[list[float], str, float] | None:
    """Normalize tuple/list [bbox, text, conf, rot], LineRecognition, or dict box items."""
    if hasattr(entry, "bbox_norm") and hasattr(entry, "text") and hasattr(entry, "conf"):
        return [float(v) for v in entry.bbox_norm], str(entry.text).strip(), float(entry.conf)
    if isinstance(entry, dict):
        return [float(v) for v in entry["b"]], str(entry["t"]).strip(), float(entry["c"])
    if isinstance(entry, (list, tuple)) and len(entry) >= 3:
        return [float(v) for v in entry[0]], str(entry[1]).strip(), float(entry[2])
    return None


def boxes_page_to_text_v3(page_boxes: list[Any], *, min_conf: float = 0.25) -> str:
    """Reconstruct page text with tilt-aware row grouping and multi-column footer separation."""
    clean: list[tuple[list[float], str]] = []
    for entry in page_boxes:
        unpacked = _unpack_box(entry)
        if unpacked is None:
            continue
        bb, t, conf = unpacked
        if t and conf >= min_conf:
            clean.append((bb, t))
    if not clean:
        return ""

    qr_markers = (
        "zahlteil",
        "empfangsschein",
        "sezione pagamento",
        "section paiement",
        "ricevuta",
        "récépissé",
        "payment part",
        "receipt",
    )
    has_qr_slip = any(any(m in t.lower() for m in qr_markers) and bb[1] >= 0.55 for bb, t in clean)
    if not has_qr_slip:
        body = [(bb, t) for bb, t in clean if bb[1] < 0.85]
        footer = [(bb, t) for bb, t in clean if bb[1] >= 0.85]
    else:
        body = clean
        footer = []

    lines_out = _rows_with_col_pipes_v3(body)
    if footer:
        full_span = [(bb, t) for bb, t in footer if (bb[2] - bb[0]) > 0.65]
        col_cands = [(bb, t) for bb, t in footer if (bb[2] - bb[0]) <= 0.65]
        cols = _cluster_x_columns(col_cands, gap_thresh=0.025) if col_cands else []
        if len(cols) >= 2:
            for ci, col in enumerate(cols):
                if ci > 0:
                    lines_out.append("---")
                lines_out.extend(_rows_with_col_pipes_v3(col))
            if full_span:
                lines_out.extend(_rows_with_col_pipes_v3(full_span))
        else:
            lines_out.extend(_rows_with_col_pipes_v3(footer))
    return "\n".join(lines_out)


def format_vlm_evidence_block(rec: dict[str, Any]) -> str:
    """Format upscaled VLM header/footer crops cleanly as OCR supplement text."""
    parts = ["[VLM_HEADER_FOOTER_OCR]"]
    if rec.get("vlm_head"):
        parts.append("--- HEADER ---\n" + rec["vlm_head"].strip())
    if rec.get("vlm_p0_foot"):
        parts.append("--- P0_FOOTER ---\n" + rec["vlm_p0_foot"].strip())
    if rec.get("vlm_tail"):
        parts.append("--- TOTALS_AND_FOOTER ---\n" + rec["vlm_tail"].strip())
    return "\n".join(parts)


def build_ocr_v3_docs(
    manifest: list[dict[str, Any]],
    boxes_map: dict[str, list[Any]],
    qr_map: dict[str, dict[str, Any]] | None = None,
    vlm_map: dict[str, dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    """Combine layout_v3 page reconstructions with Swiss QR payloads and optional VLM crops."""
    qr_map = qr_map or {}
    vlm_map = vlm_map or {}
    docs: list[dict[str, Any]] = []
    for rec in manifest:
        did = rec["id"]
        if rec["kind"] == "text":
            pages_text = list(rec["pages_text"])
            kind = "pdf_text"
        else:
            pages_text = [boxes_page_to_text_v3(pb) for pb in boxes_map[did]]
            kind = "ocr_ppocr_v6_colv3_vlm" if did in vlm_map else "ocr_ppocr_v6_colv3"
        if pages_text:
            supps = []
            if did in qr_map:
                supps.append(format_qr_evidence_block(qr_map[did]))
            if did in vlm_map:
                supps.append(format_vlm_evidence_block(vlm_map[did]))
            if supps:
                pages_text[-1] = pages_text[-1].rstrip() + "\n\n" + "\n\n".join(supps)
        docs.append(
            {
                "id": did,
                "split": rec["split"],
                "kind": kind,
                "num_pages": rec["num_pages"],
                "pages_text": pages_text,
            }
        )
    return docs


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Build cache/ocr_v3.jsonl with tilt-aware layout + Swiss QR + optional VLM crops."
    )
    parser.add_argument("--cache-dir", type=Path, default=Path("cache"))
    parser.add_argument("--vlm-file", type=Path, default=None)
    parser.add_argument("--out-file", type=Path, default=None)
    args = parser.parse_args()

    manifest = [
        json.loads(ln)
        for ln in (args.cache_dir / "manifest.jsonl").read_text(encoding="utf-8").splitlines()
        if ln.strip()
    ]
    boxes_map = {
        r["id"]: r["pages_boxes"]
        for r in map(
            json.loads,
            (args.cache_dir / "ocr_boxes.jsonl").read_text(encoding="utf-8").splitlines(),
        )
        if r
    }
    qr_path = args.cache_dir / "qr_all.jsonl"
    qr_map = (
        {
            r["id"]: r["qr"]
            for r in map(json.loads, qr_path.read_text(encoding="utf-8").splitlines())
            if r and r.get("has_qr")
        }
        if qr_path.is_file()
        else {}
    )
    vlm_map = (
        {
            r["id"]: r
            for r in map(json.loads, args.vlm_file.read_text(encoding="utf-8").splitlines())
            if r
        }
        if (args.vlm_file and args.vlm_file.is_file())
        else {}
    )

    docs = build_ocr_v3_docs(manifest, boxes_map, qr_map=qr_map, vlm_map=vlm_map)
    out_path = args.out_file or (args.cache_dir / "ocr_v3.jsonl")
    out_path.write_text(
        "\n".join(json.dumps(d, ensure_ascii=False) for d in docs) + "\n", encoding="utf-8"
    )
    print(f"Wrote {len(docs)} docs (QR={len(qr_map)}, VLM={len(vlm_map)}) to {out_path}")


if __name__ == "__main__":
    main()
