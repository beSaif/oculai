"""Turn the challenge data and local pipeline telemetry into web JSON files.

    uv run python scripts/build_web_data.py     (or: make web-data)

Reads   data/train.csv                          ground truth for the 400 train invoices
        results/train-finetunedgenerated.csv    the model's answers for the same 400
        results/submission.csv                  the model's answers for the 200 test invoices
        data/elsinore.sqlite                    the company database
        cache/* (+ optional sibling cache)      page counts, OCR conf, QR, Stage-2 VAT, pre-repair diffs
Writes  web/src/data/generated/{train,test,db}.json

Policy checks run live in the browser (web/src/lib/dataset.ts) so edits re-evaluate at once.
"""

from __future__ import annotations

import csv
import json
import os
import sqlite3
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from src.rules import norm_spaces, resolve_printed_vat_amounts

OUT = ROOT / "web" / "src" / "data" / "generated"

_CACHE_CANDIDATES = [
    ROOT / "cache",
    Path(os.environ.get("ARTIFICALY_CACHE_DIR", "")) if os.environ.get("ARTIFICALY_CACHE_DIR") else None,
    Path.home() / "Documents" / "basel-artificialy" / "cache",
]


def _resolve_cache_file(rel: str) -> Path | None:
    for base in _CACHE_CANDIDATES:
        if base and (base / rel).exists():
            return base / rel
    return None


def _iter_jsonl(path: Path | None) -> list[dict[str, Any]]:
    if not path or not path.exists():
        return []
    out: list[dict[str, Any]] = []
    with path.open(encoding="utf-8") as f:
        for line in f:
            if line.strip():
                out.append(json.loads(line))
    return out


def read_csv(path: Path) -> dict[str, tuple[dict[str, Any], str]]:
    with path.open(newline="", encoding="utf-8") as f:
        return {r["id"]: (json.loads(r["extraction"]), r["disposition"]) for r in csv.DictReader(f)}


def page_counts() -> dict[str, int]:
    return {r["id"]: int(r["num_pages"]) for r in _iter_jsonl(_resolve_cache_file("ocr_all.jsonl"))}


def load_ocr_stats() -> dict[str, dict[str, Any]]:
    stats: dict[str, dict[str, Any]] = {}
    for rec in _iter_jsonl(_resolve_cache_file("ocr_boxes.jsonl")):
        confs: list[float] = []
        low_boxes: list[tuple[float, int, float, float, float, float, str]] = []
        rotated = False
        for pi, pg in enumerate(rec.get("pages_boxes", [])):
            for box in pg:
                if len(box) >= 3 and isinstance(box[2], (int, float)):
                    c = float(box[2])
                    confs.append(c)
                    coords = box[0] if isinstance(box[0], list) and len(box[0]) == 4 else None
                    txt = str(box[1]).strip() if len(box) >= 2 and box[1] is not None else ""
                    if c < 0.85 and coords and len(txt) >= 2:
                        low_boxes.append((
                            c,
                            pi,
                            round(float(coords[0]), 4),
                            round(float(coords[1]), 4),
                            round(float(coords[2]), 4),
                            round(float(coords[3]), 4),
                            txt[:48],
                        ))
                if len(box) >= 4 and box[3]:
                    rotated = True
        low_boxes.sort(key=lambda item: item[0])
        stats[rec["id"]] = {
            "scan": True,
            "ocrMin": round(min(confs), 3) if confs else None,
            "ocrLow": sum(1 for c in confs if c < 0.75),
            "ocrRot": rotated,
            "ocrLowBoxes": [
                [pi, x1, y1, x2, y2, round(c, 3), txt]
                for c, pi, x1, y1, x2, y2, txt in low_boxes[:5]
            ],
        }
    return stats


def load_qr_map() -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {}
    for rec in _iter_jsonl(_resolve_cache_file("qr_all.jsonl")):
        if rec.get("has_qr") and isinstance(rec.get("qr"), dict):
            out[rec["id"]] = rec["qr"]
    return out


def load_vat_map() -> dict[str, tuple[dict[str, Any] | None, bool]]:
    out: dict[str, tuple[dict[str, Any] | None, bool]] = {}
    for fn in ("stage2_vat_train400.jsonl", "stage2_vat_preds.jsonl"):
        for rec in _iter_jsonl(_resolve_cache_file(fn)):
            out[rec["id"]] = (rec.get("parsed"), bool(rec.get("parse_ok", True)))
    return out


def load_pre_repair() -> dict[str, tuple[dict[str, Any], bool]]:
    out: dict[str, tuple[dict[str, Any], bool]] = {}
    for fn in ("pathb_val_clean_ep3_pre_repair.jsonl", "pathb_test_preds_pre_repair.jsonl"):
        for rec in _iter_jsonl(_resolve_cache_file(fn)):
            parsed = rec.get("parsed")
            if isinstance(parsed, dict):
                out[rec["id"]] = (parsed, bool(rec.get("parse_ok", True)))
    return out


def _flat_cmp_fields(ext: dict[str, Any]) -> dict[str, Any]:
    issuer = ext.get("issuer") or {}
    addr = issuer.get("address") or {}
    pay = ext.get("payment") or {}
    return {
        "number": ext.get("number"),
        "issued_on": ext.get("issued_on"),
        "due_on": ext.get("due_on"),
        "currency": ext.get("currency"),
        "subtotal": ext.get("subtotal"),
        "total": ext.get("total"),
        "name": issuer.get("name"),
        "uid": issuer.get("uid"),
        "street": addr.get("street"),
        "house_number": addr.get("house_number"),
        "zip": addr.get("zip"),
        "city": addr.get("city"),
        "country": addr.get("country"),
        "iban": pay.get("iban"),
        "reference": pay.get("reference"),
    }


def _qr_diffs(ext: dict[str, Any], qr: dict[str, Any] | None) -> list[str]:
    if not qr:
        return []
    flat = _flat_cmp_fields(ext)
    diffs: list[str] = []
    for fkey, qkey, is_num in (
        ("iban", "iban", False),
        ("reference", "reference", False),
        ("currency", "currency", False),
        ("total", "total", True),
    ):
        qv = qr.get(qkey)
        fv = flat.get(fkey)
        if qv in (None, ""):
            continue
        if is_num:
            try:
                if fv is None or abs(float(fv) - float(qv)) > 0.02:
                    diffs.append(fkey)
            except (TypeError, ValueError):
                diffs.append(fkey)
        elif norm_spaces(str(fv)) != norm_spaces(str(qv)):
            diffs.append(fkey)
    return diffs


def build_diag(
    doc_id: str,
    model_ext: dict[str, Any],
    ref_ext: dict[str, Any],
    ocr_stats: dict[str, dict[str, Any]],
    qr_map: dict[str, dict[str, Any]],
    vat_map: dict[str, tuple[dict[str, Any] | None, bool]],
    pre_map: dict[str, tuple[dict[str, Any], bool]],
) -> dict[str, Any]:
    """Build deterministic pipeline telemetry for a single invoice."""
    ocr = ocr_stats.get(doc_id)
    vat_parsed, vat_parse_ok = vat_map.get(doc_id, (None, True))
    sub = ref_ext.get("subtotal")
    tot = ref_ext.get("total")
    resolved_vat = resolve_printed_vat_amounts(vat_parsed, subtotal=sub, total=tot)
    vat_sum = round(sum(resolved_vat), 2) if resolved_vat else None
    vat_ok: bool | None = None
    if vat_sum is not None and sub is not None and tot is not None:
        vat_ok = abs((float(sub) + vat_sum) - float(tot)) <= 0.05

    vat_lines: list[list[float | None]] = []
    if isinstance(vat_parsed, dict):
        for ln in (vat_parsed.get("vat_lines") or [])[:4]:
            if isinstance(ln, dict):
                vat_lines.append([ln.get("rate_pct"), ln.get("base"), ln.get("vat_amount")])

    qr = qr_map.get(doc_id)
    qr_diff = _qr_diffs(model_ext, qr)

    guard: list[str] = []
    s1_parse_ok = True
    if doc_id in pre_map:
        pre_ext, s1_parse_ok = pre_map[doc_id]
        a, b = _flat_cmp_fields(pre_ext), _flat_cmp_fields(model_ext)
        for k in ("number", "uid", "subtotal", "total", "iban", "reference", "currency"):
            if a.get(k) != b.get(k):
                guard.append(k)

    diag: dict[str, Any] = {
        "scan": bool(ocr),
        "ocrMin": ocr["ocrMin"] if ocr else None,
        "ocrLow": ocr["ocrLow"] if ocr else 0,
        "ocrRot": ocr["ocrRot"] if ocr else False,
        "vatSum": vat_sum,
        "vatOk": vat_ok,
        "vatLines": vat_lines,
        "qrPresent": qr is not None,
        "qrDiff": qr_diff,
        "guard": guard,
        "parseOk": bool(s1_parse_ok and vat_parse_ok),
    }
    if ocr and ocr.get("ocrLowBoxes"):
        diag["ocrLowBoxes"] = ocr["ocrLowBoxes"]
    return diag


def write(name: str, data: object) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / name
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{path.relative_to(ROOT)}  {path.stat().st_size / 1024:.0f} KB")


def main() -> None:
    pages = page_counts()
    ocr_stats = load_ocr_stats()
    qr_map = load_qr_map()
    vat_map = load_vat_map()
    pre_map = load_pre_repair()

    truth = read_csv(ROOT / "data" / "train.csv")
    train_model = read_csv(ROOT / "results" / "train-finetunedgenerated.csv")
    test_model = read_csv(ROOT / "results" / "submission.csv")

    missing = sorted(set(truth) - set(train_model))
    if missing:
        raise SystemExit(f"{len(missing)} train invoices have no model answer, e.g. {missing[:3]}")

    train = [
        {
            "id": doc,
            "pages": pages.get(doc, 1),
            "truth": truth[doc][0],
            "truthDisp": truth[doc][1],
            "model": train_model[doc][0],
            "modelDisp": train_model[doc][1],
            "diag": build_diag(doc, train_model[doc][0], truth[doc][0], ocr_stats, qr_map, vat_map, pre_map),
        }
        for doc in sorted(truth)
    ]
    test = [
        {
            "id": doc,
            "pages": pages.get(doc, 1),
            "model": test_model[doc][0],
            "modelDisp": test_model[doc][1],
            "diag": build_diag(doc, test_model[doc][0], test_model[doc][0], ocr_stats, qr_map, vat_map, pre_map),
        }
        for doc in sorted(test_model)
    ]

    db = sqlite3.connect(ROOT / "data" / "elsinore.sqlite")
    db.row_factory = sqlite3.Row
    vendors = [dict(r) for r in db.execute("SELECT * FROM vendors ORDER BY vendor_key")]
    blacklist = [dict(r) for r in db.execute("SELECT * FROM blacklist ORDER BY uid, iban")]
    paid = [
        dict(r)
        for r in db.execute(
            "SELECT vendor_key, invoice_number, issued_on, total, currency, paid_on "
            "FROM paid_invoices ORDER BY vendor_key, invoice_number"
        )
    ]

    write("train.json", train)
    write("test.json", test)
    write("db.json", {"vendors": vendors, "blacklist": blacklist, "paid": paid})
    print(f"train {len(train)} · test {len(test)} · vendors {len(vendors)} · blacklist {len(blacklist)} · paid {len(paid)}")


if __name__ == "__main__":
    main()
