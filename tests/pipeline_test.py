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


def test_stage2_disables_adapter_and_blocks_same_api_model(monkeypatch: Any) -> None:
    import contextlib
    import sys
    import types

    import pytest

    from src import llm_client

    called: list[str] = []

    class _FakeOpenAI:
        def __init__(self, *, base_url: str, api_key: str) -> None:
            self.chat = types.SimpleNamespace(completions=self)

        def create(self, *, model: str, messages: Any, temperature: float, max_tokens: int) -> Any:
            called.append(model)
            msg = types.SimpleNamespace(
                content='{"vat_lines": [], "vat_total": null}'
                if "tax summaries" in messages[0]["content"]
                else '{"number": null}'
            )
            return types.SimpleNamespace(choices=[types.SimpleNamespace(message=msg)])

    fake_openai = types.SimpleNamespace(OpenAI=_FakeOpenAI)
    monkeypatch.setitem(sys.modules, "openai", fake_openai)

    with pytest.raises(ValueError, match="must differ"):
        llm_client.OpenAICompatBackend(
            base_url="http://localhost:8000/v1",
            api_key="x",
            stage1_model="same-model",
            stage2_model="same-model",
        )

    api_client = llm_client.OpenAICompatBackend(
        base_url="http://localhost:8000/v1",
        api_key="x",
        stage1_model="basel-invoice-v3",
        stage2_model="swiss-ai/Apertus-v1.5-8B",
    )
    docs = [{"id": "doc-1", "split": "test", "pages_text": ["Invoice 1"]}]
    api_client.predict_stage1(docs)
    api_client.predict_stage2_vat(docs)
    assert called == ["basel-invoice-v3", "swiss-ai/Apertus-v1.5-8B"]

    adapter_events: list[str] = []

    class _FakePM:
        @contextlib.contextmanager
        def disable_adapter(self) -> Any:
            adapter_events.append("enter_disable")
            try:
                yield
            finally:
                adapter_events.append("exit_disable")

    monkeypatch.setattr(
        llm_client,
        "_generate_hybrid_peft",
        lambda pm, proc, tok, items, **kw: [{"id": items[0]["id"], "parsed": {"vat_lines": []}}],
    )
    peft_backend = object.__new__(llm_client.LocalHFPEFTBackend)
    peft_backend.pm = _FakePM()
    peft_backend.proc = None
    peft_backend.tok = None
    peft_backend.max_prompt_len = 6144
    peft_backend.predict_stage2_vat(docs)
    assert adapter_events == ["enter_disable", "exit_disable"]


def test_modal_infer_validation_and_commands(tmp_path: Path, monkeypatch: Any) -> None:
    import sys
    import types

    import pytest

    class _FakeImage:
        @staticmethod
        def debian_slim(**kw: Any) -> Any:
            return _FakeImage()

        def apt_install(self, *a: Any) -> Any:
            return self

        def pip_install(self, *a: Any) -> Any:
            return self

        def env(self, *a: Any) -> Any:
            return self

        def add_local_dir(self, *a: Any, **kw: Any) -> Any:
            return self

    class _FakeApp:
        def __init__(self, name: str) -> None:
            self.name = name

        def function(self, **kw: Any) -> Any:
            return lambda fn: fn

        def local_entrypoint(self) -> Any:
            return lambda fn: fn

    fake_modal = types.SimpleNamespace(
        App=_FakeApp,
        Image=_FakeImage,
        Volume=types.SimpleNamespace(from_name=lambda name, **kw: name),
        Secret=types.SimpleNamespace(from_name=lambda name: name),
    )
    monkeypatch.setitem(sys.modules, "modal", fake_modal)
    sys.modules.pop("src.modal_infer", None)
    from src import modal_infer

    with pytest.raises(FileNotFoundError, match="Missing invoice PDFs"):
        modal_infer._validate_local_data_dir(tmp_path / "missing", "test")

    (tmp_path / "data" / "test").mkdir(parents=True)
    (tmp_path / "data" / "test" / "doc-1.pdf").write_bytes(b"%PDF-1.4")
    with pytest.raises(FileNotFoundError, match="Missing Elsinore database"):
        modal_infer._validate_local_data_dir(tmp_path / "data", "test")

    (tmp_path / "data" / "elsinore.sqlite").write_bytes(b"")
    modal_infer._validate_local_data_dir(tmp_path / "data", "test")

    sync_cmd, pipe_cmd = modal_infer._build_remote_commands(
        split="test", use_vlm=True, out_path="/tmp/out.csv", limit=10
    )
    assert "--extra" in sync_cmd and "vlm" in sync_cmd
    assert "--use-vlm" in pipe_cmd and "--limit" in pipe_cmd and "10" in pipe_cmd
