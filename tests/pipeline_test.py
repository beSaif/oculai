"""Offline E2E smoke test for src.pipeline using a synthetic text PDF, temp SQLite DB, and mocked LLM client."""

from __future__ import annotations

import csv
import json
import sqlite3
from pathlib import Path
from typing import Any

import pandas as pd
import pymupdf

from src.pipeline import run_pipeline
from utils.metric import SubmissionReader


class _MockTwoStageClient:
    def predict_stage1(self, docs: list[dict[str, Any]]) -> list[dict[str, Any]]:
        assert len(docs) == 1
        assert "CHE-552.764.283" in "\n".join(docs[0]["pages_text"])
        return [
            {
                "id": docs[0]["id"],
                "parse_ok": True,
                "parsed": {
                    "number": "2026-0101",
                    "issued_on": "2026-05-01",
                    "due_on": "2026-05-31",
                    "currency": "CHF",
                    "issuer": {
                        "name": "Muster Dienstleistungen AG",
                        "address": {
                            "street": "Bahnhofplatz",
                            "house_number": "12",
                            "zip": "3001",
                            "city": "Bern",
                            "country": "CH",
                        },
                        "uid": "CHE-552.764.283",
                    },
                    "subtotal": 1000.0,
                    "total": 1081.0,
                    "payment": {"iban": "CH9300762011623852957", "reference": None},
                },
            }
        ]

    def predict_stage2_vat(self, docs: list[dict[str, Any]]) -> list[dict[str, Any]]:
        return [
            {
                "id": docs[0]["id"],
                "parse_ok": True,
                "parsed": {
                    "vat_lines": [{"rate_pct": 8.1, "base": 1000.0, "vat_amount": 81.0}],
                    "vat_total": 81.0,
                },
            }
        ]


def test_run_pipeline_offline_pdf_to_validated_csv(tmp_path: Path) -> None:
    data_dir = tmp_path / "data"
    (data_dir / "test").mkdir(parents=True)
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text(
        (72, 72),
        "Muster Dienstleistungen AG\nBahnhofplatz 12\n3001 Bern\nUID: CHE-552.764.283\n"
        "Invoice 2026-0101\nIssued 2026-05-01 Due 2026-05-31\nSubtotal CHF 1000.00\nVAT 8.1% 81.00\nTotal CHF 1081.00\n"
        "IBAN CH9300762011623852957\n",
    )
    doc.save(data_dir / "test" / "doc-synthetic-001.pdf")
    doc.close()

    with (data_dir / "submission.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["id", "extraction", "disposition"])
        w.writerow(["doc-synthetic-001", "{}", "not_pay"])

    conn = sqlite3.connect(data_dir / "elsinore.sqlite")
    try:
        conn.execute("CREATE TABLE vendors (vendor_key TEXT, uid TEXT, name TEXT, iban TEXT)")
        conn.execute("CREATE TABLE blacklist (uid TEXT, name TEXT, iban TEXT)")
        conn.execute("CREATE TABLE paid_invoices (vendor_key TEXT, invoice_number TEXT)")
        conn.execute(
            "INSERT INTO vendors VALUES (?, ?, ?, ?)",
            ("v-muster", "CHE-552.764.283", "Muster Dienstleistungen AG", "CH9300762011623852957"),
        )
        conn.commit()
    finally:
        conn.close()

    out_csv = tmp_path / "out_submission.csv"
    res = run_pipeline(
        data_dir=data_dir,
        cache_dir=tmp_path / "cache",
        models_dir=tmp_path / "models",
        out_csv=out_csv,
        split="test",
        llm_client=_MockTwoStageClient(),
    )
    assert res["rows"] == 1
    assert res["dispositions"] == {"pay": 1, "not_pay": 0}
    preds = SubmissionReader.read_predictions(
        pd.read_csv(out_csv, dtype=str, keep_default_na=False)
    )
    assert len(preds) == 1
    assert (
        json.loads(
            out_csv.read_text(encoding="utf-8")
            .splitlines()[1]
            .split(',"', 1)[1]
            .rsplit('",pay', 1)[0]
            .replace('""', '"')
        )["total"]
        == 1081.0
    )


def test_vlm_crop_windows_match_training_spec() -> None:
    from PIL import Image

    from src.vlm_crop import _crop_and_upscale

    img = Image.new("RGB", (1000, 2000), color="white")
    assert _crop_and_upscale(img, 0.0, 0.58, upscale=1.5).size == (1500, 1740)
    assert _crop_and_upscale(img, 0.0, 0.56, upscale=1.5).size == (1500, 1680)
    assert _crop_and_upscale(img, 0.86, 1.0, upscale=1.8).size == (1800, 504)
    assert _crop_and_upscale(img, 0.35, 1.0, upscale=1.5).size == (1500, 1950)
