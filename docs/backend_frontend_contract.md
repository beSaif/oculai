# Backend ↔ Frontend Integration Contract & Deterministic Rules Matrix

> **Purpose:** Complete specification of every backend input, intermediate artifact, Stage-1/Stage-2 LLM output, deterministic guard, VAT check, and `ElsinoreDB` refusal reason in `beSaif/artificialy@feat/v3-backend` (`dc79e8a8`), mapped directly against what [`web/src/lib/dataset.ts`](../web/src/lib/dataset.ts) currently checks and what UI/API fields the frontend team can add next.

---

## 1. Runtime Entrypoints & Artifacts Emitted by Backend

### CLI / Serving Modes ([`src/pipeline.py`](https://github.com/beSaif/artificialy/blob/feat/v3-backend/src/pipeline.py), [`src/modal_infer.py`](https://github.com/beSaif/artificialy/blob/feat/v3-backend/src/modal_infer.py))
| Mode | Command / Env Vars | Output Files Created |
| :--- | :--- | :--- |
| **Offline CPU Prep Only** | `uv run python -m src.pipeline --split test --prep-only` | `cache/manifest.jsonl`, `cache/pages/<split>/<id>/p*.jpg`, `cache/ocr_boxes_<split>.jsonl`, `cache/ocr_v3_<split>.jsonl` |
| **API / vLLM Endpoint** | `LLM_BASE_URL`, `LLM_NAME=basel-invoice-v3`, `LLM_BASE_MODEL=swiss-ai/Apertus-v1.5-8B`, `LLM_API_KEY` | Same `cache/*` + `cache/pipeline_runs/{split}_stage1.jsonl` + `{split}_stage2_vat.jsonl` + `<out>.csv` |
| **Local CUDA GPU (`24GB+`)** | `uv sync --extra gpu [--extra vlm] && USE_VLM_CROP=1 uv run python -m src.pipeline --split test --out results/submission.csv` | Same as above (pinned base `1519de0ae...` + adapter `25162a5fb...`, SHA-256 verified) |
| **Modal H100 (`feat/v3-backend`)** | `uvx modal run src/modal_infer.py [--no-use-vlm]` | `./submission_modal.csv` (caches `/vol/hf`, `/vol/cache`, `/vol/models/ppocr`) |
| **Frontend Static Build (`scripts/`)** | `make web-data` ([`scripts/build_web_data.py`](../scripts/build_web_data.py)) + `make web-layout` ([`scripts/build_field_boxes.py`](../scripts/build_field_boxes.py)) | `web/src/data/generated/{train,test,db,boxes}.json` |

> **API Safety Invariant ([`src/llm_client.py`](https://github.com/beSaif/artificialy/blob/feat/v3-backend/src/llm_client.py#L345-L349)):** In `OpenAICompatBackend`, `stage1_model` (`LLM_NAME`, LoRA) and `stage2_model` (`LLM_BASE_MODEL`, base Apertus) **must differ** — passing identical model names raises `ValueError` so Stage-2 VAT is never accidentally run with the LoRA active.

---

## 2. Complete Data Schemas (Inputs → Intermediate → Final Outputs)

### A. Final Submission / `train.csv` Row ([`utils/models.py`](https://github.com/beSaif/artificialy/blob/feat/v3-backend/utils/models.py), `web/src/data/generated/{train,test}.json`)
`scripts/build_web_data.py` currently reads **only** `results/submission.csv`, `results/train-finetunedgenerated.csv`, `data/train.csv`, `data/elsinore.sqlite`, and `cache/ocr_all.jsonl` page counts. Each record has:

```typescript
export interface InvoiceExtraction {
  number: string | null;       // Verbatim printed invoice no. (not BL/LS/DN/PO)
  issued_on: string | null;    // Strict ISO "YYYY-MM-DD"
  due_on: string | null;       // Strict ISO "YYYY-MM-DD"
  currency: "CHF" | "EUR" | null;
  issuer: {
    name: string | null;
    address: {
      street: string | null;
      house_number: string | null;
      zip: string | null;
      city: string | null;
      country: CountryCode | null; // 17 ISO-2 codes in utils/constants.py: CH,LI,DE,AT,FR,MC,BE,LU,NL,IT,SM,IE,ES,PT,FI,MT,GR
    };
    uid: string | null;        // Swiss UID only: "CHE-XXX.XXX.XXX" (tax suffix stripped)
  };
  subtotal: number | null;
  total: number | null;
  payment: {
    iban: string | null;       // Normalized uppercase, no spaces
    reference: string | null;  // Strictly RF... (ISO 11649) or 27-digit QRR (Mod-10)
  };
}
```
And disposition: `"pay" | "not_pay"`. Field weights in scoring (`sum = 26`, [`utils/constants.py`](https://github.com/beSaif/artificialy/blob/feat/v3-backend/utils/constants.py#L83-L95)):
- Weight **`3`**: `payment.iban`, `total`, `currency`, `payment.reference`, `issuer.name`, `number`
- Weight **`2`**: `due_on`, `issuer.uid`, `issuer.address` (mean across 5 address parts)
- Weight **`1`**: `issued_on`, `subtotal`

### B. Stage-1 & Stage-2 Raw Model Outputs (`cache/pipeline_runs/{split}_stage{1,2_vat}.jsonl`)
These files are **already written by `src/pipeline.py`**, and contain rich provenance currently ignored by `scripts/build_web_data.py`:

```jsonc
// {split}_stage1.jsonl (LoRA ENABLED)
{
  "id": "doc-...",
  "meta": { "split": "test" },
  "parse_ok": true,          // false if even batch=1 repetition_penalty=1.08 retry failed JSON parse
  "parsed": { /* raw 15-field JSON BEFORE _safe_postprocess guards */ },
  "raw_text": "{...}"
}

// {split}_stage2_vat.jsonl (LoRA DISABLED — base Apertus-v1.5-8B zero-shot)
{
  "id": "doc-...",
  "meta": { "split": "test" },
  "parse_ok": true,
  "parsed": {
    "vat_lines": [
      { "rate_pct": 8.1, "base": 9275.0, "vat_amount": 751.28 }
    ],
    "vat_total": 751.28
  },
  "raw_text": "{...}"
}
```

### C. Swiss QR Decoded Payload (`src/qr_extract.py`) & VLM Crops (`src/vlm_crop.py`)
When `[SWISS_QR_BILL_DECODED]` exists on an invoice, `parse_swiss_qr_payload()` gives deterministic barcode ground truth for:
`iban`, `issuer_name`, `street`, `house_number`, `zip`, `city`, `country`, `total`, `currency`, `reference_type`, `reference`.
When `--use-vlm` ran, `vlm_crop.py` adds `[VLM_HEADER_FOOTER_OCR]` (`vlm_head`, optional `vlm_p0_foot`, `vlm_tail`).

### D. OCR Line Boxes (`cache/ocr_boxes_<split>.jsonl`)
Each recognized OCR line contains `[bbox_norm, text, conf, rotated_180]`:
- `bbox_norm`: `[x1, y1, x2, y2]` normalized `0..1` on the warped/resized page image (`p<idx>.jpg`).
- `conf`: mean CTC probability (`0.0..1.0`); boxes with `conf < 0.25` are filtered before `layout_v3`.
- `rotated_180`: `bool` from `PP-LCNet_x1_0_textline_ori_onnx`.

### E. Company SQLite Database (`data/elsinore.sqlite` → `web/src/data/generated/db.json`)
- `vendors` (**140 rows**): `vendor_key` (PK), `uid` (UNIQUE), `name`, `iban`, `street`, `house_number`, `zip`, `city`, `country`
- `blacklist` (**20 rows**): `name`, `uid`, `iban`, `reason`
- `paid_invoices` (**632 rows**): `vendor_key`, `invoice_number`, `issued_on`, `total`, `currency`, `paid_on` (PK `(vendor_key, invoice_number)`)

---

## 3. Complete Deterministic Policy Matrix (`ElsinoreDB` vs. Current Frontend)

Every rule executed by [`ElsinoreDB.check_invoice()`](https://github.com/beSaif/artificialy/blob/feat/v3-backend/src/rules.py#L144-L222) is listed below alongside whether [`web/src/lib/dataset.ts` (`runChecks`)](../web/src/lib/dataset.ts#L245-L283) currently enforces it.

> **Why `"Model says don’t pay, all database checks pass"` happens in the current UI:** `web/src/lib/dataset.ts:344` only runs 6 coarse checks (`vendor`, `blacklist`, `iban`, `duplicate`, `complete [number+total]`, `amounts [tot > sub*1.0815]`) and therefore **misses 11 of the 23 backend refusal reasons** (notably dates, QR-IBAN/QRR pairing, RF/QRR checksums, missing `issued_on`/`due_on`/`currency`, non-positive/inverted totals, vendor blacklist by name, and Stage-2 VAT conservation!).

| Group | Exact Backend `reason` Code | Exact Deterministic Condition (`src/rules.py`) | Currently in `web/dataset.ts`? | Recommended Frontend UI Check / Badge |
| :--- | :--- | :--- | :--- | :--- |
| **Blacklist** | `blacklist_uid` | Normalized `issuer.uid` in `blacklist.uid` | Yes | Show `Blacklisted UID: <reason>` |
| **Blacklist** | `blacklist_iban` | Normalized `payment.iban` in `blacklist.iban` | Yes | Show `Blacklisted IBAN: <reason>` |
| **Blacklist** | `blacklist_name` | Lowercase trimmed `issuer.name` in `blacklist.name` | **NO** | Add `BL_NAME` lookup in `runChecks()` |
| **Completeness** | `missing_number` | Empty / `null` `number` | Yes | `"Missing invoice number"` |
| **Completeness** | `missing_issued_on` | `issued_on == null` | **NO** | `"Missing issue date"` |
| **Completeness** | `missing_due_on` | `due_on == null` | **NO** | `"Missing due date"` |
| **Completeness** | `missing_currency` | `currency == null` | **NO** | `"Missing currency (CHF/EUR)"` |
| **Completeness** | `missing_total` | `total == null` | Yes | `"Missing grand total"` |
| **Completeness** | `missing_iban` | Empty / `null` `payment.iban` | Yes (under `iban`) | `"Missing payment IBAN"` |
| **Completeness** | `missing_uid` | Empty / `null` `issuer.uid` | Yes (under `vendor`) | `"Missing Swiss UID"` |
| **Vendor & Dup** | `unknown_vendor_uid` | `issuer.uid` present but not in `vendors.uid` | Yes | `"Vendor UID not registered"` |
| **Vendor & Dup** | `duplicate_paid_invoice` | `(vendor.vendor_key, number)` exists in `paid_invoices` | Yes | Show previous `paid_on` + amount |
| **Vendor & Dup** | `vendor_iban_mismatch` | `vendor.iban` set AND normalized `payment.iban != vendor.iban` | Yes | Diff invoice IBAN vs master IBAN |
| **Payment Format** | `invalid_iban` | Fails ISO-13616 Mod-97 **or** country length table (`CH=21, DE=22, ...`) | Partial (Mod-97 only; **missing `_IBAN_LENGTHS`**) | Add exact country length map (`_IBAN_LENGTHS`) |
| **Payment Format** | `invalid_payment_reference` | Non-empty `reference` neither valid ISO-11649 `RF` (Mod-97) nor 27-digit Mod-10 QRR | **NO** | Add `qrRefValid()` helper matching `rules.py:71-86` |
| **Payment Format** | `qr_iban_missing_qrr` | QR-IBAN (`CH`/`LI` + digits `4..8` in `30000..31999`) without 27-digit QRR reference | **NO** | Flag `"QR-IBAN requires 27-digit QR reference"` |
| **Payment Format** | `qrr_without_qr_iban` | 27-digit numeric QRR paired with a standard (non-QR) IBAN | **NO** | Flag `"27-digit QR reference paired with non-QR IBAN"` |
| **Dates & Math** | `due_before_issued` | `due_on < issued_on` | **NO** | Add date ordering check |
| **Dates & Math** | `non_positive_total` | `total <= 0` | **NO** | Flag `"Total must be > 0"` |
| **Dates & Math** | `non_positive_subtotal` | `subtotal != null && subtotal <= 0` | **NO** | Flag `"Subtotal must be > 0"` |
| **Dates & Math** | `total_lt_subtotal` | `subtotal != null && total != null && total < subtotal - 0.02` | **NO** | Flag `"Total < Subtotal"` |
| **Dates & Math** | `implausible_vat_ratio` | `subtotal > 0 && (total / subtotal) > 1.15` | Yes (`> 1.0815` vs `> 1.15`) | Align threshold or distinguish `> 8.1%` warning vs `> 15%` hard block |
| **Stage-2 VAT** | `subtotal_plus_vat_mismatch` | `printed_vat_amounts` present AND `abs((subtotal + sum(vat)) - total) > 0.05` | **NO** (Stage-2 VAT not exported to `web/` yet!) | Surface VAT breakdown card + `"Subtotal + Printed VAT != Total"` |

---

## 4. When & Why Stage-2 VAT Flags an Invoice as Suspicious

Here is the exact VAT validation funnel the frontend can expose verbatim so human reviewers see *why* an amount or tax summary triggered `not_pay` (or was auto-repaired):

1. **Stage-2 Model Reads Raw VAT Table (`{split}_stage2_vat.jsonl`):** Base `Apertus-v1.5-8B` (LoRA disabled) extracts `vat_lines: [{rate_pct, base, vat_amount}]` and `vat_total`.
2. **Sanity Filtering (`resolve_printed_vat_amounts()` in [`src/rules.py`](https://github.com/beSaif/artificialy/blob/feat/v3-backend/src/rules.py#L314-L419)):**
   - **Suspicious Ratio / OCR Column Swap Rejection:** Returns `None` (refusing to trust noisy VAT parse) if any row has `vat_amount > 0.30 * base` OR `vat_amount > base * (rate_pct / 100) * 2.5 + 1.0`.
   - **Duplicate OCR Rate Collapse:** Deduplicates repeated adjacent VAT rows (e.g. `128.19` and `128,19`).
   - **Tax-Base Conservation Check:**
     - If `abs((subtotal + sum(vat_lines)) - total) <= 0.05`: **VAT Confirmed (`CONSERVED`)**.
     - Else if `abs((subtotal + vat_total) - total) <= 0.05`: **VAT Total Confirmed**.
     - Else if multiple lines exist where `sum(bases)` disagrees with `subtotal` (`> max(2.0, 0.01 * subtotal)`), checks `sum(vat_lines) == vat_total` (`<= 0.05`) and validates each line `abs(vat - base * rate/100) <= max(2.0, 0.03 * expected)` before returning `None` if inconsistent.
3. **Auto-Repairs vs. Hard Refusal:**
   - Before rejecting, `_safe_postprocess` Rule 7/7b checks whether Stage-1 swapped `total` into `subtotal` (or put gross total into `subtotal`) while printed VAT + OCR text proves the exact `sum_b`.
   - After repairs, if `printed_vat_amounts` is returned and `abs((subtotal + sum(printed_vat)) - total) > 0.05`, `ElsinoreDB.check_invoice()` emits **`subtotal_plus_vat_mismatch` $\implies$ `not_pay`**.

---

## 5. Recommended Enriched Frontend Contract (`web/` Extension Proposal)

To eliminate unexplained `not_pay` rows and add confidence/explainability cleanly, extend `scripts/build_web_data.py` to read `cache/pipeline_runs/{split}_stage{1,2_vat}.jsonl`, `cache/qr_all.jsonl`, and `cache/ocr_boxes_{split}.jsonl` and attach an optional `diagnostics` object per `DocRecord` (**currently NOT emitted by `scripts/build_web_data.py` — schema proposal below**):

```typescript
export type FieldSource =
  | "swiss_qr_bill"       // zxing-cpp SPC 0200 deterministic decode
  | "pdf_text_layer"      // native PyMuPDF text (>= 50 chars)
  | "ppocr_v6"            // PP-OCRv6 ONNX line box
  | "vlm_crop_assisted"   // Qwen2.5-VL-7B header/footer crop used/present
  | "guard_repaired"      // modified by _safe_postprocess() (e.g. RF wrap, UID S/O/B/I, Rule 7/7b)
  | "guard_nulled";       // cleared by anti-hallucination guard (e.g. scribbled total or VLM-only UID)

export interface VatLine {
  rate_pct: number | null;
  base: number | null;
  vat_amount: number;
}

export interface DocDiagnostics {
  /** Exact non-empty list of rules.py check_invoice() reasons (drives `not_pay`). */
  backend_reasons: string[];
  /** Stage-2 base-model VAT extraction + resolution state. */
  vat: {
    lines: VatLine[];
    vat_total: number | null;
    resolved_amounts: number[] | null;
    conserved: boolean | null; // abs(subtotal + sum(resolved) - total) <= 0.05
    rejected_for_sanity: boolean;
  };
  /** Whether zxing-cpp decoded an unredacted Swiss QR bill and whether it agrees with LLM output. */
  qr_bill: {
    present: boolean;
    decoded: Record<string, string | number | null> | null;
    mismatched_fields: string[]; // fields where extraction != decoded QR
  };
  /** Guard diffs: fields modified or nulled between raw Stage-1 JSON and final post-guarded JSON. */
  guard_actions: Array<{
    field: DocField;
    raw_value: string | number | null;
    final_value: string | number | null;
    rule: string; // e.g. "anti_hallucination_total" | "non_vlm_uid_grounding" | "vat_rule_7" | "rf_wrap_recovery" | "ocr_snap"
  }>;
  /** Real signals for UI confidence & review priority (all deterministic, zero invented probabilities). */
  signals: {
    stage1_parse_ok: boolean;
    stage2_parse_ok: boolean;
    has_vlm_crops: boolean;
    min_ocr_line_conf: number | null; // min PP-OCRv6 `conf` across lines matched in boxes.json
    mean_ocr_line_conf: number | null;
    /** Only when built from multi-checkpoint ensemble_v3 (e.g. 9 models): per-field agreement fraction 0..1. */
    ensemble_agreement?: Partial<Record<DocField, number>>;
  };
}
```

### Honest Deterministic Confidence Band Mapping for Reviewers
Instead of an arbitrary softmax number, compute a **deterministic 3-tier review priority badge** per invoice from observed signals:
1. **`HIGH CONFIDENCE (Auto-Triage Candidate)`:** `stage1_parse_ok == true`, `guard_actions` has zero `guard_nulled` items, (`qr_bill.present && mismatched_fields == []` **or** `pdf_text_layer` / `mean_ocr_line_conf >= 0.90`), and all `backend_reasons` are clear (either `0` reasons for `pay`, or deterministic DB/checksum fail like `duplicate_paid_invoice` / `blacklist_*` for `not_pay`).
2. **`MEDIUM (Quick Verify)`:** Minor `guard_repaired` formatting fix (`ocr_snap`, `rf_wrap_recovery`, `vat_rule_7`), `mean_ocr_line_conf` between `0.75` and `0.90`, or `vlm_crop_assisted` on a low-res scan.
3. **`LOW / NEEDS HUMAN REVIEW (Sort to Top of Inbox)`:**
   - Any `guard_nulled` trigger (`total`, `uid`, `iban`, or `reference` wiped as ungrounded hallucination),
   - `vat.rejected_for_sanity == true` or `subtotal_plus_vat_mismatch`,
   - `qr_bill.mismatched_fields.length > 0`,
   - `stage1_parse_ok == false` or `min_ocr_line_conf < 0.75`,
   - Ensemble disagreement (`ensemble_agreement[field] < 1.0`, i.e. any of the `9` checkpoints disagreed).
