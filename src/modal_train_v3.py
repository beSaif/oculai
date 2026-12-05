"""Path B v2 LoRA BF16 training + OOF 5-fold grouped CV + 400-doc refit on Modal L40S."""

from __future__ import annotations

import json
import math
import random
import re
import time
from pathlib import Path
from typing import Any

import modal

APP = modal.App("basel-artificialy-v3-sft")
VOL = modal.Volume.from_name("hack-apertus")

GPU_IMAGE = (
    modal.Image.debian_slim(python_version="3.12")
    .pip_install(
        "torch==2.15.0",
        "torchvision==0.29.2",
        "transformers==5.25.0",
        "accelerate==1.16.0",
        "peft==0.22.0",
        "huggingface_hub[hf_xet]==2.4.0",
        "safetensors==0.8.0",
        "sentencepiece==0.2.3",
        "pillow==13.0.0",
        "pydantic==2.14.4",
    )
    .env(
        {
            "HF_HUB_OFFLINE": "1",
            "TRANSFORMERS_OFFLINE": "1",
            "HF_HOME": "/tmp/hf_offline",
            "PYTORCH_CUDA_ALLOC_CONF": "expandable_segments:True",
            "PYTHONUNBUFFERED": "1",
        }
    )
    .add_local_dir("cache/v3_folds", "/root/data/v3_folds")
    .add_local_file("cache/ocr_v3_vlm.jsonl", "/root/data/ocr_v3_vlm.jsonl")
)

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
3. Convert printed numbers to plain JSON floats (remove CHF/EUR/Fr./€, apostrophes ', and convert decimal commas like 128,19 to 128.19).
4. If explicit 0% / 0.00 VAT is printed, include vat_amount: 0.0. If no VAT summary appears anywhere in the text, return {"vat_lines": [], "vat_total": null}.
5. Respond with strictly one valid JSON object and nothing else:
{"vat_lines": [{"rate_pct": float|null, "base": float|null, "vat_amount": float}], "vat_total": float|null}"""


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
    """Trim ONLY middle interior lines of user_content when needed so header and footer/QR stay 100% intact."""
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

    # Compute overhead and preserve 55% head + 45% tail of user text tokens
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


def _encode_sft_v2(
    proc: Any, tok: Any, msgs: list[dict[str, str]], max_seq_len: int
) -> dict[str, Any]:
    sys_content = msgs[0]["content"]
    user_content = msgs[1]["content"]
    asst_content = msgs[2]["content"]

    msgs_full = [
        {"role": "system", "content": sys_content},
        {"role": "user", "content": user_content},
        {"role": "assistant", "content": asst_content},
    ]
    try:
        full_txt = proc.apply_chat_template(
            msgs_full, tokenize=False, add_generation_prompt=False, enable_thinking=False
        )
    except TypeError:
        full_txt = proc.apply_chat_template(msgs_full, tokenize=False, add_generation_prompt=False)
    full_ids_raw = [int(x) for x in tok.encode(full_txt, add_special_tokens=False)]
    if not full_ids_raw or full_ids_raw[-1] != tok.eos_token_id:
        full_ids_raw.append(int(tok.eos_token_id))

    try:
        orig_prompt_txt = proc.apply_chat_template(
            msgs_full[:2], tokenize=False, add_generation_prompt=True, enable_thinking=False
        )
    except TypeError:
        orig_prompt_txt = proc.apply_chat_template(
            msgs_full[:2], tokenize=False, add_generation_prompt=True
        )
    orig_prompt_ids = [int(x) for x in tok.encode(orig_prompt_txt, add_special_tokens=False)]
    assert full_ids_raw[: len(orig_prompt_ids)] == orig_prompt_ids, (
        "Prompt/full chat template prefix mismatch"
    )

    if len(full_ids_raw) <= max_seq_len:
        return {"input_ids": full_ids_raw, "n_prompt": len(orig_prompt_ids)}

    asst_suffix_ids = full_ids_raw[len(orig_prompt_ids) :]
    max_prompt_tok = min(max_seq_len - 384, max(256, max_seq_len - len(asst_suffix_ids)))
    prompt_txt = _fit_user_head_tail(proc, tok, sys_content, user_content, max_prompt_tok)
    prompt_ids = [int(x) for x in tok.encode(prompt_txt, add_special_tokens=False)]
    if len(prompt_ids) > max_prompt_tok:
        # Preserve head + trailing assistant turn prefix tokens intact
        suffix_keep = min(32, len(prompt_ids))
        prompt_ids = prompt_ids[: max_prompt_tok - suffix_keep] + prompt_ids[-suffix_keep:]
    return {"input_ids": prompt_ids + asst_suffix_ids, "n_prompt": len(prompt_ids)}


def _answer_loss(pm: Any, ex: dict[str, Any], *, reduction: str = "mean") -> tuple[Any, int]:
    import torch
    import torch.nn.functional as F

    ids = torch.tensor([ex["input_ids"]], dtype=torch.long, device="cuda:0")
    n_prompt = int(ex["n_prompt"])
    n_ans = ids.shape[1] - n_prompt
    out = pm(
        input_ids=ids,
        attention_mask=ids.new_ones(ids.shape),
        logits_to_keep=n_ans + 1,
        use_cache=False,
    )
    logits = out.logits[0, :-1].float()
    loss = F.cross_entropy(logits, ids[0, n_prompt:], reduction=reduction)
    return loss, n_ans


def _answer_loss_pair(pm: Any, exs: list[dict[str, Any]], pad_id: int) -> tuple[Any, int]:
    """Exact assistant-only sum cross-entropy over 1 or 2 length-matched sequences."""
    import torch
    import torch.nn.functional as F

    if len(exs) == 1:
        return _answer_loss(pm, exs[0], reduction="sum")

    max_l = max(len(ex["input_ids"]) for ex in exs)
    ids = torch.full((len(exs), max_l), pad_id, dtype=torch.long, device="cuda:0")
    attn = torch.zeros((len(exs), max_l), dtype=torch.long, device="cuda:0")
    labels = torch.full((len(exs), max_l - 1), -100, dtype=torch.long, device="cuda:0")
    min_np = max_l
    total_ans = 0
    for b, ex in enumerate(exs):
        seq = ex["input_ids"]
        seq_len = len(seq)
        np_len = int(ex["n_prompt"])
        ids[b, :seq_len] = torch.tensor(seq, dtype=torch.long, device="cuda:0")
        attn[b, :seq_len] = 1
        labels[b, np_len - 1 : seq_len - 1] = ids[b, np_len:seq_len]
        min_np = min(min_np, np_len - 1)
        total_ans += seq_len - np_len

    out = pm(input_ids=ids, attention_mask=attn, use_cache=False)
    logits = out.logits[:, min_np:-1].float()
    lbl = labels[:, min_np:]
    loss_sum = F.cross_entropy(
        logits.reshape(-1, logits.shape[-1]), lbl.reshape(-1), ignore_index=-100, reduction="sum"
    )
    return loss_sum, total_ans


def _cosine_with_min_lr_factor(
    step: int, total_steps: int, warmup_steps: int, min_lr_rate: float = 0.1
) -> float:
    if step < warmup_steps:
        return float(step + 1) / float(max(1, warmup_steps))
    progress = float(step - warmup_steps) / float(max(1, total_steps - warmup_steps))
    progress = min(1.0, max(0.0, progress))
    cosine = 0.5 * (1.0 + math.cos(math.pi * progress))
    return min_lr_rate + (1.0 - min_lr_rate) * cosine


def _eval_val_loss(pm: Any, val_items: list[dict[str, Any]]) -> float:
    import torch

    pm.eval()
    total_loss = 0.0
    total_toks = 0
    with torch.inference_mode():
        for ex in val_items:
            loss_sum, cnt = _answer_loss(pm, ex, reduction="sum")
            total_loss += float(loss_sum.item())
            total_toks += cnt
    return total_loss / max(1, total_toks)


def _generate_hybrid_v2(
    pm: Any,
    proc: Any,
    tok: Any,
    items: list[dict[str, Any]],
    *,
    max_prompt_len: int = 6144,
    max_new_tokens: int = 340,
    batch_short_thresh: int = 2400,
) -> list[dict[str, Any]]:
    """Run length-bucketed greedy generation (scales up on 80GB+ GPUs) with batch=1 rep-penalty retry."""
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
        ).to("cuda:0")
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
                enc1 = tok([txt], return_tensors="pt", add_special_tokens=False).to("cuda:0")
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


def _quick_val_field_score(preds: list[dict[str, Any]], golds: list[dict[str, Any]]) -> float:
    hits, total = 0, 0
    for p, g in zip(preds, golds):
        g_obj = json.loads(g["messages"][2]["content"])
        p_obj = p.get("parsed") or {}
        for k in ("number", "issued_on", "due_on", "currency", "subtotal", "total"):
            total += 1
            if p_obj.get(k) == g_obj.get(k):
                hits += 1
        for k in ("iban", "reference"):
            total += 1
            if ((p_obj.get("payment") or {}).get(k)) == ((g_obj.get("payment") or {}).get(k)):
                hits += 1
        pi, gi = (p_obj.get("issuer") or {}), (g_obj.get("issuer") or {})
        for k in ("name", "uid"):
            total += 1
            if pi.get(k) == gi.get(k):
                hits += 1
        pa, ga = (pi.get("address") or {}), (gi.get("address") or {})
        for k in ("street", "house_number", "zip", "city", "country"):
            total += 1
            if pa.get(k) == ga.get(k):
                hits += 1
    return hits / max(1, total)


@APP.function(
    image=GPU_IMAGE,
    volumes={"/vol": VOL},
    gpu="H100",
    cpu=(4, 4),
    memory=(32768, 32768),
    timeout=7200,
    max_containers=5,
    block_network=True,
)
def train_v2_job(
    fold: int = 0,
    run_tag: str = "v3-r16-lr1e4",
    r: int = 16,
    epochs: int = 3,
    lr: float = 1.0e-4,
    grad_accum: int = 8,
    max_seq_len: int = 4096,
    seed: int = 42,
    eval_only: bool = False,
) -> dict[str, Any]:
    import torch
    from peft import LoraConfig, PeftModel, get_peft_model
    from transformers import AutoModelForImageTextToText, AutoProcessor, AutoTokenizer

    random.seed(seed)
    torch.manual_seed(seed)
    torch.cuda.manual_seed_all(seed)

    run_dir = Path(f"/vol/kaggle_art/runs/{run_tag}/fold_{fold}")
    preds_dir = run_dir / "preds"
    if (
        eval_only
        and fold >= 0
        and all(
            (preds_dir / f).is_file()
            for f in ("val_ep2.jsonl", "val_ep3.jsonl", "val_noisy.jsonl", "stage2_vat.jsonl")
        )
    ):
        print(f"[fold={fold}] Found cached preds in {preds_dir}, skipping inference.", flush=True)
        val_ep2 = [
            json.loads(l)
            for l in (preds_dir / "val_ep2.jsonl").read_text(encoding="utf-8").splitlines()
            if l.strip()
        ]
        val_ep3 = [
            json.loads(l)
            for l in (preds_dir / "val_ep3.jsonl").read_text(encoding="utf-8").splitlines()
            if l.strip()
        ]
        noisy_p = [
            json.loads(l)
            for l in (preds_dir / "val_noisy.jsonl").read_text(encoding="utf-8").splitlines()
            if l.strip()
        ]
        vat_p = [
            json.loads(l)
            for l in (preds_dir / "stage2_vat.jsonl").read_text(encoding="utf-8").splitlines()
            if l.strip()
        ]
        return {
            "fold": fold,
            "run_tag": run_tag,
            "trainable_params": 0,
            "train_s": 0.0,
            "eval_s": 0.0,
            "peak_vram_gib": 0.0,
            "epoch_metrics": [],
            "quick_val_field_acc": {},
            "best_epoch": epochs,
            "val_ep2": val_ep2,
            "val_ep3": val_ep3,
            "val_noisy": noisy_p,
            "test_preds": [],
            "vat_preds": vat_p,
        }

    base_dir = "/vol/models/apertus-1.5-8b"
    proc = AutoProcessor.from_pretrained(base_dir, local_files_only=True)
    tok = getattr(proc, "tokenizer", None) or AutoTokenizer.from_pretrained(
        base_dir, local_files_only=True
    )
    if tok.pad_token_id is None:
        tok.pad_token = tok.eos_token
    tok.padding_side = "right"

    fdir = Path("/root/data/v3_folds")
    ocr_all = [
        json.loads(l)
        for l in Path("/root/data/ocr_v3_vlm.jsonl").read_text(encoding="utf-8").splitlines()
        if l.strip()
    ]
    ocr_map = {d["id"]: d for d in ocr_all}

    if fold >= 0:
        train_raw = [
            json.loads(l)
            for l in (fdir / f"fold_{fold}_train.jsonl").read_text(encoding="utf-8").splitlines()
            if l.strip()
        ]
        val_raw = [
            json.loads(l)
            for l in (fdir / f"fold_{fold}_val.jsonl").read_text(encoding="utf-8").splitlines()
            if l.strip()
        ]
        noisy_raw = [
            json.loads(l)
            for l in (fdir / f"fold_{fold}_noisy.jsonl").read_text(encoding="utf-8").splitlines()
            if l.strip()
        ]
        eval_vat_docs = [ocr_map[r["id"]] for r in val_raw]
    else:
        train_raw = [
            json.loads(l)
            for l in (fdir / "full400_train.jsonl").read_text(encoding="utf-8").splitlines()
            if l.strip()
        ]
        val_raw = []
        noisy_raw = []
        eval_vat_docs = [d for d in ocr_all if d["split"] == "test"]

    test_items = [
        {
            "id": d["id"],
            "messages": _build_user_messages(d["id"], d["pages_text"], SYSTEM_PROMPT_V3),
            "meta": {"split": "test"},
        }
        for d in ocr_all
        if d["split"] == "test"
    ]

    base_model = AutoModelForImageTextToText.from_pretrained(
        base_dir,
        dtype=torch.bfloat16,
        device_map="cuda:0",
        use_kernels=False,
        local_files_only=True,
    )
    epoch_metrics: list[dict[str, Any]] = []
    n_trainable = 0
    train_s = 0.0

    if eval_only:
        ckpt_last = run_dir / f"epoch_{epochs}"
        pm = PeftModel.from_pretrained(base_model, str(ckpt_last))
        pm.eval()
    else:
        train_enc = [_encode_sft_v2(proc, tok, row["messages"], max_seq_len) for row in train_raw]
        val_enc = [_encode_sft_v2(proc, tok, row["messages"], max_seq_len) for row in val_raw]
        max_tok_len = max(
            max((len(x["input_ids"]) for x in train_enc), default=0),
            max((len(x["input_ids"]) for x in val_enc), default=0),
        )
        print(
            f"[fold={fold}] Encoded train={len(train_enc)}, val={len(val_enc)}, max_tok_len={max_tok_len}",
            flush=True,
        )

        vram_gb = torch.cuda.get_device_properties(0).total_memory / 1024**3
        use_ckpt = vram_gb < 70.0
        base_model.config.use_cache = False
        if use_ckpt:
            base_model.gradient_checkpointing_enable(
                gradient_checkpointing_kwargs={"use_reentrant": False}
            )
        base_model.enable_input_require_grads()

        lora_cfg = LoraConfig(
            r=r,
            lora_alpha=2 * r,
            lora_dropout=0.05,
            bias="none",
            task_type="CAUSAL_LM",
            target_modules=r".*(language_model|text_model|model\.layers).*\.(q_proj|k_proj|v_proj|o_proj|up_proj|down_proj)$",
        )
        pm = get_peft_model(base_model, lora_cfg)
        trainable = [p for p in pm.parameters() if p.requires_grad]
        n_trainable = sum(p.numel() for p in trainable)
        pm.train()
        pm.config.use_cache = False
        torch.cuda.reset_peak_memory_stats()

        smoke_len = min(max_seq_len, max(max_tok_len, 3584))
        dummy_ex = {"input_ids": [int(tok.eos_token_id)] * smoke_len, "n_prompt": smoke_len - 180}
        try:
            dummy_loss, _ = _answer_loss(pm, dummy_ex, reduction="mean")
            dummy_loss.backward()
        except torch.cuda.OutOfMemoryError:
            pm.zero_grad(set_to_none=True)
            torch.cuda.empty_cache()
            base_model.gradient_checkpointing_enable(
                gradient_checkpointing_kwargs={"use_reentrant": False}
            )
            use_ckpt = True
            dummy_loss, _ = _answer_loss(pm, dummy_ex, reduction="mean")
            dummy_loss.backward()
        pm.zero_grad(set_to_none=True)
        del dummy_loss
        torch.cuda.empty_cache()

        micro_bs = 1
        if vram_gb >= 70.0 and not use_ckpt:
            pair_len = min(2800, smoke_len)
            pair_dummy = {
                "input_ids": [int(tok.eos_token_id)] * pair_len,
                "n_prompt": pair_len - 180,
            }
            try:
                p_loss, _ = _answer_loss_pair(pm, [pair_dummy, pair_dummy], int(tok.pad_token_id))
                (p_loss / 360.0).backward()
                micro_bs = 2
                del p_loss
            except torch.cuda.OutOfMemoryError:
                micro_bs = 1
            pm.zero_grad(set_to_none=True)
            torch.cuda.empty_cache()
        print(
            f"[fold={fold}] OOM smoke@len={smoke_len} passed (grad_ckpt={use_ckpt}, micro_bs={micro_bs}, peak={torch.cuda.max_memory_allocated() / 1024**3:.2f} GiB)",
            flush=True,
        )

        steps_per_epoch = math.ceil(len(train_enc) / grad_accum)
        total_steps = steps_per_epoch * epochs
        warmup_steps = max(2, round(0.05 * total_steps))
        opt = torch.optim.AdamW(trainable, lr=lr, weight_decay=0.01)

        run_dir.mkdir(parents=True, exist_ok=True)
        global_step = 0
        t0_train = time.perf_counter()

        for ep in range(1, epochs + 1):
            pm.train()
            pm.config.use_cache = False
            tok.padding_side = "right"
            shuffled = list(train_enc)
            random.Random(seed + ep).shuffle(shuffled)
            ep_loss_sum, ep_toks, ep_t0 = 0.0, 0, time.perf_counter()

            for g_idx in range(0, len(shuffled), grad_accum):
                chunk = shuffled[g_idx : g_idx + grad_accum]
                total_toks = sum(len(ex["input_ids"]) - int(ex["n_prompt"]) for ex in chunk)
                opt.zero_grad(set_to_none=True)
                chunk_loss = 0.0
                if micro_bs == 2:
                    short_ex = sorted(
                        [e for e in chunk if len(e["input_ids"]) <= 2800],
                        key=lambda e: len(e["input_ids"]),
                    )
                    long_ex = [e for e in chunk if len(e["input_ids"]) > 2800]
                    sub_batches = [short_ex[j : j + 2] for j in range(0, len(short_ex), 2)] + [
                        [e] for e in long_ex
                    ]
                else:
                    sub_batches = [[e] for e in chunk]
                for sb in sub_batches:
                    loss_sum, _ = _answer_loss_pair(pm, sb, int(tok.pad_token_id))
                    (loss_sum / max(1, total_toks)).backward()
                    chunk_loss += float(loss_sum.item())
                gn = torch.nn.utils.clip_grad_norm_(trainable, 1.0).item()
                if not math.isfinite(gn):
                    raise RuntimeError(f"Non-finite grad norm at step {global_step}: {gn}")
                lr_mult = _cosine_with_min_lr_factor(global_step, total_steps, warmup_steps, 0.1)
                for pg in opt.param_groups:
                    pg["lr"] = lr * lr_mult
                opt.step()
                global_step += 1
                ep_loss_sum += chunk_loss
                ep_toks += total_toks

            val_loss = _eval_val_loss(pm, val_enc) if val_enc else 0.0
            ckpt_dir = run_dir / f"epoch_{ep}"
            ckpt_dir.mkdir(parents=True, exist_ok=True)
            pm.save_pretrained(str(ckpt_dir), safe_serialization=True)
            VOL.commit()
            rec = {
                "epoch": ep,
                "steps": global_step,
                "train_loss": round(ep_loss_sum / max(1, ep_toks), 4),
                "val_loss": round(val_loss, 4),
                "epoch_s": round(time.perf_counter() - ep_t0, 1),
            }
            epoch_metrics.append(rec)
            print(f"[fold={fold}] Epoch {ep} done: {rec}", flush=True)

        train_s = round(time.perf_counter() - t0_train, 1)
        opt.zero_grad(set_to_none=True)
        del opt
        torch.cuda.empty_cache()

    t0_eval = time.perf_counter()
    preds_dir.mkdir(parents=True, exist_ok=True)

    val_preds_ep3: list[dict[str, Any]] = []
    val_preds_ep2: list[dict[str, Any]] = []
    noisy_preds: list[dict[str, Any]] = []
    test_preds: list[dict[str, Any]] = []
    test_ep2: list[dict[str, Any]] = []
    best_ep = epochs

    if fold >= 0:
        val_preds_ep3 = _generate_hybrid_v2(pm, proc, tok, val_raw, max_new_tokens=340)
        pm.load_adapter(str(run_dir / "epoch_2"), adapter_name="ep2")
        pm.set_adapter("ep2")
        val_preds_ep2 = _generate_hybrid_v2(pm, proc, tok, val_raw, max_new_tokens=340)
        s2 = _quick_val_field_score(val_preds_ep2, val_raw)
        s3 = _quick_val_field_score(val_preds_ep3, val_raw)
        best_ep = 2 if s2 > s3 else 3
        pm.set_adapter("ep2" if best_ep == 2 else "default")
        print(
            f"[fold={fold}] Quick val field acc: ep2={s2:.4f}, ep3={s3:.4f} -> best={best_ep}",
            flush=True,
        )
        noisy_preds = _generate_hybrid_v2(pm, proc, tok, noisy_raw, max_new_tokens=340)
    else:
        s2, s3 = 0.0, 0.0
        test_preds = _generate_hybrid_v2(pm, proc, tok, test_items, max_new_tokens=340)
        if epochs >= 3 and (run_dir / "epoch_2").is_dir():
            pm.load_adapter(str(run_dir / "epoch_2"), adapter_name="ep2")
            pm.set_adapter("ep2")
            test_ep2 = _generate_hybrid_v2(pm, proc, tok, test_items, max_new_tokens=340)
            pm.set_adapter("default")

    # Stage 2 VAT summary extraction (base Apertus-v1.5-8B with adapter disabled)
    vat_items = [
        {
            "id": d["id"],
            "messages": _build_user_messages(d["id"], d["pages_text"], VAT_SYSTEM_PROMPT),
            "meta": {},
        }
        for d in eval_vat_docs
    ]
    with pm.disable_adapter():
        vat_preds = _generate_hybrid_v2(
            pm, proc, tok, vat_items, max_new_tokens=160, batch_short_thresh=2000
        )

    (preds_dir / "stage2_vat.jsonl").write_text(
        "\n".join(json.dumps(r, ensure_ascii=False) for r in vat_preds) + "\n", encoding="utf-8"
    )
    if fold >= 0:
        (preds_dir / "val_ep2.jsonl").write_text(
            "\n".join(json.dumps(r, ensure_ascii=False) for r in val_preds_ep2) + "\n",
            encoding="utf-8",
        )
        (preds_dir / "val_ep3.jsonl").write_text(
            "\n".join(json.dumps(r, ensure_ascii=False) for r in val_preds_ep3) + "\n",
            encoding="utf-8",
        )
        (preds_dir / "val_noisy.jsonl").write_text(
            "\n".join(json.dumps(r, ensure_ascii=False) for r in noisy_preds) + "\n",
            encoding="utf-8",
        )
    else:
        (preds_dir / "test_preds.jsonl").write_text(
            "\n".join(json.dumps(r, ensure_ascii=False) for r in test_preds) + "\n",
            encoding="utf-8",
        )
        if test_ep2:
            (preds_dir / "test_ep2_preds.jsonl").write_text(
                "\n".join(json.dumps(r, ensure_ascii=False) for r in test_ep2) + "\n",
                encoding="utf-8",
            )
    VOL.commit()

    return {
        "fold": fold,
        "run_tag": run_tag,
        "trainable_params": n_trainable,
        "train_s": train_s,
        "eval_s": round(time.perf_counter() - t0_eval, 1),
        "peak_vram_gib": round(torch.cuda.max_memory_allocated() / 1024**3, 2),
        "epoch_metrics": epoch_metrics,
        "quick_val_field_acc": {"ep2": round(s2, 4), "ep3": round(s3, 4)},
        "best_epoch": best_ep,
        "val_ep2": val_preds_ep2,
        "val_ep3": val_preds_ep3,
        "val_noisy": noisy_preds,
        "test_preds": test_preds,
        "test_ep2": test_ep2,
        "vat_preds": vat_preds,
    }


@APP.function(
    image=GPU_IMAGE,
    volumes={"/vol": VOL},
    gpu="H100",
    cpu=(4, 4),
    memory=(32768, 32768),
    timeout=1800,
    max_containers=5,
    block_network=True,
)
def eval_test_from_ckpt(fold: int, run_tag: str, epochs: int = 3) -> dict[str, Any]:
    """Run fast batched 200-doc test inference from an already-saved fold checkpoint."""
    import torch
    from peft import PeftModel
    from transformers import AutoModelForImageTextToText, AutoProcessor, AutoTokenizer

    VOL.reload()
    base_dir = "/vol/models/apertus-1.5-8b"
    ckpt_dir = Path(f"/vol/kaggle_art/runs/{run_tag}/fold_{fold}/epoch_{epochs}")
    preds_dir = Path(f"/vol/kaggle_art/runs/{run_tag}/fold_{fold}/preds")
    preds_dir.mkdir(parents=True, exist_ok=True)
    if (preds_dir / "test_preds.jsonl").is_file():
        return {
            "fold": fold,
            "test_preds": [
                json.loads(l)
                for l in (preds_dir / "test_preds.jsonl").read_text(encoding="utf-8").splitlines()
                if l.strip()
            ],
        }

    proc = AutoProcessor.from_pretrained(base_dir, local_files_only=True)
    tok = getattr(proc, "tokenizer", None) or AutoTokenizer.from_pretrained(
        base_dir, local_files_only=True
    )
    if tok.pad_token_id is None:
        tok.pad_token = tok.eos_token
    ocr_all = [
        json.loads(l)
        for l in Path("/root/data/ocr_v3_vlm.jsonl").read_text(encoding="utf-8").splitlines()
        if l.strip()
    ]
    test_items = [
        {
            "id": d["id"],
            "messages": _build_user_messages(d["id"], d["pages_text"], SYSTEM_PROMPT_V3),
            "meta": {"split": "test"},
        }
        for d in ocr_all
        if d["split"] == "test"
    ]
    base_model = AutoModelForImageTextToText.from_pretrained(
        base_dir,
        dtype=torch.bfloat16,
        device_map="cuda:0",
        use_kernels=False,
        local_files_only=True,
    )
    pm = PeftModel.from_pretrained(base_model, str(ckpt_dir))
    preds = _generate_hybrid_v2(pm, proc, tok, test_items, max_new_tokens=340)
    (preds_dir / "test_preds.jsonl").write_text(
        "\n".join(json.dumps(r, ensure_ascii=False) for r in preds) + "\n", encoding="utf-8"
    )
    VOL.commit()
    return {"fold": fold, "test_preds": preds}


@APP.local_entrypoint()
def main(
    mode: str = "cv",
    run_tag: str = "v3-r16-lr1e4",
    r: int = 16,
    epochs: int = 3,
    lr: float = 1.0e-4,
    seed: int = 42,
) -> None:
    out_dir = Path(f"cache/v3_runs/{run_tag}")
    out_dir.mkdir(parents=True, exist_ok=True)

    if mode == "eval-cv-test":
        for res in eval_test_from_ckpt.starmap([(k, run_tag, epochs) for k in range(5)]):
            fi = res["fold"]
            (out_dir / f"fold_{fi}_test.jsonl").write_text(
                "\n".join(json.dumps(x, ensure_ascii=False) for x in res["test_preds"]) + "\n",
                encoding="utf-8",
            )
        print(f"Wrote fold_0..4_test.jsonl to {out_dir}")
        return
    elif mode == "fold0":
        res = train_v2_job.remote(
            fold=0, run_tag=run_tag, r=r, epochs=epochs, lr=lr, max_seq_len=4096, seed=seed
        )
        results = [res]
    elif mode == "fold2":
        res = train_v2_job.remote(
            fold=2, run_tag=run_tag, r=r, epochs=epochs, lr=lr, max_seq_len=4096, seed=seed
        )
        results = [res]
    elif mode.startswith("folds:"):
        f_list = [int(x.strip()) for x in mode.split(":", 1)[1].split(",") if x.strip()]
        results = list(
            train_v2_job.starmap(
                [(k, run_tag, r, epochs, lr, 8, 4096, seed, False) for k in f_list]
            )
        )
    elif mode == "cv":
        results = list(
            train_v2_job.starmap(
                [(k, run_tag, r, epochs, lr, 8, 4096, seed, False) for k in range(5)]
            )
        )
    elif mode == "eval-cv":
        results = list(
            train_v2_job.starmap(
                [(k, run_tag, r, epochs, lr, 8, 4096, seed, True) for k in range(5)]
            )
        )
    elif mode == "refit":
        res = train_v2_job.remote(
            fold=-1, run_tag=run_tag, r=r, epochs=epochs, lr=lr, max_seq_len=4096, seed=seed
        )
        (out_dir / f"refit_s{seed}_test.jsonl").write_text(
            "\n".join(json.dumps(x, ensure_ascii=False) for x in res["test_preds"]) + "\n",
            encoding="utf-8",
        )
        if res.get("test_ep2"):
            (out_dir / f"refit_s{seed}_ep2_test.jsonl").write_text(
                "\n".join(json.dumps(x, ensure_ascii=False) for x in res["test_ep2"]) + "\n",
                encoding="utf-8",
            )
        (out_dir / f"refit_s{seed}_vat.jsonl").write_text(
            "\n".join(json.dumps(x, ensure_ascii=False) for x in res["vat_preds"]) + "\n",
            encoding="utf-8",
        )
        summary = {
            k: v
            for k, v in res.items()
            if k not in ("val_ep2", "val_ep3", "val_noisy", "test_preds", "test_ep2", "vat_preds")
        }
        (out_dir / f"refit_s{seed}_summary.json").write_text(
            json.dumps(summary, indent=2), encoding="utf-8"
        )
        print(json.dumps(summary, indent=2))
        return
    else:
        raise ValueError(f"Unknown mode: {mode}")

    summaries = []
    for res in results:
        fi = res["fold"]
        (out_dir / f"fold_{fi}_ep2.jsonl").write_text(
            "\n".join(json.dumps(x, ensure_ascii=False) for x in res["val_ep2"]) + "\n",
            encoding="utf-8",
        )
        (out_dir / f"fold_{fi}_ep3.jsonl").write_text(
            "\n".join(json.dumps(x, ensure_ascii=False) for x in res["val_ep3"]) + "\n",
            encoding="utf-8",
        )
        (out_dir / f"fold_{fi}_noisy.jsonl").write_text(
            "\n".join(json.dumps(x, ensure_ascii=False) for x in res["val_noisy"]) + "\n",
            encoding="utf-8",
        )
        (out_dir / f"fold_{fi}_vat.jsonl").write_text(
            "\n".join(json.dumps(x, ensure_ascii=False) for x in res["vat_preds"]) + "\n",
            encoding="utf-8",
        )
        summaries.append(
            {
                k: v
                for k, v in res.items()
                if k
                not in ("val_ep2", "val_ep3", "val_noisy", "test_preds", "test_ep2", "vat_preds")
            }
        )
    (out_dir / "cv_summary.json").write_text(json.dumps(summaries, indent=2), encoding="utf-8")
    print(json.dumps(summaries, indent=2))
