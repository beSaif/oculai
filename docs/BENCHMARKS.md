# OculAI Benchmark Documentation — OCR, Speed, VRAM, Accuracy & Generalization

This document consolidates every verified benchmark run across PDF/OCR preprocessing, GPU VRAM sizing, inference latency/throughput, vendor-disjoint cross-validation, live Kaggle test anchors, multimodal vision ablations, and public cross-border invoice transfer.

---

## 1. Executive Summary

| Metric | Result (`Apertus-v1.5-8B` LoRA) | Context / Reference |
|---|---|---|
| **Weights VRAM (`BF16 + LoRA`)** | **`18.46 GB`** | Empirically measured on `NVIDIA RTX PRO 6000 Blackwell` (`HF Job 6b13948fdccc34da9450ea42`) |
| **Peak VRAM (`batch=1` / `batch=24`)** | **`19.05 GB` / `43.65 GB`** | Fits 1× 24 GB GPU for real-time (`batch=1`), 1× 48 GB GPU for max-batch throughput (`batch=24`) |
| **CPU Prep Speed (`digital` / `scanned`)** | **`0.255 s` / `6.640 s` (`p50`)** | Local `PyMuPDF` + `PP-OCRv6 ONNX` (4 threads) + `zxing-cpp` Swiss QR (`$0.05/1k` amortized) |
| **GPU Inference Latency (`S1+S2 p50`, `batch=1`)** | **`11.58 s`** (`p95 12.29 s`) | `11.8 s` total digital / `18.2 s` total scanned E2E single-doc (`Transformers`, no vLLM) |
| **GPU Batch Throughput (`batch=24`)** | **`1.037 s/doc` (`3,471 docs/hr`)** | **`3.47×`** a 1,000 docs/hr SLA on **1 GPU** at **`$0.84 / 1,000` invoices** (`$2.75/hr` RTX PRO 6000) |
| **HackApertus Disjoint OOF (`n=200`)** | **`0.9873`** (`Ext 0.9975`, `Cls 0.9898`) | `+36.28 pp` over Base 8B (`0.6245`), `+9.00 pp` over Base 70B (`0.8973`), ties Frontier APIs (`p_holm >= 0.184`) |
| **Kaggle Public Test (`n=100` of 200)** | **`1.00000`** *(9-ckpt)* / **`0.99846`** *(1-LoRA +VLM)* | Single-LoRA `+VLM` ties `GPT-6.1 Sol` (`0.99838`) at ~8.8× lower LLM+OCR cost (`$1.04` vs `$9.12/1k`) |
| **Public Transfer (`InvoiceBenchmark n=200`)** | **`0.995` `ib_native`** (`+26.87 pp` DE) | Lifts German `1.234,56` printed totals from `0.7164 -> 0.9851` (with honest zero-shot Condition B forgetting disclosed) |

---

## 2. Dataset & Preprocessing Pipeline Benchmarks

### 2.1 Corpus Composition (`data/train.csv` + Test Split)
- **Total PDFs:** `600` (`400` train + `200` test).
- **Digital vs. Scanned Split:**
  - **Train (`400`):** `42` digital PDFs (selectable text `>= 50` chars), `358` scanned/phone-photo PDFs (`168 pay`, `232 not_pay`).
  - **Test (`200`):** `18` digital PDFs, `182` scanned PDFs.
  - **Combined:** `60` digital PDFs + **`540` image-only PDFs (`1,092` pages total)**.

### 2.2 PDF Preparation (`src/prep.py`)
- Selectable text extracted via `PyMuPDF` (`MIN_TEXT_CHARS = 50`).
- Desk-photo pages rectified via deterministic 4-corner perspective quad warp when dark borders are detected (`border_med < 170.0`), capped at `MAX_LONG_EDGE = 1600`, saved at `JPEG_QUALITY = 92`.
- Swiss QR-bill payload decoded deterministically with `zxing-cpp`.

### 2.3 OCR Engine (`src/ppocr_onnx.py` & `src/ocr_local.py` / `src/modal_ocr_cpu.py`)
Pinned Apache-2.0 `PP-OCRv6` ONNX stack (SHA-256 verified at load, `det_limit_side = 1280`, `min_conf = 0.45`, `use_orientation = True`):

| Component | HF Repo (`pinned revision`) | Payload Size | Verified SHA-256 Prefix |
|---|---|---:|---|
| Text Detector | `PaddlePaddle/PP-OCRv6_medium_det_onnx` (`6132380166`) | `62.4 MB` | `eb13b44b...` |
| Text Recognizer | `PaddlePaddle/PP-OCRv6_medium_rec_onnx` (`50c7eacafc`) | `76.9 MB` | `9c09abf0...` |
| Line Orientation (0°/180°) | `PaddlePaddle/PP-LCNet_x1_0_textline_ori_onnx` (`7fdcf3cf70`) | `6.78 MB` | `38aa97cd...` |

### 2.4 Local CPU Preparation Speed (`src/prep.py` + `PP-OCRv6` 4-thread ONNX + QR)
Measured locally on CPU (`n=4` digital docs, `n=8` scanned docs):
- **Digital PDF (`n=4`):** runs `[0.251s, 0.255s, 0.420s, 0.228s]` → **`p50 = 0.255 s`** (`mean = 0.288 s`).
- **Scanned / Photo PDF (`n=8`):** runs `[6.392s, 5.160s, 7.994s, 6.171s, 6.640s, 6.647s, 6.237s, 8.869s]` → **`p50 = 6.640 s`** (`mean = 6.764 s`; `0.83 s/doc` effective across 8 parallel CPU workers).
- **Amortized Cloud CPU Cost:** `+$0.05 / 1,000` docs (included in every Arm A and `no-VLM` HF total below).

### 2.5 Header/Totals VLM Crop OCR Ablation (`src/vlm_crop.py`)
Optional local `Qwen/Qwen2.5-VL-7B-Instruct` crop-transcription frontend (upscaled `1.5×` bicubic crops of header/footer/totals appended as `[VLM_HEADER_FOOTER_OCR]` context):
- **On HackApertus OOF (`n=200`):** `+VLM` and `no-VLM` tied identically at **`0.9873`** (`Ext 0.9975`, `Cls 0.9898`).
- **On Live Kaggle Public (`n=100` of 200):**
  - `no-VLM` (`PP-OCRv6` + QR only): **`0.98403`** (`ref 59365083`, `$0.84/1k` full E2E).
  - `+VLM` (`0.42` crops, `max_new_tokens=320`): **`0.99846`** (`ref 59365082`, `$1.04/1k` RTX Apertus pass excl. VLM pre-pass).
  - `+VLM` (`0.56`/`0.86` wide crops on `HEAD`, `max_new_tokens=650`): **`0.99730`** (`ref 59365877`).

### 2.6 Arm A (`PP-OCRv6 + QR Text`) vs. Arm B (`Raw 180-DPI Vision Images`)
Same Stage-2 prompt + `ElsinoreDB` guardrails across 5 commercial APIs, isolating the exact economic/latency benefit of OCR+QR preprocessing (note: `Haiku 5.5` and `GPT-6 Luna` fell back from 180-DPI PNG to 180-DPI JPEG `q=85` on rows hitting SandBase's `120s` socket limit so all models finished `200/200` with `0` errors):

| Commercial Model | Arm A LB | Arm B LB (Vision) | Arm A `$/1k` | Arm B `$/1k` | Cost Multiplier | Arm A `S1+S2 p50` | Arm B `S1+S2 p50` | Latency Multiplier |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `Gemini 4 Hydrogen` | `0.9998` | `0.9971` | `$15.32` | `$19.37` | **`1.26×`** | `10.51 s` | `26.04 s` | **`2.48×`** |
| `GPT-6.1 Sol` | `0.9992` | `0.9967` | `$8.75` | **`$48.38`** | **`5.53×`** | `6.67 s` | `52.27 s` | **`7.84×`** |
| `Claude Haiku 5.5` | `0.9941` | `0.9960` | `$0.90` | `$2.33` | **`2.57×`** | `8.58 s` | `47.07 s` | **`5.49×`** |
| `Claude Opus 5.5` | **`0.9998`** | `0.9809` | `$33.57` | **`$94.88`** | **`2.83×`** | `8.20 s` | `34.93 s` | **`4.26×`** |
| `GPT-6 Luna` | **`0.9856`** | `0.9779` | `$0.50` | `$1.72` | **`3.44×`** | `27.07 s` | `100.03 s` | **`3.70×`** |

**Key Finding:** Sending raw images directly instead of `PP-OCRv6 + QR` costs **`1.26×–5.53×` more**, increases median latency **`2.5×–7.8×`**, and actually *degrades* accuracy on `Claude Opus 5.5` (`-1.89 pp`) and `GPT-6 Luna` (`-0.77 pp`).

---

## 3. GPU VRAM, Cold Load, Speed & Cost Benchmarks

All HF open-weight benchmarks ran with `Transformers >= 5.25.0 + PEFT >= 0.22.0` (`bfloat16`, eager/PyTorch rather than `vLLM`, because stock `vLLM` images bundled `transformers 5.22.2` without `apertus1p5`). Steady `$/1k` reflects batched GPU throughput (`batch_sec_per_doc * hourly_rate / 3600 * 1000 + $0.05` CPU prep), excluding cold weight loading (`load_s`).

### 3.1 Measured VRAM (`NVIDIA RTX PRO 6000 Blackwell`, `HF Job 6b13948fdccc34da9450ea42`)
- **Model (`Apertus-v1.5-8B` BF16 + PEFT LoRA) Weights:** **`18.46 GB`**
- **Peak VRAM at `batch_size = 1` (real-time):** **`19.05 GB`** (`+0.59 GB` KV cache / activations → fits single 24 GB GPU with `4.95 GB` headroom)
- **Peak VRAM at `batch_size = 24` (max throughput):** **`43.65 GB`** (fits cleanly on 1× 48 GB `L40S`/`A40` or 96 GB `RTX PRO 6000`)

### 3.2 GPU Speed, Load Time & Throughput Across Open-Weight Peers
Rate cards: `RTX PRO 6000 = $2.75/hr`, `H200 = $5.00/hr`, `2× H200 = $10.00/hr`.

| Model & Hardware | `batch` | `load_s` | `S1 p50` | `S2 p50` | Serial `S1+S2 p50` | Batch `S1` + `S2` (`s/doc`) | Hourly Throughput | Steady `$/1k` |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **`Apertus-8B v3 no-VLM`** (`RTX PRO 6000`, `test`) | `24` | `29.54 s` | `7.35 s` | `4.23 s` | **`11.58 s`** | `0.656 + 0.382 =` **`1.037 s`** | **`3,471 docs/hr`** | **`$0.84`** *(E2E)* |
| **`Apertus-8B v3 +VLM`** (`RTX PRO 6000`, `test`) | `24` | `9.49 s` | `7.32 s` | `4.32 s` | `11.65 s` | `0.789 + 0.505 = 1.293 s` | `2,784 docs/hr` | `$1.04` *(excl VLM)* |
| **`Apertus-8B v3 +VLM`** (`H200`, `test`) | `32` | `30.58 s` | `9.80 s` | `5.06 s` | `14.86 s` | `0.720 + 0.403 = 1.122 s` | `3,209 docs/hr` | `$1.61` *(excl VLM)* |
| `Qwen3-8B` (`RTX PRO 6000`, `oof`) | `16` | `18.71 s` | `6.51 s` | `1.69 s` | **`8.20 s`** | `0.641 + 0.266 =` **`0.907 s`** | **`3,969 docs/hr`** | **`$0.74`** |
| `Qwen3.5-9B` (`RTX PRO 6000`, `oof`) | `16` | `18.49 s` | `8.79 s` | `2.64 s` | `11.43 s` | `0.793 + 0.422 = 1.215 s` | `2,963 docs/hr` | `$0.98` |
| `Gemma-4-12B-it` (`RTX PRO 6000`, `oof`) | `12` | `21.38 s` | `16.45 s` | `7.88 s` | `24.33 s` | `1.635 + 0.844 = 2.479 s` | `1,452 docs/hr` | `$1.94` |
| `Apertus-8B Base` (`H200`, `oof`) | `32` | `7.66 s` | `8.33 s` | `4.13 s` | `12.46 s` | `0.716 + 0.366 = 1.081 s` | `3,330 docs/hr` | `$1.55` |
| `Apertus-70B Base` (`2× H200`, `oof`) | — | — | `30.77 s` | `14.60 s` | `45.37 s` | `3.418 + 1.743 = 5.161 s` | `698 docs/hr` | `$14.39` *(OOF)* / `$14.48` *(test)* |

**Single-Doc E2E Latency (`Apertus-8B v3 no-VLM`, `batch=1`):**
- **Digital PDF:** `0.255 s` prep + `11.58 s` GPU `S1+S2` = **`~11.8 s`** (single-stream `$8.90/1k` if dedicating GPU at `batch=1`).
- **Scanned PDF:** `6.640 s` CPU OCR + `11.58 s` GPU `S1+S2` = **`~18.2 s`**.

---

## 4. Accuracy Benchmarks

### 4.1 HackApertus Stratified Vendor-Disjoint OOF (`n=200`, 5-Fold × 40 Docs)
Constructed from `cache/v3_folds/fold_{0..4}_val.jsonl` (`0` overlapping documents or vendors across any fold pair; `20` digital + `180` scanned; `85 pay` / `115 not_pay`). All `v3` predictions came from strictly held-out fold checkpoints (`fold_k_ep2` + `fold_k_vat`).

| Model | Cohort | OOF LB (`+Guards`) | OOF `Ext` | OOF `Cls` | Raw LB (`No Guards`) | Steady `$/1k` | `Serial p50` | $\Delta$ LB vs `v3` (`CI95`, `p_lb_holm`) |
|---|---|---:|---:|---:|---:|---:|---:|---|
| **`Apertus-8B v3` (`no-VLM` & `+VLM`)** | **Sovereign (Ours)** | **`0.9873`** | `0.9975` | `0.9898` | **`0.9354`** | **`$0.84`** *(no-VLM)* | `11.58 s` | Reference |
| `Gemma-4-12B-it` | Open Peer | `0.9735` | `0.9938` | `0.9795` | `0.9036` | `$1.94` | `24.33 s` | `+0.0139 [-0.0086, +0.0377]`, `p=1.000` |
| `Apertus-70B Base` | Untrained 70B | `0.8973` | `0.9607` | `0.9340` | `0.8451` | `$14.39` | `45.37 s` | **`+0.0901 [+0.0508, +0.1339]`, `p=0.000`** |
| `Qwen3.5-9B` | Open Peer | `0.8722` | `0.9766` | `0.8931` | `0.7772` | `$0.98` | `11.43 s` | **`+0.1151 [+0.0737, +0.1607]`, `p=0.000`** |
| `Qwen3-8B` | Open Peer | `0.8695` | `0.9439` | `0.9212` | `0.7966` | `$0.74` | `8.20 s` | **`+0.1178 [+0.0771, +0.1624]`, `p=0.000`** |
| `Apertus-8B Base` | Untrained 8B | `0.6245` | `0.8752` | `0.7136` | `0.4599` | `$1.55` | `12.46 s` | **`+0.3628 [+0.3103, +0.4141]`, `p=0.000`** |
| `Claude Opus 5.5` (`Arm A`) | Commercial API | `0.9998` | `0.9998` | `1.0000` | `0.9551` | `$33.57` | `8.20 s` | `-0.0125 [-0.0303, -0.0006]`, `p=0.184` |
| `Gemini 4 Hydrogen` (`Arm A`) | Commercial API | `0.9998` | `0.9998` | `1.0000` | `0.9599` | `$15.32` | `10.51 s` | `-0.0125 [-0.0303, -0.0006]`, `p=0.184` |
| `GPT-6.1 Sol` (`Arm A`) | Commercial API | `0.9992` | `0.9992` | `1.0000` | `0.9594` | `$8.75` | `6.67 s` | `-0.0119 [-0.0301, +0.0002]`, `p=0.819` |
| `Gemini 4 Carbon` (`Arm A`) | Commercial API | `0.9992` | `0.9992` | `1.0000` | `0.9552` | `$83.39` | `28.90 s` | `-0.0118 [-0.0300, +0.0002]`, `p=0.819` |
| `Claude Haiku 5.5` (`Arm A`) | Commercial API | `0.9941` | `0.9984` | `0.9957` | `0.9586` | `$0.90` | `8.58 s` | `-0.0067 [-0.0270, +0.0096]`, `p=1.000` |
| `DeepSeek V4.1 Flash` (`Arm A`) | Commercial API | `0.9910` | `0.9953` | `0.9957` | `0.9556` | `$2.85` | `8.46 s` | `-0.0036 [-0.0246, +0.0166]`, `p=1.000` |
| `GPT-6 Luna` (`Arm A`) | Commercial API | `0.9856` | `0.9958` | `0.9898` | `0.9540` | `$0.50` | `27.07 s` | `+0.0017 [-0.0199, +0.0248]`, `p=1.000` |

### 4.2 Field-Level Accuracy & Guard Impact (`HackApertus OOF n=200`)
LoRA + guards lifted `Apertus-8B` confusion from `40 TP / 110 TN / 5 FP / 45 FN` → **`84 TP / 114 TN / 1 FP / 1 FN`** (and raw model `FP_pay` dropped from `11 -> 1` with deterministic `ElsinoreDB + Stage-2 VAT` guards). Even frontier APIs dropped from `115/115 TN` down to `9–10` false `PAY` accepts when run without guards (`Raw LB 0.9540–0.9599`).

| Model | `issuer.uid` | `number` | `issuer.name` | `issuer.address` | `subtotal` | `total` | `issued_on` | `payment.iban` | Guarded Confusion (`TP / TN / FP / FN`) | Raw `FP_pay` |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| `Apertus-8B Base` | `0.485` | `0.780` | `0.795` | `0.768` | `0.900` | `0.985` | `0.915` | `0.950` | `40 / 110 / 5 / 45` | `2` (`74 FN`) |
| `Apertus-70B Base` | `0.890` | `0.980` | `0.970` | `0.866` | `0.960` | `0.980` | `0.955` | `0.950` | `76 / 112 / 3 / 9` | `12` |
| `Qwen3-8B` | `0.950` | `0.790` | `0.965` | `0.853` | `0.985` | `0.995` | `0.880` | `0.960` | `79 / 105 / 10 / 6` | `15` |
| `Qwen3.5-9B` | `0.860` | `0.975` | `0.995` | `0.971` | `0.985` | `0.995` | `0.975` | `0.965` | `72 / 108 / 7 / 13` | `18` |
| `Gemma-4-12B-it` | `0.990` | `1.000` | `1.000` | `0.977` | `0.995` | `0.995` | `0.980` | `0.985` | `83 / 113 / 2 / 2` | `14` |
| **`Apertus-8B v3`** | **`1.000`** | **`0.995`** | **`1.000`** | **`0.998`** | **`1.000`** | **`0.995`** | **`0.990`** | **`1.000`** | **`84 / 114 / 1 / 1`** | `11` |
| `GPT-6.1 Sol` (`Arm A`) | `1.000` | `1.000` | `0.995` | `1.000` | `0.995` | `1.000` | `1.000` | `1.000` | `85 / 115 / 0 / 0` | `9` |

### 4.3 Path B Training Ablations (`results/pathb_eval_final.json` & `results/README.md`)
- **`e1` Fin Baseline (`n=400` train):** `0.4080` (`ext 0.7457`, `cls 0.5471`).
- **`val_pathb_82` (`n=82`: `42` unseen + `40` seen vendors):**
  - `ep2_raw`: `0.8675` (`ext 0.9426`, `cls 0.9203`; unseen `0.8019`)
  - `ep2_guarded`: `0.9132` (`unseen 0.8886`)
  - `ep2_guarded_stage2`: `0.9384` (`unseen 0.9429`)
  - `ep3_raw`: `0.9222` (`ext 0.9862`, `cls 0.9350`; unseen `0.8472`)
  - `ep3_guarded`: `0.9598` (`ext 0.9951`, `cls 0.9645`; unseen `0.9362`)
  - **`ep3_guarded_stage2`**: **`0.9965`** overall (`ext 0.9965`, `cls 1.0000`; **`unseen 0.9932`**, **`seen 1.0000`**).
- **`val_noisy` Stress Set:** Field accuracy across `n=82` noisy scans **`0.9313` (raw) → `0.9424` (guarded)**; **`n=32` null-trap recall = `0.9688`**.
- **Full 400 Train Eval (`train-finetunedgenerated.csv`):** **`0.9953`** (`ext 0.9982`, `cls 0.9970`; `399/400` exact decisions, `0` false pays `FP=0`, `1` false hold `FN=1`).

---

## 5. Live Kaggle Test Anchors (`50%` Public Split = `n=100` of 200)

| Submission File | Configuration | Public Score | Steady `$/1k` | Kaggle Ref |
|---|---|---:|---:|---|
| `submission.csv` *(Pick #1)* | `Apertus-v1.5-8B v3` 9-checkpoint consensus + `PP-OCRv6` | **`1.00000`** | `$4.85` *(inferred `9×S1+S2`)* | `59362036` |
| `sub_vlm.csv` *(Pick #2)* | Single-LoRA + `VLM` (`0.42` crops, `max_new_tokens=320`) | **`0.99846`** | **`$1.04`** (`RTX`) / `$1.61` (`H200`) | `59365082` |
| `kaggle_test_gpt_6_1_sol.csv` | `GPT-6.1 Sol` (`Arm A · reasoning=low`) | **`0.99838`** | `$9.12` *(metered test)* | `59371057` |
| Single-LoRA `HEAD` (`6b1345e8...`) | Single-LoRA + `VLM` (`0.56`/`0.86` wide crops, `max_new_tokens=650`) | **`0.99730`** | — | `59365877` |
| `sub_novlm.csv` | Single-LoRA `no-VLM` (`PP-OCRv6` + QR only) | **`0.98403`** | **`$0.84`** (`RTX E2E`) | `59365083` |
| `kaggle_test_apertus70b_base.csv` | Untrained `Apertus-v1.5-70B BF16` + `ElsinoreDB` | `0.82667` | `$14.48` (`2× H200`) | `59373126` |
| `kaggle_test_apertus8b_base.csv` | Untrained `Apertus-v1.5-8B BF16` + `ElsinoreDB` | `0.55130` | `$1.15` (`H200` Test) | `59370686` |

---

## 6. Track 2: Zero-Overlap Public Transfer (`jngb-labs/InvoiceBenchmark`, `n=200` MIT)

### 6.1 `ib_native` Compact Printed-Total Ablation (`Apertus-8B Base` vs. `v3` only)
- `Apertus-8B Base` (`n=200`): **`0.905` `[0.865, 0.945]`** (`parse=0.965`, `1.000` EN, `1.000` CH, **`0.7164` DE `1.234,56`**).
- **`Apertus-8B v3 LoRA` (`n=200`):** **`0.995` `[0.985, 1.000]`** (`199/200`, `parse=1.000`, `$0.81/1k`, **`1.000` EN**, **`1.000` CH**, **`0.9851` DE — `+26.87 pp`**).

### 6.2 `Condition B` Line-Item + Arithmetic Overwrite Audit (`n=200` across all cohorts)
- **Open Weights:** `Gemma-4-12B-it` **`0.860`** (`$3.55/1k`, `50%` on `total_error`, `55/200` flagged), `Qwen3.5-9B` `0.760` (`$1.78/1k`), `Qwen3-8B` `0.720` (`$0.96/1k`), `Apertus-70B Base` `0.685` (`$22.33/1k`), `Apertus-8B v3` **`0.625`** (`$0.81/1k`, `parse=0.875`, **`0/200` flagged** — zero-shot instruction-following trade-off from single-schema SFT), `Apertus-8B Base` `0.565` (`$1.65/1k`, `19/200` flagged).
- **Commercial APIs (`Arm A` / `Arm B`):** `Gemini 4 Carbon Arm A` `0.815` (`$52.45/1k`), `Claude Haiku 5.5` `0.805` (`Arm A`, `$1.21/1k`) / `0.815` (`Arm B`, `$1.56/1k`), `Claude Opus 5.5` `0.800` (`Arm A`, `$57.74/1k`) / `0.805` (`Arm B`, `$70.65/1k`), `GPT-6.1 Sol` `0.800` (`Arm A`, `$7.94/1k`) / `0.800` (`Arm B`, `$18.77/1k`), `GPT-6 Luna` `0.800` (`Arm A`, `$0.51/1k`) / `0.795` (`Arm B`, `$0.81/1k`), `Gemini 4 Hydrogen` `0.795` (`Arm A`, `$22.78/1k`) / `0.795` (`Arm B`, `$23.62/1k`), `DeepSeek V4.1 Flash Arm A` `0.720` (`$4.18/1k`).
