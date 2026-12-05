"""Evaluate Path B Val Clean (ep2 vs ep3, unseen vs seen), Val Noisy, and produce Test submission."""

from __future__ import annotations

import argparse
import csv
import difflib
import json
import re
from collections import Counter
from pathlib import Path
from typing import Any

import pandas as pd
from pydantic import ValidationError

from src.rules import (
    ElsinoreDB,
    iban_valid,
    norm_spaces,
    qr_ref_valid,
    resolve_printed_vat_amounts,
)
from utils.constants import Disposition, SubmissionColumn
from utils.metric import Scorer, SubmissionReader
from utils.models import InvoiceExtraction


def _uid_mod11_valid(uid: str) -> bool:
    digits = [int(c) for c in re.sub(r"\D", "", uid)]
    if len(digits) != 9:
        return False
    rem = sum(d * w for d, w in zip(digits[:8], (5, 4, 3, 2, 7, 6, 5, 4))) % 11
    chk = (11 - rem) % 11
    return chk < 10 and chk == digits[8]


def _snap_to_non_vlm_ocr(val: str, non_vlm_text: str) -> str:
    """Snap a minor LLM typo/autocorrect on name/city back to the unique verbatim span printed in non-VLM OCR."""
    if not val or not non_vlm_text or val.lower() in non_vlm_text.lower():
        return val
    tokens = re.findall(r"[^\s|·,;]+", non_vlm_text)
    n_words = max(1, len(val.split()))
    cands: set[str] = set()
    for wlen in range(max(1, n_words - 1), n_words + 2):
        for i in range(len(tokens) - wlen + 1):
            span = " ".join(tokens[i : i + wlen]).strip(".,:;()[]")
            if abs(len(span) - len(val)) <= 3:
                cands.add(span)
    scored = []
    for c in cands:
        ratio = difflib.SequenceMatcher(None, val.lower(), c.lower()).ratio()
        if ratio >= 0.82:
            scored.append((ratio, c))
    if not scored:
        return val
    scored.sort(reverse=True)
    top_ratio, top_c = scored[0]
    distinct = {c for r, c in scored if r >= top_ratio - 1e-6}
    return top_c if len(distinct) == 1 else val


def _norm_alnum(s: str | None) -> str:
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())


def salvage_pred_parsed(row: dict[str, Any] | None) -> dict[str, Any] | None:
    """Return parsed JSON dict, repairing missing opening key quotes from raw_text if needed."""
    if not isinstance(row, dict):
        return None
    if isinstance(row.get("parsed"), dict):
        return row["parsed"]
    raw = str(row.get("raw_text") or "").strip()
    m = re.search(r"\{.*\}", raw, flags=re.DOTALL)
    if not m:
        return None
    cand = re.sub(r'([,{])\s*([A-Za-z_][A-Za-z0-9_]*)\s*":', r'\1"\2":', m.group(0))
    try:
        obj = json.loads(cand)
        return obj if isinstance(obj, dict) else None
    except json.JSONDecodeError:
        return None


def _safe_postprocess(
    raw_obj: dict[str, Any] | None,
    ocr_pages: list[str],
    db: ElsinoreDB,
    *,
    enable_guards: bool = True,
    vat_parsed: dict[str, Any] | None = None,
) -> InvoiceExtraction:
    """Validate and optionally apply zero-hallucination OCR grounding guards to Stage 1 extraction."""
    if not isinstance(raw_obj, dict):
        return InvoiceExtraction()

    cleaned = json.loads(json.dumps(raw_obj))
    issuer = cleaned.setdefault("issuer", {})
    addr = issuer.setdefault("address", {})
    pay = cleaned.setdefault("payment", {})

    # Normalize empty strings to None
    for k in ("number", "issued_on", "due_on", "currency"):
        if isinstance(cleaned.get(k), str) and not cleaned[k].strip():
            cleaned[k] = None
    for k in ("name", "uid"):
        if isinstance(issuer.get(k), str) and not issuer[k].strip():
            issuer[k] = None
    for k in ("street", "house_number", "zip", "city", "country"):
        if isinstance(addr.get(k), str) and not addr[k].strip():
            addr[k] = None
    for k in ("iban", "reference"):
        if isinstance(pay.get(k), str) and not pay[k].strip():
            pay[k] = None

    # Strip trailing tax words from issuer.uid (matches Kaggle train ground truth cleanly)
    if issuer.get("uid"):
        issuer["uid"] = re.sub(
            r"\s+(MWST|TVA|IVA|VAT)$", "", str(issuer["uid"]).strip(), flags=re.IGNORECASE
        )

    if enable_guards and ocr_pages:
        full_text = "\n".join(ocr_pages)
        ocr_alnum = _norm_alnum(full_text)

        # 1. Anti-hallucination guard on scribbled total: reject recomputed total absent from OCR text
        tot = cleaned.get("total")
        if isinstance(tot, (int, float)):
            digits_2 = re.sub(r"[^0-9]", "", f"{float(tot):.2f}")
            digits_g = re.sub(r"[^0-9]", "", f"{float(tot):g}")
            digits_int = (
                str(round(float(tot))) if abs(float(tot) - round(float(tot))) < 0.01 else None
            )
            if (
                digits_2 not in ocr_alnum
                and digits_g not in ocr_alnum
                and (digits_int is None or digits_int not in ocr_alnum)
            ):
                cleaned["total"] = None

        # 2. Reject non-IBAN numeric leaks (e.g. 27-digit QRR) & safe Mod-97 IBAN fallback
        iban_val = pay.get("iban")
        if isinstance(iban_val, str) and not re.match(r"^[A-Za-z]{2}", norm_spaces(iban_val)):
            pay["iban"] = None
            iban_val = None
        if not iban_val or not iban_valid(iban_val):
            # Look specifically for valid Mod-97 IBAN printed in OCR (never RF payment references)
            cand_matches = re.findall(
                r"\b([A-Z]{2}\d{2}(?:[ \t]*[A-Z0-9]{1,4}){3,9})\b",
                full_text,
            )
            valid_cands = []
            for m in cand_matches:
                c = norm_spaces(m)
                if (
                    not c.startswith("RF")
                    and 15 <= len(c) <= 34
                    and iban_valid(c)
                    and c not in valid_cands
                ):
                    valid_cands.append(c)
            if (
                not iban_val
                and len(valid_cands) == 1
                or iban_val
                and len(valid_cands) == 1
                and valid_cands[0][:6] == norm_spaces(iban_val)[:6]
            ):
                pay["iban"] = valid_cands[0]

        # 3. Buyer UID guard + CHE UID canonicalization (S/O/B/I fix if in DB or valid Mod-11)
        uid_val = issuer.get("uid")
        if isinstance(uid_val, str):
            m_raw = re.search(
                r"(?i)\bCHE[-.\s]*(\d{3})[.,\s]*(\d{3})[.,\s]*(\d{3})\b", uid_val.strip()
            )
            if m_raw:
                issuer["uid"] = f"CHE-{m_raw.group(1)}.{m_raw.group(2)}.{m_raw.group(3)}"
            elif not re.match(r"^CHE-\d{3}\.\d{3}\.\d{3}$", uid_val.strip()):
                fixed = (
                    uid_val.strip()
                    .upper()
                    .translate(str.maketrans({"S": "5", "O": "0", "B": "8", "I": "1"}))
                )
                m = re.search(r"(\d{3})[.\s]*(\d{3})[.\s]*(\d{3})", fixed)
                if m:
                    cand_uid = f"CHE-{m.group(1)}.{m.group(2)}.{m.group(3)}"
                    if cand_uid in db.vendors_by_uid or _uid_mod11_valid(cand_uid):
                        issuer["uid"] = cand_uid

        # 3b. Never assign buyer Elsinore's own UID (CHE-030.006.295) as issuer.uid; also salvage comma-dot OCR UIDs
        if issuer.get("uid") == "CHE-030.006.295":
            cands = {
                f"CHE-{m.group(1)}.{m.group(2)}.{m.group(3)}"
                for m in re.finditer(
                    r"(?i)\bCHE[-.\s]*(\d{3})[.,\s]+(\d{3})[.,\s]+(\d{3})\b", full_text
                )
                if f"CHE-{m.group(1)}.{m.group(2)}.{m.group(3)}" != "CHE-030.006.295"
            }
            issuer["uid"] = next(iter(cands)) if len(cands) == 1 else None
        elif not issuer.get("uid"):
            m_comma = [
                f"CHE-{m.group(1)}.{m.group(2)}.{m.group(3)}"
                for m in re.finditer(
                    r"(?i)(?:MWST|TVA|IVA|UID|IDI)[:\s-]*CHE[-.\s]*(\d{3}),(\d{3})[.,](\d{3})\b",
                    full_text,
                )
                if f"CHE-{m.group(1)}.{m.group(2)}.{m.group(3)}" != "CHE-030.006.295"
            ]
            if len(set(m_comma)) == 1:
                issuer["uid"] = m_comma[0]

        # 4. Strip non-CHE VAT IDs (100% of schema UIDs are CHE-XXX.XXX.XXX or null) and ungrounded hallucinated UIDs
        uid_cur = issuer.get("uid")
        if uid_cur:
            uid_s = str(uid_cur).strip()
            uid_digits = re.sub(r"\D", "", uid_s)
            # Exclude VLM header/footer crops (VLM can hallucinate placeholder CHE-012.345.678 on scribbled-out bills;
            # 400/400 train GT UIDs appear in non-VLM OCR/QR).
            non_vlm_text = (
                "\n".join(p.split("[VLM_HEADER_FOOTER_OCR]")[0] for p in ocr_pages)
                if ocr_pages
                else full_text
            )
            uid_search_text = non_vlm_text if non_vlm_text.strip() else full_text
            text_digits = re.sub(r"\D", "", uid_search_text)
            text_alnum_fixed = re.sub(r"[^A-Z0-9]", "", uid_search_text.upper()).translate(
                str.maketrans({"S": "5", "O": "0", "B": "8", "I": "1"})
            )
            if not re.match(r"^CHE-\d{3}\.\d{3}\.\d{3}$", uid_s) or (
                len(uid_digits) == 9
                and uid_digits not in text_digits
                and uid_digits not in text_alnum_fixed
            ):
                issuer["uid"] = None

        # 5. Fr. (Swiss Franc) currency correction only on monetary Fr. amounts with no EUR/€ in OCR
        if (
            cleaned.get("currency") == "EUR"
            and re.search(r"\bFr\.\s*\d+(?:['\u2019.,]\d{3})*[.,](?:\d{2}|-)", full_text)
            and not re.search(r"(€|\bEUR\b)", full_text)
        ):
            cleaned["currency"] = "CHF"

        # 6. ISO 11649 RF payment-reference line-wrap Mod-97 recovery + format guard against PO refs
        ref_val = pay.get("reference")
        if isinstance(ref_val, str):
            ref_norm = norm_spaces(ref_val)
            if ref_norm.startswith("RF") and len(ref_norm) <= 18 and not qr_ref_valid(ref_norm):
                pat = r"\s*".join(re.escape(ch) for ch in ref_norm)
                recovered = False
                for m in re.finditer(pat, full_text):
                    tail_chunk = full_text[m.end() : m.end() + 350]
                    for seg in re.findall(r"([A-Z0-9][A-Z0-9 \t|]{1,24}[A-Z0-9])", tail_chunk):
                        seg_clean = re.sub(r"[^A-Z0-9]", "", seg)
                        if len(seg_clean) < 4:
                            continue
                        cand = ref_norm + seg_clean
                        if 10 <= len(cand) <= 25 and qr_ref_valid(cand):
                            pay["reference"] = cand
                            recovered = True
                            break
                    if recovered:
                        break
            cur_ref = pay.get("reference")
            if isinstance(cur_ref, str):
                cur_norm = norm_spaces(cur_ref)
                if (
                    "/" in cur_ref
                    or len(cur_norm) < 10
                    or not re.match(r"^(?:RF\d{2}[A-Z0-9]+|\d+)$", cur_norm)
                ):
                    pay["reference"] = None
        if not pay.get("reference"):
            rf_cands = []
            for m_rf in re.findall(r"\b(RF\d{2}(?:[ \t]*[A-Z0-9]{2,4}){2,6})\b", full_text):
                c_rf = norm_spaces(m_rf)
                if 10 <= len(c_rf) <= 25 and qr_ref_valid(c_rf) and c_rf not in rf_cands:
                    rf_cands.append(c_rf)
            if len(rf_cands) == 1:
                pay["reference"] = rf_cands[0]

        # 7. Stage 2 VAT-base conservation check ONLY when sum_b is actually printed in OCR
        tot_v = cleaned.get("total")
        sub_v = cleaned.get("subtotal")
        if (
            isinstance(vat_parsed, dict)
            and isinstance(tot_v, (int, float))
            and isinstance(sub_v, (int, float))
        ):
            vlines = vat_parsed.get("vat_lines") or []
            bases = [
                r.get("base")
                for r in vlines
                if isinstance(r, dict) and isinstance(r.get("base"), (int, float))
            ]
            vats = [
                r.get("vat_amount")
                for r in vlines
                if isinstance(r, dict) and isinstance(r.get("vat_amount"), (int, float))
            ]
            if vlines and len(bases) == len(vlines) and len(vats) == len(vlines):
                sum_b = round(sum(bases), 2)
                sum_v = round(sum(vats), 2)
                if sum_v > 0.01 and abs((sum_b + sum_v) - float(tot_v)) <= 0.05:
                    s_w, s_fr = f"{sum_b:.2f}".split(".")
                    s_frac = rf"(?:[.,]{s_fr}|[.,]-)" if s_fr == "00" else rf"[.,]{s_fr}"
                    s_pat = re.compile(
                        rf"(?<!\d){r'[\u2019\',.\s]?'.join(list(s_w))}{s_frac}(?!\d)"
                    )
                    sub_is_swapped = (
                        abs(float(sub_v) - float(tot_v)) <= 0.05
                        or abs(float(sub_v) - sum_v) <= 0.05
                        or (
                            any(abs(float(sub_v) - float(b)) <= 0.05 for b in bases)
                            and bool(s_pat.search(full_text))
                        )
                    )
                    if sub_is_swapped and abs(sum_b - float(sub_v)) > 0.5:
                        cleaned["subtotal"] = sum_b
        elif isinstance(vat_parsed, dict) and tot_v is None and isinstance(sub_v, (int, float)):
            # 7b. Recover (subtotal, total) if LLM put gross total into subtotal and dropped total while VAT proves net+VAT=sub_v.
            vlines = vat_parsed.get("vat_lines") or []
            vats = [
                r.get("vat_amount")
                for r in vlines
                if isinstance(r, dict) and isinstance(r.get("vat_amount"), (int, float))
            ]
            rates = [
                r.get("rate_pct")
                for r in vlines
                if isinstance(r, dict) and isinstance(r.get("rate_pct"), (int, float))
            ]
            if vlines and len(vats) == len(vlines) and len(rates) == 1:
                sum_v = round(sum(vats), 2)
                cand_sub = round(float(sub_v) - sum_v, 2)
                if sum_v > 0.01 and cand_sub > 0.01:
                    expected_vat_on_cand = round(cand_sub * float(rates[0]) / 100.0, 2)
                    expected_vat_on_sub = round(float(sub_v) * float(rates[0]) / 100.0, 2)
                    if (
                        abs(expected_vat_on_cand - sum_v) <= 0.05
                        and abs(expected_vat_on_sub - sum_v) > 1.0
                    ):
                        c_w, c_fr = f"{cand_sub:.2f}".split(".")
                        c_frac = rf"(?:[.,]{c_fr}|[.,]-)" if c_fr == "00" else rf"[.,]{c_fr}"
                        c_pat = re.compile(
                            rf"(?<!\d){r'[\u2019\',.\s]?'.join(list(c_w))}{c_frac}(?!\d)"
                        )
                        if c_pat.search(full_text):
                            cleaned["subtotal"] = cand_sub
                            cleaned["total"] = round(float(sub_v), 2)

        # 9. Explicit labeled invoice number recovery when model dropped number (0/8 FP on GT null-number train docs)
        if not cleaned.get("number"):
            non_vlm_text = (
                "\n".join(p.split("[VLM_HEADER_FOOTER_OCR]")[0] for p in ocr_pages)
                if ocr_pages
                else full_text
            )
            num_search = non_vlm_text if non_vlm_text.strip() else full_text
            num_hits = re.findall(
                r"(?i)\b(?:N°\s*documento|Rechnungsnummer|Beleg-?Nr\.?|Facture\s*n°|N°\s*de\s*facture|Invoice\s*(?:no\.?|number|n°)|Fattura\s*n°?)[ \t:|]*(\d{2,4}[/-]\d{2,4}|\d{4,6})(?![./\d-])",
                num_search,
            )
            if len(set(num_hits)) == 1:
                cleaned["number"] = num_hits[0]

    # 8. Clear buyer Elsinore's own address if mistakenly extracted as issuer.address + normalize apostrophes
    if (
        str(addr.get("street") or "").strip().lower() == "austrasse"
        and str(addr.get("house_number") or "").strip() == "39"
        and str(addr.get("zip") or "").strip() == "4052"
    ):
        for k in ("street", "house_number", "zip", "city", "country"):
            addr[k] = None

    for container, key in (
        (cleaned, "number"),
        (issuer, "name"),
        (addr, "street"),
        (addr, "house_number"),
        (addr, "city"),
    ):
        if isinstance(container.get(key), str):
            container[key] = container[key].replace("\u2019", "'").replace("\u2018", "'")

    if enable_guards and ocr_pages:
        non_vlm_text = "\n".join(p.split("[VLM_HEADER_FOOTER_OCR]")[0] for p in ocr_pages)
        if non_vlm_text.strip():
            for container, key in ((issuer, "name"), (addr, "city")):
                if isinstance(container.get(key), str):
                    container[key] = _snap_to_non_vlm_ocr(container[key], non_vlm_text)

    try:
        return InvoiceExtraction.model_validate(cleaned)
    except ValidationError as error:
        for unreadable in error.errors():
            SubmissionReader._remove_value(cleaned, unreadable["loc"])
        return InvoiceExtraction.model_validate(cleaned)


def _score_predictions(
    preds: list[dict[str, Any]],
    gold_df: pd.DataFrame,
    ocr_map: dict[str, list[str]],
    db: ElsinoreDB,
    *,
    enable_guards: bool,
    subset_ids: set[str] | None = None,
    vat_map: dict[str, dict[str, Any]] | None = None,
) -> dict[str, Any]:
    rows: list[dict[str, str]] = []
    reason_counts: Counter = Counter()
    for p in preds:
        did = p["id"]
        if subset_ids is not None and did not in subset_ids:
            continue
        vp = (vat_map.get(did) or {}).get("parsed") if vat_map is not None else None
        ext = _safe_postprocess(
            salvage_pred_parsed(p),
            ocr_map.get(did, []),
            db,
            enable_guards=enable_guards,
            vat_parsed=vp,
        )
        printed_vat = (
            resolve_printed_vat_amounts(vp, ext.subtotal, ext.total)
            if vat_map is not None
            else None
        )
        reasons = db.check_invoice(ext, printed_vat_amounts=printed_vat)
        disp = Disposition.NOT_PAY if reasons else Disposition.PAY
        for r in reasons:
            reason_counts[r] += 1
        rows.append(
            {
                SubmissionColumn.ID.value: did,
                SubmissionColumn.EXTRACTION.value: ext.model_dump_json(),
                SubmissionColumn.DISPOSITION.value: disp.value,
            }
        )

    pred_df = pd.DataFrame(rows)
    gt_parsed = SubmissionReader.read_ground_truths(gold_df)
    pred_parsed = SubmissionReader.read_predictions(pred_df)
    sc = Scorer.run(gt_parsed, pred_parsed, only_submitted=True)
    return {
        "n": sc.invoice_count,
        "extraction": round(sc.extraction_score, 4),
        "classification": round(sc.classification_score, 4),
        "leaderboard": round(sc.leaderboard_score, 4),
        "top_reasons": dict(reason_counts.most_common(8)),
    }


def _eval_noisy_stress(
    noisy_preds: list[dict[str, Any]],
    noisy_gold_jsonl: Path,
    db: ElsinoreDB,
    *,
    enable_guards: bool,
) -> dict[str, Any]:
    golds = {
        r["id"]: json.loads(r["messages"][2]["content"])
        for r in map(json.loads, noisy_gold_jsonl.read_text(encoding="utf-8").splitlines())
    }
    ocr_texts = {
        r["id"]: [r["messages"][1]["content"]]
        for r in map(json.loads, noisy_gold_jsonl.read_text(encoding="utf-8").splitlines())
    }

    pres_scores: list[float] = []
    null_hits = 0
    null_tot = 0
    for p in noisy_preds:
        did = p["id"]
        g = golds[did]
        ext = _safe_postprocess(p.get("parsed"), ocr_texts[did], db, enable_guards=enable_guards)
        if "__nulltrap_" in did:
            field = did.split("__nulltrap_")[-1]
            null_tot += 1
            val = (
                ext.payment.iban
                if field == "payment.iban"
                else (ext.issuer.uid if field == "issuer.uid" else getattr(ext, field))
            )
            if val is None:
                null_hits += 1
        else:
            g_ext = InvoiceExtraction.model_validate(g)
            pres_scores.append(Scorer.score_extraction(g_ext, ext).weighted_mean)

    return {
        "noisy_pres_n": len(pres_scores),
        "noisy_pres_field_acc": round(sum(pres_scores) / max(1, len(pres_scores)), 4),
        "nulltrap_n": null_tot,
        "nulltrap_null_recall": round(null_hits / max(1, null_tot), 4),
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-dir", type=Path, default=Path("data"))
    parser.add_argument("--cache-dir", type=Path, default=Path("cache"))
    parser.add_argument("--test-out", type=Path, default=Path("submission.csv"))
    parser.add_argument("--stage2-vat", type=Path, default=None)
    args = parser.parse_args()

    stage2_path = args.stage2_vat or (args.cache_dir / "stage2_vat_preds.jsonl")
    vat_map: dict[str, dict[str, Any]] | None = None
    if stage2_path.is_file():
        vat_map = {
            r["id"]: r
            for r in map(json.loads, stage2_path.read_text(encoding="utf-8").splitlines())
        }

    db = ElsinoreDB(args.data_dir / "elsinore.sqlite")
    gold_df = pd.read_csv(args.data_dir / "train.csv", dtype=str, keep_default_na=False)
    split = json.loads((args.cache_dir / "split_320_80.json").read_text(encoding="utf-8"))
    unseen_ids = set(split["val_unseen_ids"])
    seen_ids = set(split["val_seen_ids"])
    ocr_map = {
        r["id"]: r["pages_text"]
        for r in map(
            json.loads, (args.cache_dir / "ocr_all.jsonl").read_text(encoding="utf-8").splitlines()
        )
    }

    report: dict[str, Any] = {}
    for ep_name in ("ep2", "ep3"):
        p_path = args.cache_dir / f"pathb_val_clean_{ep_name}.jsonl"
        if not p_path.is_file():
            continue
        preds = [
            json.loads(l) for l in p_path.read_text(encoding="utf-8").splitlines() if l.strip()
        ]
        report[f"{ep_name}_raw"] = {
            "overall": _score_predictions(preds, gold_df, ocr_map, db, enable_guards=False),
            "unseen": _score_predictions(
                preds, gold_df, ocr_map, db, enable_guards=False, subset_ids=unseen_ids
            ),
            "seen": _score_predictions(
                preds, gold_df, ocr_map, db, enable_guards=False, subset_ids=seen_ids
            ),
        }
        report[f"{ep_name}_guarded"] = {
            "overall": _score_predictions(preds, gold_df, ocr_map, db, enable_guards=True),
            "unseen": _score_predictions(
                preds, gold_df, ocr_map, db, enable_guards=True, subset_ids=unseen_ids
            ),
            "seen": _score_predictions(
                preds, gold_df, ocr_map, db, enable_guards=True, subset_ids=seen_ids
            ),
        }
        if vat_map is not None:
            report[f"{ep_name}_guarded_stage2"] = {
                "overall": _score_predictions(
                    preds, gold_df, ocr_map, db, enable_guards=True, vat_map=vat_map
                ),
                "unseen": _score_predictions(
                    preds,
                    gold_df,
                    ocr_map,
                    db,
                    enable_guards=True,
                    subset_ids=unseen_ids,
                    vat_map=vat_map,
                ),
                "seen": _score_predictions(
                    preds,
                    gold_df,
                    ocr_map,
                    db,
                    enable_guards=True,
                    subset_ids=seen_ids,
                    vat_map=vat_map,
                ),
            }

    noisy_path = args.cache_dir / "pathb_val_noisy.jsonl"
    if noisy_path.is_file():
        noisy_preds = [
            json.loads(l) for l in noisy_path.read_text(encoding="utf-8").splitlines() if l.strip()
        ]
        report["val_noisy_raw"] = _eval_noisy_stress(
            noisy_preds, args.cache_dir / "sft_val_noisy.jsonl", db, enable_guards=False
        )
        report["val_noisy_guarded"] = _eval_noisy_stress(
            noisy_preds, args.cache_dir / "sft_val_noisy.jsonl", db, enable_guards=True
        )

    test_path = args.cache_dir / "pathb_test_preds.jsonl"
    if test_path.is_file():
        test_preds = {
            r["id"]: r for r in map(json.loads, test_path.read_text(encoding="utf-8").splitlines())
        }
        tmpl_df = pd.read_csv(args.data_dir / "submission.csv", dtype=str, keep_default_na=False)
        out_rows = []
        disp_counts: Counter = Counter()
        for _, tmpl in tmpl_df.iterrows():
            did = tmpl["id"]
            vp = (vat_map.get(did) or {}).get("parsed") if vat_map is not None else None
            ext = _safe_postprocess(
                (test_preds.get(did) or {}).get("parsed"),
                ocr_map.get(did, []),
                db,
                enable_guards=True,
                vat_parsed=vp,
            )
            printed_vat = (
                resolve_printed_vat_amounts(vp, ext.subtotal, ext.total)
                if vat_map is not None
                else None
            )
            reasons = db.check_invoice(ext, printed_vat_amounts=printed_vat)
            disp = Disposition.NOT_PAY if reasons else Disposition.PAY
            disp_counts[disp.value] += 1
            out_rows.append(
                {
                    SubmissionColumn.ID.value: did,
                    SubmissionColumn.EXTRACTION.value: ext.model_dump_json(),
                    SubmissionColumn.DISPOSITION.value: disp.value,
                }
            )
        cols = [
            SubmissionColumn.ID.value,
            SubmissionColumn.EXTRACTION.value,
            SubmissionColumn.DISPOSITION.value,
        ]
        with args.test_out.open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=cols)
            writer.writeheader()
            writer.writerows(out_rows)
        SubmissionReader.read_predictions(
            pd.read_csv(args.test_out, dtype=str, keep_default_na=False)
        )
        report["test_submission"] = {
            "file": str(args.test_out),
            "rows": len(out_rows),
            "dispositions": dict(disp_counts),
        }

    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
