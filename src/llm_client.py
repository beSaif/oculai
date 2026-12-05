"""Two-stage Apertus-v1.5-8B inference client (OpenAI LLM_BASE_URL or local Hugging Face PEFT)."""

from __future__ import annotations

import hashlib
import json
import os
import re
from pathlib import Path
from typing import Any, Protocol

DEFAULT_BASE_MODEL = "swiss-ai/Apertus-v1.5-8B"
DEFAULT_BASE_REV = "1519de0ae7f3d114879291810a58259966f64c99"
DEFAULT_ADAPTER_ID = "RishyanthReddy/apertus-artificialy-invoice-classification"
DEFAULT_ADAPTER_REV = "25162a5fb330d3acced6b72c3cf587ea03517d86"

SYSTEM_PROMPT_V3 = """Extract the fields of this Swiss or European invoice as one valid JSON object matching the exact schema below and nothing else.
Rules:
1. Copy printed strings (number, issuer.name, issuer.address fields, issuer.uid, payment.iban, payment.reference) VERBATIM from the document — NEVER autocorrect typos, doubled letters, missing letters, or transpositions (e.g. keep "Auttomatisme", "GmbHH", "Strassse"). Always output straight ASCII apostrophes (') and ignore standalone 1-3 letter decorative logo initials preceding the letterhead when absent from footer/email/QR. Copy issuer.address.city verbatim from the postal zip+city line, never replacing it with a translated country name on the following line.
2. Output null for any field that is absent, blank, blurred out, or scribbled over. Treat Beleg-Nr., Rechnungs-Nr., Faktura-Nr., Réf. facture, Document no., Fattura n., or Facture n° as the invoice number when printed. NEVER substitute delivery notes (LS-/BL-/DN-/Lieferschein/DDT), customer numbers (Ihre Kundennummer/Client ID/Code client), PO refs (Your reference/62617/13), or item/SKU codes (e.g. STE-343) for number or payment.reference (valid payment references are strictly RF... or 27-digit QRR). Never recompute a missing total from subtotal+VAT or copy subtotal when no grand-total line (Total/Amount due/Totale documento/Gesamtbetrag) is printed, and never invent an IBAN from a BIC or QRR.
3. issuer is the vendor/supplier billing Elsinore Research AG (never output Elsinore Research AG as issuer, Elsinore's buyer UID CHE-030.006.295 as issuer.uid, or Elsinore's buyer address Austrasse 39, 4052 Basel as issuer.address).
4. Treat "Pay by" / "Fälligkeit" / "Pagabile entro" / "Date d'échéance" / "DATA DI SCADENZA" as due_on. Strip trailing tax labels (MWST/TVA/IVA/VAT) from issuer.uid; only output Swiss CHE-XXX.XXX.XXX UIDs for issuer.uid (null if absent or foreign-only VAT). Dates must be YYYY-MM-DD, currency CHF or EUR, country a 2-letter ISO code. Note " | " marks column separations, [SWISS_QR_BILL_DECODED] gives exact barcode fields for unredacted QR slips, and [VLM_HEADER_FOOTER_OCR] provides zoomed header/footer verification (use it when PP-OCRv6 dropped a trailing word, postcode half, or blurred digit, while preserving genuine 1-char optical spelling typos printed in page text / QR).
Schema: {"number": str|null, "issued_on": "YYYY-MM-DD"|null, "due_on": "YYYY-MM-DD"|null, "currency": "CHF"|"EUR"|null, "issuer": {"name": str|null, "address": {"street": str|null, "house_number": str|null, "zip": str|null, "city": str|null, "country": str|null}, "uid": str|null}, "subtotal": float|null, "total": float|null, "payment": {"iban": str|null, "reference": str|null}}"""

VAT_SYSTEM_PROMPT = """You read Swiss and European invoice tax summaries and extract the printed VAT (MWST / TVA / IVA / VAT) breakdown verbatim.
Rules:
1. Read ONLY the VAT summary section near the totals — NEVER recompute VAT from subtotal * rate, and NEVER infer missing numbers.
2. Output one row per distinct VAT rate in the tax summary. If OCR repeated the same tax amount on adjacent lines (e.g. 128.19 and 128,19 for the same rate/base), emit it only once.
3. Preserve European decimal commas as floats (e.g. 8,1% -> 8.1, 1'234.50 -> 1234.5). Notice column headers often say "Rate | Base | VAT" or "MWST % | Netto | Betrag".
4. If explicit 0% / 0.00 VAT is printed, include vat_amount: 0.0. If no VAT summary appears anywhere in the text, return {"vat_lines": [], "vat_total": null}.
Output one valid JSON object and nothing else matching:
{"vat_lines": [{"rate_pct": float|null, "base": float|null, "vat_amount": float}], "vat_total": float|null}"""


class TwoStageInvoiceClient(Protocol):
    """Protocol implemented by local HF PEFT and remote OpenAI-compatible backends."""

    def predict_stage1(self, docs: list[dict[str, Any]]) -> list[dict[str, Any]]: ...

    def predict_stage2_vat(self, docs: list[dict[str, Any]]) -> list[dict[str, Any]]: ...


def _build_user_messages(
    doc_id: str, pages_text: list[str], sys_prompt: str
) -> list[dict[str, str]]:
    joined = "\n\n".join(f"--- PAGE {i + 1} ---\n{t}" for i, t in enumerate(pages_text))
    return [
        {"role": "system", "content": sys_prompt},
        {"role": "user", "content": f"Invoice ID: {doc_id}\n\n{joined}"},
    ]


def _parse_json_obj(raw: str) -> dict[str, Any] | None:
    if not raw:
        return None
    text = raw.strip()
    for suf in ("<|inner_suffix|>", "</think>", "<channel|>"):
        if suf in text:
            _, _, text = text.partition(suf)
            text = text.strip()
    m = re.search(r"\{", text)
    if not m:
        return None
    body = text[m.start() :]
    for cand in (body, re.sub(r'([,{])\s*([A-Za-z_][A-Za-z0-9_]*)\s*":', r'\1"\2":', body)):
        try:
            obj = json.loads(cand)
            return obj if isinstance(obj, dict) else None
        except json.JSONDecodeError:
            pass
    cand = re.sub(r'([,{])\s*([A-Za-z_][A-Za-z0-9_]*)\s*":', r'\1"\2":', body)
    depth = 0
    in_str = False
    esc = False
    for i, ch in enumerate(cand):
        if in_str:
            if esc:
                esc = False
            elif ch == "\\":
                esc = True
            elif ch == '"':
                in_str = False
            continue
        if ch == '"':
            in_str = True
        elif ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                try:
                    obj = json.loads(cand[: i + 1])
                    return obj if isinstance(obj, dict) else None
                except json.JSONDecodeError:
                    return None
    return None


def _fit_user_head_tail(
    proc: Any, tok: Any, sys_content: str, user_content: str, max_prompt_tokens: int
) -> str:
    """Trim ONLY middle interior lines when needed so header and footer/QR stay 100% intact."""
    msgs = [{"role": "system", "content": sys_content}, {"role": "user", "content": user_content}]
    try:
        txt = proc.apply_chat_template(
            msgs, tokenize=False, add_generation_prompt=True, enable_thinking=False
        )
    except TypeError:
        txt = proc.apply_chat_template(msgs, tokenize=False, add_generation_prompt=True)
    ids = tok.encode(txt, add_special_tokens=False)
    if len(ids) <= max_prompt_tokens:
        return txt

    user_ids = tok.encode(user_content, add_special_tokens=False)
    overhead = len(ids) - len(user_ids)
    budget = max(256, max_prompt_tokens - overhead - 20)
    head_n = int(budget * 0.42)
    tail_n = max(64, budget - head_n)
    trimmed_user = (
        tok.decode(user_ids[:head_n], skip_special_tokens=False)
        + "\n\n...[MIDDLE_LINE_ITEMS_TRUNCATED]...\n\n"
        + tok.decode(user_ids[-tail_n:], skip_special_tokens=False)
    )
    msgs2 = [{"role": "system", "content": sys_content}, {"role": "user", "content": trimmed_user}]
    try:
        return proc.apply_chat_template(
            msgs2, tokenize=False, add_generation_prompt=True, enable_thinking=False
        )
    except TypeError:
        return proc.apply_chat_template(msgs2, tokenize=False, add_generation_prompt=True)


def _generate_hybrid_peft(
    pm: Any,
    proc: Any,
    tok: Any,
    items: list[dict[str, Any]],
    *,
    max_prompt_len: int = 6144,
    max_new_tokens: int = 340,
    batch_short_thresh: int = 2400,
) -> list[dict[str, Any]]:
    """Run length-bucketed greedy generation with batch=1 repetition-penalty retry on parse errors."""
    import torch

    pm.eval()
    pm.config.use_cache = True
    tok.padding_side = "left"
    vram_gb = (
        torch.cuda.get_device_properties(0).total_memory / 1024**3
        if torch.cuda.is_available()
        else 40.0
    )
    big_gpu = vram_gb >= 70.0
    short_thresh = max(batch_short_thresh, 4800) if big_gpu else batch_short_thresh
    short_bs = 8 if big_gpu else 4
    mid_bs = 4 if big_gpu else 1

    rendered = []
    for idx, item in enumerate(items):
        msgs = item["messages"][:2]
        txt = _fit_user_head_tail(proc, tok, msgs[0]["content"], msgs[1]["content"], max_prompt_len)
        rendered.append((idx, len(msgs[1]["content"]), txt))

    long_items = sorted([r for r in rendered if r[1] >= 8000], key=lambda x: x[1], reverse=True)
    mid_items = sorted(
        [r for r in rendered if short_thresh <= r[1] < 8000], key=lambda x: x[1], reverse=True
    )
    short_items = sorted(
        [r for r in rendered if r[1] < short_thresh], key=lambda x: x[1], reverse=True
    )
    groups: list[list[tuple[int, int, str]]] = [[r] for r in long_items]
    for i in range(0, len(mid_items), mid_bs):
        groups.append(mid_items[i : i + mid_bs])
    for i in range(0, len(short_items), short_bs):
        groups.append(short_items[i : i + short_bs])

    out_by_idx: dict[int, dict[str, Any]] = {}
    for chunk in groups:
        enc = tok(
            [c[2] for c in chunk], return_tensors="pt", padding=True, add_special_tokens=False
        ).to(pm.device)
        n_in = int(enc["input_ids"].shape[1])
        with torch.inference_mode():
            gen = pm.generate(
                **enc,
                max_new_tokens=max_new_tokens,
                do_sample=False,
                use_cache=True,
                pad_token_id=tok.pad_token_id,
                eos_token_id=tok.eos_token_id,
            )
        for row_i, (orig_idx, _, txt) in enumerate(chunk):
            raw = tok.decode(gen[row_i, n_in:], skip_special_tokens=True).strip()
            parsed = _parse_json_obj(raw)
            if parsed is None:
                enc1 = tok([txt], return_tensors="pt", add_special_tokens=False).to(pm.device)
                n1 = int(enc1["input_ids"].shape[1])
                with torch.inference_mode():
                    gen1 = pm.generate(
                        **enc1,
                        max_new_tokens=max_new_tokens,
                        do_sample=False,
                        repetition_penalty=1.08,
                        use_cache=True,
                        pad_token_id=tok.pad_token_id,
                        eos_token_id=tok.eos_token_id,
                    )
                raw = tok.decode(gen1[0, n1:], skip_special_tokens=True).strip()
                parsed = _parse_json_obj(raw)
            out_by_idx[orig_idx] = {
                "id": items[orig_idx]["id"],
                "meta": items[orig_idx].get("meta", {}),
                "parse_ok": parsed is not None,
                "parsed": parsed,
                "raw_text": raw,
            }
    return [out_by_idx[i] for i in range(len(items))]


def verify_hf_adapter_digest(adapter_id: str, adapter_rev: str) -> Path:
    """Download pinned HF PEFT adapter directory and verify its adapter_model.safetensors SHA-256."""
    from huggingface_hub import snapshot_download

    local_dir = Path(snapshot_download(repo_id=adapter_id, revision=adapter_rev))
    manifest_path = local_dir / "manifest.json"
    weights_path = local_dir / "adapter_model.safetensors"
    if not weights_path.is_file():
        raise FileNotFoundError(f"Missing adapter_model.safetensors in {local_dir}")
    if manifest_path.is_file():
        expected = json.loads(manifest_path.read_text(encoding="utf-8")).get("adapter_sha256")
        if expected:
            actual = hashlib.sha256(weights_path.read_bytes()).hexdigest()
            if actual != expected:
                raise RuntimeError(f"Adapter SHA-256 mismatch: expected {expected}, got {actual}")
    return local_dir


class LocalHFPEFTBackend:
    """Run Stage-1 (LoRA enabled) and Stage-2 VAT (base model, adapter disabled) on local GPU."""

    def __init__(
        self,
        *,
        base_model_id: str = DEFAULT_BASE_MODEL,
        base_rev: str = DEFAULT_BASE_REV,
        adapter_id: str = DEFAULT_ADAPTER_ID,
        adapter_rev: str = DEFAULT_ADAPTER_REV,
        max_prompt_len: int = 6144,
    ) -> None:
        try:
            import torch
            from peft import PeftModel
            from transformers import AutoModelForImageTextToText, AutoProcessor, AutoTokenizer
        except ImportError as exc:
            raise ImportError(
                "Local HF PEFT inference requires optional 'gpu' dependencies. Install with: uv sync --extra gpu"
            ) from exc

        if not torch.cuda.is_available():
            raise RuntimeError(
                "Local Apertus-v1.5-8B inference requires a CUDA GPU (~20+ GB VRAM). "
                "On CPU, run `python -m src.pipeline --prep-only` or point `LLM_BASE_URL` to a vLLM/CSCS endpoint."
            )

        adapter_dir = Path(adapter_id)
        if not adapter_dir.is_dir():
            adapter_dir = verify_hf_adapter_digest(adapter_id, adapter_rev)

        self.max_prompt_len = max_prompt_len
        self.proc = AutoProcessor.from_pretrained(base_model_id, revision=base_rev)
        self.tok = AutoTokenizer.from_pretrained(base_model_id, revision=base_rev)
        if self.tok.pad_token_id is None:
            self.tok.pad_token = self.tok.eos_token
        base = AutoModelForImageTextToText.from_pretrained(
            base_model_id,
            revision=base_rev,
            dtype=torch.bfloat16,
            device_map="cuda:0",
            use_kernels=False,
        )
        self.pm = PeftModel.from_pretrained(base, str(adapter_dir)).eval()

    def predict_stage1(self, docs: list[dict[str, Any]]) -> list[dict[str, Any]]:
        items = [
            {
                "id": d["id"],
                "messages": _build_user_messages(d["id"], d["pages_text"], SYSTEM_PROMPT_V3),
                "meta": {"split": d.get("split", "test")},
            }
            for d in docs
        ]
        return _generate_hybrid_peft(
            self.pm,
            self.proc,
            self.tok,
            items,
            max_prompt_len=self.max_prompt_len,
            max_new_tokens=340,
        )

    def predict_stage2_vat(self, docs: list[dict[str, Any]]) -> list[dict[str, Any]]:
        items = [
            {
                "id": d["id"],
                "messages": _build_user_messages(d["id"], d["pages_text"], VAT_SYSTEM_PROMPT),
                "meta": {"split": d.get("split", "test")},
            }
            for d in docs
        ]
        with self.pm.disable_adapter():
            return _generate_hybrid_peft(
                self.pm,
                self.proc,
                self.tok,
                items,
                max_prompt_len=self.max_prompt_len,
                max_new_tokens=160,
                batch_short_thresh=2000,
            )


class OpenAICompatBackend:
    """Two-stage client for LLM_BASE_URL OpenAI-compatible servers (e.g. vLLM --enable-lora or CSCS Gateway)."""

    def __init__(
        self,
        *,
        base_url: str,
        api_key: str,
        stage1_model: str,
        stage2_model: str | None = None,
        max_prompt_chars: int = 24000,
    ) -> None:
        try:
            from openai import OpenAI
        except ImportError as exc:
            raise ImportError(
                "LLM_BASE_URL mode requires optional 'api' extra. Install with: uv sync --extra api"
            ) from exc

        self.client = OpenAI(base_url=base_url, api_key=api_key or "not-required")
        self.stage1_model = stage1_model
        self.stage2_model = stage2_model or DEFAULT_BASE_MODEL
        if self.stage1_model == self.stage2_model:
            raise ValueError(
                "Stage 2 VAT model (LLM_BASE_MODEL) must differ from Stage 1 LoRA adapter (LLM_NAME); "
                f"both resolved to {self.stage1_model!r}."
            )
        self.max_prompt_chars = max_prompt_chars

    def _fit_chars(self, user_content: str) -> str:
        if len(user_content) <= self.max_prompt_chars:
            return user_content
        head = int(self.max_prompt_chars * 0.42)
        tail = self.max_prompt_chars - head - 40
        return (
            user_content[:head]
            + "\n\n...[MIDDLE_LINE_ITEMS_TRUNCATED]...\n\n"
            + user_content[-tail:]
        )

    def _call_batch(
        self,
        docs: list[dict[str, Any]],
        *,
        model: str,
        sys_prompt: str,
        max_tokens: int,
    ) -> list[dict[str, Any]]:
        results: list[dict[str, Any]] = []
        for d in docs:
            msgs = _build_user_messages(d["id"], d["pages_text"], sys_prompt)
            msgs[1]["content"] = self._fit_chars(msgs[1]["content"])
            resp = self.client.chat.completions.create(
                model=model,
                messages=msgs,  # type: ignore[arg-type]
                temperature=0.0,
                max_tokens=max_tokens,
            )
            raw = (resp.choices[0].message.content or "").strip()
            parsed = _parse_json_obj(raw)
            results.append(
                {
                    "id": d["id"],
                    "meta": {"split": d.get("split", "test")},
                    "parse_ok": parsed is not None,
                    "parsed": parsed,
                    "raw_text": raw,
                }
            )
        return results

    def predict_stage1(self, docs: list[dict[str, Any]]) -> list[dict[str, Any]]:
        return self._call_batch(
            docs, model=self.stage1_model, sys_prompt=SYSTEM_PROMPT_V3, max_tokens=340
        )

    def predict_stage2_vat(self, docs: list[dict[str, Any]]) -> list[dict[str, Any]]:
        return self._call_batch(
            docs, model=self.stage2_model, sys_prompt=VAT_SYSTEM_PROMPT, max_tokens=160
        )


def build_llm_client(
    *,
    base_model: str = DEFAULT_BASE_MODEL,
    base_rev: str = DEFAULT_BASE_REV,
    adapter_id: str = DEFAULT_ADAPTER_ID,
    adapter_rev: str = DEFAULT_ADAPTER_REV,
) -> TwoStageInvoiceClient:
    """Select OpenAI endpoint when LLM_BASE_URL is configured; otherwise load pinned HF PEFT locally."""
    base_url = os.environ.get("LLM_BASE_URL", "").strip()
    if base_url:
        stage1_model = os.environ.get("LLM_NAME", "").strip() or "basel-invoice-v3"
        stage2_model = os.environ.get("LLM_BASE_MODEL", "").strip() or base_model
        api_key = os.environ.get("LLM_API_KEY", "").strip()
        return OpenAICompatBackend(
            base_url=base_url,
            api_key=api_key,
            stage1_model=stage1_model,
            stage2_model=stage2_model,
        )
    return LocalHFPEFTBackend(
        base_model_id=base_model,
        base_rev=base_rev,
        adapter_id=adapter_id,
        adapter_rev=adapter_rev,
    )


__all__ = [
    "DEFAULT_ADAPTER_ID",
    "DEFAULT_ADAPTER_REV",
    "DEFAULT_BASE_MODEL",
    "DEFAULT_BASE_REV",
    "SYSTEM_PROMPT_V3",
    "VAT_SYSTEM_PROMPT",
    "LocalHFPEFTBackend",
    "OpenAICompatBackend",
    "TwoStageInvoiceClient",
    "build_llm_client",
    "verify_hf_adapter_digest",
]
