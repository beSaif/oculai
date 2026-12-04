# OCR Benchmark & Train Dataset Recall (`PP-OCRv6 ONNX`)

Pre-computed OCR output for all `600` Kaggle PDFs (`400` train + `200` test, `1,219` total pages) is committed directly at [`cache/ocr_all.jsonl`](cache/ocr_all.jsonl) (`1.4 MB`), ready to feed into Apertus prompts with zero setup.

## 1. Full Dataset Run Summary (`600` PDFs / `1,219` Pages)
- **Digital-text PDFs (`pymupdf`):** `60` docs (`42` train + `18` test), `127` pages
- **Image-only PDFs (OpenCV desk-quad warp + `PP-OCRv6 ONNX`):** `540` docs (`358` train + `182` test), `1,092` pages (`474` tilted desk-photo pages rectified)
- **Runtime & cost (`src/modal_ocr_cpu.py`, `30` x `4`-CPU containers):** `354.64s` wall clock, `$0.54` Modal CPU (`$0.00` GPU)
- **Empty OCR pages (`<20` chars):** `0 / 1,219`

## 2. Verbatim Field Recall Across All `400` Train Invoices
Measured by checking whether the exact ground-truth value from `data/train.csv` appears verbatim in `pages_text` inside [`cache/ocr_all.jsonl`](cache/ocr_all.jsonl):

| Field | Matched / Non-Null Gold | Recall | Notes |
| --- | ---: | ---: | --- |
| `number` | `392 / 392` | **`100.00%`** | Exact invoice number match |
| `currency` | `400 / 400` | **`100.00%`** | Includes `CHF`/`Fr.`/`SFr.` and `EUR`/`€` |
| `issuer.name` | `400 / 400` | **`100.00%`** | Preserves printed typos verbatim (e.g. `Auttomatisme Perret SA`) |
| `issuer.uid` | `370 / 371` | **`99.73%`** | `1` tiny footer blur (`S27` vs `527`) |
| `address.street` | `397 / 400` | **`99.25%`** | |
| `address.house_number` | `400 / 400` | **`100.00%`** | |
| `address.zip` | `400 / 400` | **`100.00%`** | |
| `address.city` | `400 / 400` | **`100.00%`** | |
| `payment.iban` | `380 / 380` | **`100.00%`** | Never hallucinates pen-scribbled IBANs (`doc-d837fb8f01e6`) |
| `payment.reference` | `258 / 260` | **`99.23%`** | Covers `RF` & `27`-digit Swiss QR references |
| `subtotal` | `400 / 400` | **`100.00%`** | Includes `.-` whole-franc rendering |
| `total` | `384 / 386` | **`99.48%`** | |
| **9-field core subset** | **`3,381 / 3,389`** | **`99.76%`** | Core identifiers, names, address, payment, total |
| **All 12 checked fields** | **`4,581 / 4,589`** | **`99.83%`** | Across all `400` train PDFs |

## 3. Why `PP-OCRv6 ONNX` Beat VLM OCR (`10`-Doc / `23`-Page Pilot)
Evaluated on `5` train + `5` hard test PDFs (desk photos + pen-scribbled IBAN `doc-d837fb8f01e6`):

| Engine | Speed / Page | Issues Observed |
| --- | ---: | --- |
| `PaddleOCR-VL-1.6` (`0.9B`) | `10.34s` (L40S) | Greedy repetition loops hit cap on `4 / 23` pages, dropping headers/totals; autocorrected `Auttomatisme` -> `Automatisme` |
| `Granite-Docling-V2-500M` | `16.03s` (L40S) | `0` loops, but autocorrected `Auttomatisme` -> `Automatisation`, dropped leading `0` (`0001/2025` -> `001/2025`), and transposed IBAN digits on `doc-97292bd6e4d1` |
| **`PP-OCRv6 ONNX` (chosen)** | **`4.07s` (local CPU)** | **`0` loops, preserves printed typos verbatim, keeps table row geometry (`layout_lines_to_text`), and leaves scribbled-out fields blank** |

## 4. Loading `cache/ocr_all.jsonl` in Python
```python
import json
from pathlib import Path

docs = [json.loads(line) for line in Path("cache/ocr_all.jsonl").read_text().splitlines() if line.strip()]
train_docs = [d for d in docs if d["split"] == "train"]
test_docs = [d for d in docs if d["split"] == "test"]
```
