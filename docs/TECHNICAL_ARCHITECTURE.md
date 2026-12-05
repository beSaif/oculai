# OculAI / Apertus-v1.5-8B — Full Technical Architecture, HF Package, Fine-Tuning & Scoring Guide

This document is the end-to-end engineering reference and presentation defense guide for our **HackApertus Basel — Artificialy ("To Pay, or Not to Pay")** extraction and payment-compliance stack. Every file path, hyperparameter, SHA-256 digest, rule name, and score below is verified directly against the codebase (`src/`, `utils/`, `docs/BENCHMARKS.md`, `results/submission.meta.json`) and the published Hugging Face artifact ([`RishyanthReddy/apertus-artificialy-invoice-classification`](https://huggingface.co/RishyanthReddy/apertus-artificialy-invoice-classification)).

---

## 1. Executive Summary & Score Ladder

Instead of sending full-page 180-DPI raster images to an expensive proprietary VLM—which often silently autocorrects optical spelling typos, guesses redacted amounts, and incurs `1.26×–5.53×` higher API cost—we built an **Apache-2.0 sovereign hybrid document pipeline** centered on **`swiss-ai/Apertus-v1.5-8B`** with a **`152.1 MiB` PEFT LoRA adapter**:

1. **Deterministic Sight & Barcodes:** PyMuPDF text extraction + OpenCV desk-photo perspective rectification (`src/prep.py`), `zxing-cpp` Swiss `SPC 0200` QR-bill decoding (`src/qr_extract.py`), pinned Apache-2.0 `PP-OCRv6` ONNX OCR (`src/ppocr_onnx.py`), and tilt-aware X-overlap-guarded layout reconstruction (`src/layout_v3.py`), optionally augmented with zoomed header/footer crops from `Qwen/Qwen2.5-VL-7B-Instruct` (`src/vlm_crop.py`).
2. **Two-Stage Single-Weight `Apertus-v1.5-8B` Execution (`src/llm_client.py`):** Loads `swiss-ai/Apertus-v1.5-8B` once in `bfloat16`:
   - **Stage 1 (LoRA ENABLED):** Extracts the strict 15-field `InvoiceExtraction` schema.
   - **Stage 2 (LoRA DISABLED via `with self.pm.disable_adapter():`):** Reuses the exact same base weights in VRAM with zero weight duplication to extract printed VAT breakdowns cleanly (`VAT_SYSTEM_PROMPT`).
3. **Zero-Hallucination OCR Grounding & Deterministic Ledger Audit (`src/eval_pathb.py`, `src/rules.py`):** Post-processes extractions against non-VLM OCR/QR ground truth and feeds validated values into **23 deterministic compliance checks** inside `ElsinoreDB` (`data/elsinore.sqlite`).

| Configuration | Kaggle Public (`n=100/200`) | Kaggle Ref | Steady Cost (`$/1k`) | Source |
|---|---:|---|---:|---|
| **9-Checkpoint `v3` Consensus + `PP-OCRv6` + Guards** (`submission.csv`, Pick #1) | **`1.00000`** | `59362036` | `$4.85` *(inferred `9×S1+S2`)* | `results/submission.meta.json`, `docs/BENCHMARKS.md` |
| **Single-LoRA + VLM `0.42` crop, `max_new_tokens=320`** (`sub_vlm.csv`, Pick #2) | **`0.99846`** | `59365082` | **`$1.04`** (`RTX`) / `$1.61` (`H200`) | HF H200 `6b133cd6...`, `docs/BENCHMARKS.md` |
| `GPT-6.1 Sol` (`Arm A · reasoning=low`) | `0.99838` | `59371057` | `$9.12` *(metered test)* | `docs/BENCHMARKS.md` |
| **Single-LoRA `HEAD` default + VLM (`0.56`/`0.86` crops, `max_new_tokens=650`)** | **`0.99730`** | `59365877` | — | HF H200 `6b1345e8...`, HF `README.md` |
| **Single-LoRA `no-VLM` (`PP-OCRv6` + QR only)** (`sub_novlm.csv`) | **`0.98403`** | `59365083` | **`$0.84`** (`RTX E2E`) | HF H200 `6b133cd6...`, `docs/BENCHMARKS.md` |
| Untrained `Apertus-v1.5-70B BF16` + `ElsinoreDB` | `0.82667` | `59373126` | `$14.48` (`2× H200`) | `docs/BENCHMARKS.md` |
| Untrained `Apertus-v1.5-8B BF16` + `ElsinoreDB` | `0.55130` | `59370686` | `$1.15` (`H200` Test) | `docs/BENCHMARKS.md` |

> **Honest Scope Distinction:** Our best Kaggle competition submission (`1.00000`, `92 pay / 108 not_pay`) used a **9-checkpoint `v3` field-level consensus ensemble**. Our single released Hugging Face LoRA adapter reproduces **`0.99730`–`0.99846`** (+VLM) and **`0.98403`** (CPU OCR-only) end-to-end on the same public split, delivering **`+44.72 pp`** over untrained `Apertus-v1.5-8B` (`0.55130 -> 0.99846`). All Kaggle test scores reflect the `50%` public split (`n=100` of 200); held-out vendor-disjoint 5-fold OOF CV (`n=400`) is **`0.9873`** (`Ext 0.9975`, `Cls 0.9898`, `84 TP / 114 TN / 1 FP / 1 FN`).

---

## 2. What Is Packaged on Hugging Face Hub

- **Adapter Repository:** [`RishyanthReddy/apertus-artificialy-invoice-classification`](https://huggingface.co/RishyanthReddy/apertus-artificialy-invoice-classification)
- **Pinned Revision:** `25162a5fb330d3acced6b72c3cf587ea03517d86`
- **Pinned Base Model:** [`swiss-ai/Apertus-v1.5-8B`](https://huggingface.co/swiss-ai/Apertus-v1.5-8B) @ revision `1519de0ae7f3d114879291810a58259966f64c99` (`Apache-2.0`)
- **License:** `Apache-2.0`

### 2.1 Exact Repository File Inventory

Verified via `huggingface_hub.HfApi().repo_info(..., files_metadata=True)` on revision `25162a5fb330d3acced6b72c3cf587ea03517d86`:

| File | Size (bytes) | Purpose |
|---|---:|---|
| `adapter_model.safetensors` | `159,440,856` (`152.1 MiB`) | BF16 PEFT LoRA weights (`SHA-256: ac6981b45e5e586c62b5d3263dfdee1d70bfb3f4972f4dc070911d41247c29a6`) |
| `adapter_config.json` | `1,195` | PEFT `0.22.0` config (`r=16`, `lora_alpha=32`, `lora_dropout=0.05`, attention + MLP targets) |
| `manifest.json` | `5,041` | Cryptographic provenance: base revision, SHA-256 digest, training metadata (`v3-r16-lr1e4-s101`, `fold=-1`, `epoch=2`, `seed=101`, `train_rows=705`, `test_doc_overlap=0`), pinned `PP-OCRv6` revisions, and exact `stage1_system` + `stage2_vat_base_model` prompts |
| `README.md` | `6,602` | Model card, benchmarks, two-stage usage snippet, honest limitations & checksums |
| `LICENSE` | `11,340` | `Apache-2.0` license |
| `.gitattributes` | `1,519` | LFS / binary tracking rules |

### 2.2 Supply-Chain Integrity & Pinned Companion Assets

At runtime, `verify_hf_adapter_digest()` in `src/llm_client.py` downloads the pinned snapshot (`DEFAULT_ADAPTER_REV`), computes the SHA-256 digest of `adapter_model.safetensors`, and raises a `RuntimeError` on any mismatch against `manifest.json["adapter_sha256"]`.

Companion open weights referenced by `manifest.json` and `src/ppocr_onnx.py` / `src/vlm_crop.py`:
- **Detection OCR:** `PaddlePaddle/PP-OCRv6_medium_det_onnx` @ `61323801669c338b7891481ec7bac61ce31b576a` (SHA-256 prefix checked: `eb13b44b25bb36f8...`)
- **Textline Orientation:** `PaddlePaddle/PP-LCNet_x1_0_textline_ori_onnx` @ `7fdcf3cf7061163eda7183b224aa334bd33068f7` (SHA-256 prefix checked: `38aa97cd4be591e0...`)
- **Recognition OCR:** `PaddlePaddle/PP-OCRv6_medium_rec_onnx` @ `50c7eacafc52fa7bcf4194e8cd08e46f8558504b` (SHA-256 prefix checked: `9c09abf0957f7968...`)
- **Optional Crop VLM:** `Qwen/Qwen2.5-VL-7B-Instruct` (`Apache-2.0`, GPU optional via `--use-vlm`)

---

## 3. End-to-End Inference Architecture

```mermaid
flowchart TD
    PDF["Raw Invoice PDF / Scan / Desk Photo"] --> Prep["1. Intake & Perspective Rectification<br/>(src/prep.py)"]
    PDF --> QR["2. Swiss SPC 0200 QR Decoder<br/>(src/qr_extract.py via zxing-cpp)"]

    Prep -->|"total_chars >= 50 & no images"| TextPDF["Native Selectable Text"]
    Prep -->|"Scanned / Photo (JPEG max 1600px)"| OCR["3. Offline PP-OCRv6 ONNX<br/>(det -> ori -> rec, src/ppocr_onnx.py)"]
    Prep -.->|"Optional --use-vlm (GPU)"| VLM["Qwen2.5-VL-7B Header/Footer Crops<br/>(src/vlm_crop.py)"]

    TextPDF --> Layout["4. Tilt-Aware Column Layout Builder<br/>(src/layout_v3.py)<br/>[SWISS_QR_BILL_DECODED] + [VLM_HEADER_FOOTER_OCR]"]
    OCR --> Layout
    QR --> Layout
    VLM -.-> Layout

    Layout --> Trunc["Head+Tail Interior Trimming<br/>(42% head / 58% tail, max 6144 tok)"]

    Trunc --> S1["5A. Stage 1: Apertus-v1.5-8B + LoRA ENABLED<br/>SYSTEM_PROMPT_V3 -> 15-field JSON"]
    Trunc --> S2["5B. Stage 2: Apertus-v1.5-8B disable_adapter()<br/>VAT_SYSTEM_PROMPT -> Printed VAT Breakdown"]

    S1 --> Guards["6. Zero-Hallucination Grounding Guards<br/>(src/eval_pathb.py _safe_postprocess)"]
    S2 --> Guards
    Layout --> Guards

    Guards --> DB["7. ElsinoreDB SQLite Policy Audit<br/>(23 deterministic checks, src/rules.py)"]
    DB -->|"0 refusal reasons"| Pay["Final Decision: pay"]
    DB -->|"1+ refusal reasons"| NotPay["Final Decision: not_pay"]
```

### 3.1 Step-by-Step Component Breakdown

1. **Intake & Desk-Photo Perspective Rectification (`src/prep.py`):**
   - Opens each PDF with PyMuPDF (`pymupdf`). If `total_chars >= MIN_TEXT_CHARS (50)` and no embedded images exist (`not has_images`), it keeps clean selectable page text (`kind="text"`).
   - Otherwise (`kind="image"`), extracts a single embedded image verbatim or rasterizes the page at `180 DPI`.
   - Checks `_needs_border_crop`: takes `2%` (min `8 px`) strips along all four edges; if median border grayscale intensity `< 170.0`, classifies the image as paper on a dark desk.
   - `desk_quad_warp()` applies `(9,9)` Gaussian blur + Otsu thresholding + `(15,15)` morphological close, takes the largest contour (`>= 0.45 * frame_area`), fits a convex 4-point quad (`approxPolyDP` `0.02 * peri` or `minAreaRect`), expands outward by `1.015×` around its centroid so border characters are never clipped, rejects distorted non-portrait warps (`dst_w < 300`, `dst_h < 300`, or `dst_w > dst_h * 1.25`), and runs `cv2.warpPerspective(..., INTER_CUBIC)`.
   - Caps long edge at `MAX_LONG_EDGE = 1600` (`INTER_AREA`) and writes JPEGs (`JPEG_QUALITY = 92`).

2. **Deterministic Swiss QR-Bill Extraction (`src/qr_extract.py`):**
   - `extract_swiss_qr_from_pdf()` renders every PDF page at `200 DPI` and `300 DPI` across full-page gray, bottom-half `roi`, plus (at `300 DPI`) Otsu binary, Adaptive Gaussian `(41, 10)`, and Gaussian blur `(σ=1.0)`, decoding barcodes via `zxingcpp.read_barcodes`.
   - `parse_swiss_qr_payload()` verifies the `"SPC"` (`SPC 0200`) Swiss QR Bill standard header (`len(lines) >= 20`) and extracts exact barcode fields (`iban`, `issuer_name`, `street`, `house_number`, `zip`, `city`, `country`, `total`, `currency`, `reference_type`, `reference`), formatted into a `[SWISS_QR_BILL_DECODED]` block appended to the last page.

3. **Offline `PP-OCRv6` ONNX Engine (`src/ppocr_onnx.py`):**
   - Runs three pinned Apache-2.0 ONNX models inside `onnxruntime`: text detection (`det`), line orientation (`textline_ori`), and CTC text recognition (`rec` via `decode_ctc_with_stats`).
   - Completely offline at runtime with SHA-256 prefix verification (`EXPECTED_ONNX_SHA256_PREFIX`).

4. **Tilt-Aware Multi-Column Layout Reconstruction (`src/layout_v3.py`):**
   - Naive Y-coordinate binning merges unrelated columns or breaks lines on slightly photographed scans. `_rows_with_col_pipes_v3()` sweeps boxes top-to-bottom and allows a gentle tilt slope:
     $$|c_y - c_{y,\text{nearest}}| \le 0.55 \cdot \min(h, h_{\text{nearest}}) + 0.022 \cdot \Delta x$$
   - Crucially, it **forbids merging boxes with horizontal X-overlap `> 0.15`** (`_x_overlap_ratio`), preventing stacked lines in a narrow column from collapsing onto one line.
   - Distinct horizontal columns on the same visual row are joined with `" | "` (`pipe_gap = 0.030`, tightened to `0.014` right after short 1–3 character uppercase logo tokens) so the LLM understands tabular boundaries (`Rate | Base | VAT`, letterhead left/right columns, totals).

5. **Optional `Qwen2.5-VL-7B-Instruct` Header/Footer Crop OCR (`src/vlm_crop.py`):**
   - Never feeds the whole invoice (saving tokens and avoiding hallucination inside noisy line tables).
   - Crops only high-value regions, upscaled with bicubic interpolation (`1.5×` head/tail, `1.8×` page-0 foot), sorted by pixel area and batched (`batch_size=16`, greedy `do_sample=False`):
     - `vlm_head`: page `0`, `y=[0.0, 0.56]` (multi-page) or `[0.0, 0.58]` (single-page), `1.5×` upscale.
     - `vlm_p0_foot` (multi-page only): page `0`, `y=[0.86, 1.0]`, `1.8×` upscale.
     - `vlm_tail`: last page, `y=[0.35, 1.0]` (multi-page) or `[0.42, 1.0]` (single-page), `1.5×` upscale (`0.42`, `max_new_tokens=320` in our narrower `0.99846` ablation vs `max_new_tokens=650` on `HEAD`).
   - Appended verbatim as `[VLM_HEADER_FOOTER_OCR]`; our prompt teaches Apertus to use it to rescue clipped margins or blurred digits **without overriding 1-character optical spelling typos visible in `PP-OCRv6`/QR**.

6. **Two-Stage `Apertus-v1.5-8B` Inference & Interior Truncation (`src/llm_client.py`):**
   - **Head+Tail Context Preservation (`_fit_user_head_tail`):** When an invoice exceeds `max_prompt_len` (`6144` inference / `4096` training), **only middle line-item rows are trimmed**, preserving **`42%` head tokens + `58%` tail tokens** with `...[MIDDLE_LINE_ITEMS_TRUNCATED]...`. Letterhead, metadata, totals, VAT tables, QR blocks, and footer evidence stay intact.
   - **Dynamic Batch Bucketing & Decoding Retry (`_generate_hybrid_peft`):** Sorts prompts by length into single-doc long (`>= 8000` chars), medium, and short batches with deterministic greedy decoding (`do_sample=False`, `use_cache=True`). Stage 1 generates up to `max_new_tokens=340`; Stage 2 (adapter disabled via `with self.pm.disable_adapter():`) generates up to `max_new_tokens=160` (`batch_short_thresh=2000`). If JSON parsing (`_parse_json_obj`, handling `<|inner_suffix|>`, `</think>`, `<channel|>`, and missing opening key quotes) fails, retries automatically once on that item with `repetition_penalty=1.08`.
   - **OpenAI/vLLM Serving Support (`OpenAICompatBackend`):** Supports remote `LLM_BASE_URL` (e.g. `vllm --enable-lora` or CSCS endpoint) while hard-enforcing `stage1_model != stage2_model` so Stage 2 VAT extraction never accidentally invokes the Stage-1 extraction adapter.

7. **Zero-Hallucination Postprocessing Guards (`src/eval_pathb.py` `_safe_postprocess`):**
   Deterministically enforces grounding against raw OCR/QR before any policy check sees the JSON:
   - **Empty / Tax Label / Buyer Contamination Normalization:** Trims blanks to `None`, strips trailing `MWST|TVA|IVA|VAT` suffixes from `issuer.uid`, maps curly apostrophes `\u2019`/`\u2018` to straight ASCII `'`, and clears Elsinore's own buyer address (`Austrasse 39, 4052 Basel`) if misplaced into `issuer.address`.
   - **Anti-Hallucination `total` Guard:** Rejects `total` (`None`) if none of its digit representations (`{total:.2f}`, `{total:g}`, rounded int) occur in normalized OCR alphanumerics — blocking recomputed or hallucinated totals on scribbled-out invoices.
   - **IBAN Non-Numeric Guard & Mod-97 Fallback:** Clears numeric-only leaks (e.g. 27-digit QRR numbers placed in `iban`); if `iban` is missing or invalid, rescues a **unique** Mod-97-valid non-`RF` IBAN matching `[A-Z]{2}\d{2}...` printed in OCR.
   - **UID Formatting, Mod-11 & Non-VLM OCR Grounding:** Canonicalizes `CHE-XXX.XXX.XXX` (recovering `S->5, O->0, B->8, I->1` OCR glyphs only when in `db.vendors_by_uid` or Mod-11 valid `_uid_mod11_valid`); explicitly blocks buyer UID `CHE-030.006.295` from leaking into `issuer.uid`; verifies the 9 digits appear in **non-VLM OCR/QR text** (preventing VLM placeholder hallucinations such as `CHE-012.345.678` on redacted invoices).
   - **Swiss `Fr.` Currency Fix:** Corrects `EUR -> CHF` only when monetary `Fr. <amount>` patterns exist alongside zero `€`/`EUR` tokens in OCR.
   - **ISO 11649 `RF` Reference Mod-97 Recovery:** Stitches line-wrapped `RF..` strings up to `350` chars ahead in OCR if the combined 10–25 char string passes `qr_ref_valid()`; strips invalid short/slashed PO numbers (`/` or `< 10` chars); rescues a unique valid `RF` reference in OCR if null.
   - **Stage-2 Printed VAT Conservation Cross-Check (7 & 7b):** Checks Stage-2 `vat_lines` bases (`sum_b`) and taxes (`sum_v`). Only corrects swapped/corrupted Stage-1 `subtotal` when `abs((sum_b + sum_v) - total) <= 0.05` AND `sum_b` actually appears printed in OCR; recovers `(subtotal, total)` cleanly if Stage 1 accidentally put gross total into `subtotal` and omitted `total`.
   - **Verbatim Name/City Snap (`_snap_to_non_vlm_ocr`):** Snaps 1-char LLM autocorrections on `issuer.name` or `issuer.address.city` (`difflib.SequenceMatcher >= 0.82`) back to the unique verbatim span printed in non-VLM OCR.
   - **Labeled Invoice Number Rescue:** When Stage 1 outputs `number: null`, searches non-VLM OCR for a unique hit matching explicit headers (`N° documento`, `Rechnungsnummer`, `Beleg-Nr.`, `Facture n°`, `N° de facture`, `Invoice no./number`, `Fattura n°`).

8. **Deterministic Compliance Ledger Engine (`src/rules.py` `ElsinoreDB`):**
   Loads `data/elsinore.sqlite` tables (`vendors`, `blacklist`, `paid_invoices`) and applies **23 deterministic checks** in `check_invoice(ext, printed_vat_amounts)`. Decision = `pay` iff `reasons == []`, else `not_pay`:

   | Category | Exact Refusal Reason Keys (`src/rules.py`) | Count |
   |---|---|---:|
   | **Blacklist** | `blacklist_uid`, `blacklist_iban`, `blacklist_name` | 3 |
   | **Required Fields** | `missing_number`, `missing_issued_on`, `missing_due_on`, `missing_currency`, `missing_total`, `missing_iban`, `missing_uid` | 7 |
   | **Vendor Registry & Duplicates** | `unknown_vendor_uid`, `duplicate_paid_invoice`, `vendor_iban_mismatch` | 3 |
   | **Payment Checksums & QR Rules** | `invalid_iban`, `invalid_payment_reference`, `qr_iban_missing_qrr`, `qrr_without_qr_iban` | 4 |
   | **Dates & Arithmetic Consistency** | `due_before_issued`, `non_positive_total`, `non_positive_subtotal`, `total_lt_subtotal`, `implausible_vat_ratio` (`total / subtotal > 1.15`), `subtotal_plus_vat_mismatch` (`\|subtotal + sum(vat) - total\| > 0.05`) | 6 |
   | **Total Deterministic Checks** | — | **23** |

---

## 4. Training Dataset Synthesis & PEFT LoRA Fine-Tuning Recipe

Zero test leakage and targeted contrastive SFT explain why our 8B model outperforms zero-shot 70B Apertus by `+17.18 pp` on the public split (`0.99846` vs `0.82667`).

### 4.1 Vendor-Cluster Disjoint Validation & Zero Test Leakage

- `src/build_sft_v3.py` groups the `400` competition training invoices strictly by normalized vendor cluster (`_vendor_cluster_key`) across **5 disjoint CV folds**. No vendor appears in both train and validation within any fold.
- The final shipped Hugging Face checkpoint (`fold=-1`, `epoch=2`, `seed=101`, `run_tag=v3-r16-lr1e4-s101`) is trained on **`705` SFT rows** derived exclusively from those `400` training IDs, with verified **`test_doc_overlap: 0`** across all `200` test invoices (`manifest.json`).

### 4.2 Contrast & Adversarial SFT Mix (`_synthesize_fold_train_v3`)

Instead of blindly duplicating clean examples—which makes an 8B LLM overconfident, prone to fixing typos, and eager to hallucinate missing values—each training fold synthesizes focused contrastive repairs alongside clean examples:

| SFT Slice | Purpose | Bound / Count (`src/build_sft_v3.py`) |
|---|---|---|
| Clean gold trajectories | Canonical 15-field schema alignment across DE/FR/IT/EN | Base fold set |
| Disposition cue balance | Prevents class bias on `pay` vs `not_pay` signals | `<= 25` `cue_pos`, `<= 25` `cue_neg` |
| Oversampled true nulls | Suppresses guessing on absent fields | Oversampled null fields |
| Buyer UID decoys | Teaches never to extract Elsinore's `CHE-030.006.295` | `<= 20` buyer UID contrast rows |
| Synced null-traps | Teaches `null` output on redacted/scribbled numbers, totals, UIDs | `40` synced null-traps |
| Wrap-bleed contrasts | Fixes line-wrapped headers / multi-line RF references | `<= 36` `wrap_bleed` rows |
| Optical typo preservation + VLM conflict | `50%` VLM-conflict pairs where VLM autocorrects while OCR/QR preserves printed typo (e.g. `"Auttomatisme"`, `"GmbHH"`) | `<= 56` `aligned_typo` rows |
| VLM header/footer rescue | Teaches using `[VLM_HEADER_FOOTER_OCR]` when `PP-OCRv6` drops an edge word or postcode half | `<= 16` `vlm_rescue` rows |
| Logo monogram ignore | Ignores 1–3 uppercase decorative initials ahead of letterhead | `<= 12` `logo_monogram` rows |
| Presentation noise | OCR spacing/punctuation robustness | `24` `pres_noise` rows |

On validation, `_build_val_noisy_v3` evaluates stress robustness (`val_noisy` field accuracy rose `0.9313 -> 0.9424` raw->guarded on `n=82`, with `n=32` null-trap recall = `0.9688` in `docs/BENCHMARKS.md`; across `5` folds × `24` held-out traps in the HF README OOF run, null-trap recall reached `119/120 = 0.9917`).

### 4.3 Exact LoRA & Optimizer Hyperparameters (`src/modal_train_v3.py`)

Verified from `src/modal_train_v3.py` and `adapter_config.json`:

- **Base Model:** `swiss-ai/Apertus-v1.5-8B`, loaded as `AutoModelForImageTextToText` in **`torch.bfloat16`** (`use_kernels=False`, `HF_HUB_OFFLINE=1` inside Modal container with `block_network=True`).
- **PEFT LoRA Config:**
  - `peft_type = "LORA"` (`peft==0.22.0`), `task_type = "CAUSAL_LM"`
  - Rank `r = 16`, `lora_alpha = 32` (`2 * r`, effective scaling `alpha / r = 2.0`)
  - `lora_dropout = 0.05`, `bias = "none"`, `use_dora = False`, `use_rslora = False`
  - `target_modules`: attention (`q_proj`, `k_proj`, `v_proj`, `o_proj`) **and** MLP (`up_proj`, `down_proj`) via regex `.*(language_model|text_model|model\.layers).*\.(q_proj|k_proj|v_proj|o_proj|up_proj|down_proj)$`
- **Loss & Context Formulation:**
  - `max_seq_len = 4096` during training using `_fit_user_head_tail` (`42%` head / `58%` tail).
  - **Assistant-Only Token Loss (`_answer_loss_pair`):** cross-entropy loss is computed strictly over assistant JSON output tokens (`input_ids[:, n_prompt:]`), divided cleanly by total target tokens across the entire gradient-accumulation step (`total_toks`). Prompt/OCR tokens receive zero gradient.
- **Optimization & Schedule:**
  - Optimizer: `torch.optim.AdamW(lr=1e-4, weight_decay=0.01)`
  - Gradient accumulation: `grad_accum = 8` (micro-batch size `2` on >=70 GB GPUs for `seq_len <= 2800`, dynamically switching to `1` for longer docs; gradient checkpointing auto-disabled on 80 GB H100 after OOM smoke test passes)
  - LR schedule: `5%` linear warmup (`max(2, round(0.05 * total_steps))`) + cosine decay down to `0.1 × lr` (`1e-5`)
  - Gradient clipping: `clip_grad_norm_(trainable, 1.0)` with explicit NaN/Inf fail-fast check
  - Epochs: trained for `3` epochs (`CV` saves `epoch_2` and `epoch_3`; shipped HF `refit_s101_ep2` selects **`epoch_2`** for peak generalization without over-memorization)

---

## 5. How We Scored `1.00000` on Kaggle Public

### 5.1 Competition Scoring Function (`utils/constants.py`, `utils/metric.py`)

The Kaggle metric evaluates every invoice on **both extraction fidelity and payment policy decision**:

$$\text{Final Score} = \text{Extraction Score} \times \text{Balanced Accuracy}(\text{pay}, \text{not\_pay})$$

Where `Extraction Score` is the macro mean across invoices of a weighted sum across **11 scored extraction units** whose weights sum to **`26`**:

| Field (`ExtractionScoringField`) | Weight | Share of Extraction Score | Notes |
|---|---:|---:|---|
| `payment.iban` | `3` | `11.54%` | Normalized whitespace/case |
| `total` | `3` | `11.54%` | Grand total match |
| `currency` | `3` | `11.54%` | `CHF` or `EUR` |
| `payment.reference` | `3` | `11.54%` | `RF...` or 27-digit QRR |
| `issuer.name` | `3` | `11.54%` | Case/punctuation insensitive; exact spelling preserved |
| `number` | `3` | `11.54%` | Verbatim invoice number |
| `due_on` | `2` | `7.69%` | `YYYY-MM-DD` |
| `issuer.uid` | `2` | `7.69%` | `CHE-XXX.XXX.XXX` (`MWST/TVA/IVA/VAT` stripped) |
| `issuer.address` | `2` | `7.69%` | Mean across 5 sub-parts (`street`, `house_number`, `zip`, `city`, `country`) |
| `issued_on` | `1` | `3.85%` | `YYYY-MM-DD` |
| `subtotal` | `1` | `3.85%` | Net pre-tax subtotal |
| **Total Weights** | **`26`** | **`100.00%`** | Paired with `classification_score` via product |

**Why Errors Compound Multiplicatively:** A bad `total`, `iban`, `uid`, or swapped `subtotal`/`total` costs extraction weight *and* can flip a rule in `ElsinoreDB` (`vendor_iban_mismatch`, `subtotal_plus_vat_mismatch`, `unknown_vendor_uid`), causing a classification error that penalizes `Balanced Accuracy`. Getting `1.00000` on `n=100` public test invoices requires zero unrecovered extraction discrepancies *and* 100% balanced classification accuracy on that public split.

### 5.2 Weighted Canonical Field Consensus (`src/ensemble_v3.py`)

Why did the **9-checkpoint `v3` consensus** climb from our single-LoRA scores (`0.99846` / `0.99730`) all the way to **`1.00000`** (`ref: 59362036`, `92 pay / 108 not_pay`)?

1. **Per-Checkpoint Guarding First:** Each of the 9 checkpoints (`5` CV folds + `2` full-400 seeds across `ep2`/`ep3` — exact per-checkpoint `--test-spec` CLI weight scalars were supplied at submission build time and are not persisted verbatim in the repo beyond `results/submission.meta.json`) runs through `_safe_postprocess()` independently first, clearing any single-run ungrounded hallucination before voting.
2. **Canonical Field-Level Voting (`merge_extractions`):** Rather than picking one whole JSON document per invoice, `merge_extractions()` votes **independently for every one of the 15 leaf fields** keyed by `Scorer._normalize_value_for_comparison` (with whitespace stripped on `iban`, `uid`, `reference`). Ties break toward highest-weight primary checkpoint. Thus, rare single-checkpoint slips on a blurred postal digit or borderline wording typo are outvoted without losing the primary model's accurate fields.
3. **Stage-2 Printed VAT Consensus (`merge_printed_vat`):** Base `Apertus-v1.5-8B` VAT outputs (alongside any fold-paired Stage-2 VAT runs) are resolved to printed VAT lists (`resolve_printed_vat_amounts`) and voted across weights before computing final `db.check_invoice()` refusal reasons.

---

## 6. Compute Footprint, Cost & Sovereignty (`docs/BENCHMARKS.md`)

| Metric | Verified Measurement (`docs/BENCHMARKS.md`) | Hardware / Runtime Context |
|---|---:|---|
| Base `Apertus-v1.5-8B` BF16 VRAM (`weights`) | `18.46 GB` | `Transformers 5.25 + PEFT 0.22` |
| Steady Peak VRAM (`b=1` / `b=24`) | `19.05 GB` / `43.65 GB` | Fits 24 GB (`b=1`) or 48–96 GB single GPU |
| CPU OCR Prep Latency (`p50`) | `0.255 s` (digital) / `6.640 s` (scan) | 6-vCPU host, `PP-OCRv6` ONNX |
| Single-GPU Sustained Throughput | `1.037 s/doc` (`3,471 docs/hr`) | Nvidia RTX PRO 6000 (`b=24`), no-VLM (`0.98403`) |
| Single-LoRA Steady Inference Cost | **`$0.84 / 1k`** (`no-VLM`) / **`$1.04 / 1k`** (`+VLM`) | RTX PRO 6000 (`$0.84/hr` cloud ref); `2.5×–7.8×` faster & `1.26×–5.53×` cheaper than frontier VLMs |
| Deployment Architecture Compliance | **On-Premise / Air-Gapped / Sovereign Swiss Cloud** | Zero external APIs; all weights (`Apertus-v1.5-8B`, `LoRA`, `PP-OCRv6`, `Qwen2.5-VL`) + `elsinore.sqlite` run 100% locally |

---

## 7. Judge & Presentation Defense Q&A

1. **"Why fine-tune `Apertus-v1.5-8B` instead of using a frontier API or `Apertus-70B`?"**
   - Untrained `Apertus-8B` scored **`0.55130`** and untrained `Apertus-70B` scored **`0.82667`** (costing `$14.48/1k` across `2× H200`). Focused SFT with `r=16` LoRA + deterministic OCR/QR + grounding guards pushed `Apertus-8B` to **`0.99846`** (`+44.72 pp`)—matching/beating `GPT-6.1 Sol` (`0.99838`) at **`$1.04–$1.61 / 1k`**, runnable completely air-gapped inside Switzerland on one GPU (`19.05 GB` VRAM at `b=1`).
2. **"Why use `PP-OCRv6` + `QR` + crops instead of pure end-to-end multimodal prompting?"**
   - Sending raw 180-DPI pages into VLMs triggers silent spellchecking (corrupting vendor typos like `"Auttomatisme"` or `"GmbHH"`, which fails verbatim match scoring) and invites arithmetic guessing on scribbled-out totals. Keeping `PP-OCRv6` ONNX + deterministic `zxing-cpp` Swiss QR as the grounded backbone—and using zoomed VLM crops *only* for clipped margins plus a `50%` VLM-conflict contrast set during SFT—eliminates hallucinations while running `2.5×–7.8×` faster than full-page VLM APIs.
3. **"Why disable the LoRA adapter (`disable_adapter()`) for Stage 2 VAT?"**
   - Stage 1 trains the LoRA strongly toward one strict 15-field schema (`SYSTEM_PROMPT_V3`). Asking that LoRA to emit a *different* JSON schema (`vat_lines` + `vat_total`) risks schema bleed. Calling `with self.pm.disable_adapter():` activates the unmodified Apache-2.0 `Apertus-v1.5-8B` base model in place—**zero extra VRAM, zero extra model load**—to read tax tables cleanly.
4. **"How do we know this didn't memorize test vendors?"**
   - Three layers of proof: (a) `manifest.json` records `705` SFT rows built solely from `400` training IDs with **`test_doc_overlap: 0`**; (b) `build_sft_v3.py` enforces vendor-cluster-disjoint 5-fold CV (`0.9873` OOF CV), never allowing any vendor across folds; and (c) on the independent open [`jngb-labs/InvoiceBenchmark`](https://github.com/jngb-labs/InvoiceBenchmark) (`n=200` MIT, zero Elsinore overlap), our LoRA boosts `Apertus-8B` printed-total parsing from `0.905` to **`0.995` (`199/200`, `$0.81/1k`, `+26.87 pp` on German `1.234,56` numbers)**.
5. **"Is `1.00000` reproducible from the single HF model?"**
   - We report this transparently: **`1.00000` (`ref: 59362036`)** is our **`9`-checkpoint weighted canonical field ensemble** on the Kaggle 50% public split (`n=100` of 200). The single released HF LoRA weights (`adapter_sha256=ac6981b4...`) reproduce **`0.99846` / `0.99730`** (`+VLM`) and **`0.98403`** (`no-VLM`) end-to-end on a single H200 container.
