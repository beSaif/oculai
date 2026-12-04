"""Build 5-fold grouped CV + v3 SFT datasets (tilt-aware layout + QR-bill consistency + label contrasts)."""

from __future__ import annotations

import argparse
import csv
import json
import random
import re
from collections import defaultdict
from pathlib import Path
from typing import Any

from src.build_sft_data import (
    _apply_presentation_noise,
    _has_rare_null,
    _inject_aligned_typo,
    _redact_field_in_pages,
    _vendor_cluster_key,
    build_user_prompt,
)
from src.build_sft_v2 import _inject_wrap_and_bleed
from utils.models import InvoiceExtraction

SYSTEM_PROMPT_V3 = """Extract the fields of this Swiss or European invoice as one valid JSON object matching the exact schema below and nothing else.
Rules:
1. Copy printed strings (number, issuer.name, issuer.address fields, issuer.uid, payment.iban, payment.reference) VERBATIM from the document — NEVER autocorrect typos, doubled letters, missing letters, or transpositions (e.g. keep "Auttomatisme", "GmbHH", "Strassse"). Always output straight ASCII apostrophes (') and ignore standalone 1-3 letter decorative logo initials preceding the letterhead when absent from footer/email/QR. Copy issuer.address.city verbatim from the postal zip+city line, never replacing it with a translated country name on the following line.
2. Output null for any field that is absent, blank, blurred out, or scribbled over. Treat Beleg-Nr., Rechnungs-Nr., Faktura-Nr., Réf. facture, Document no., Fattura n., or Facture n° as the invoice number when printed. NEVER substitute delivery notes (LS-/BL-/DN-/Lieferschein/DDT), customer numbers (Ihre Kundennummer/Client ID/Code client), PO refs (Your reference/62617/13), or item/SKU codes (e.g. STE-343) for number or payment.reference (valid payment references are strictly RF... or 27-digit QRR). Never recompute a missing total from subtotal+VAT or copy subtotal when no grand-total line (Total/Amount due/Totale documento/Gesamtbetrag) is printed, and never invent an IBAN from a BIC or QRR.
3. issuer is the vendor/supplier billing Elsinore Research AG (never output Elsinore Research AG as issuer, Elsinore's buyer UID CHE-030.006.295 as issuer.uid, or Elsinore's buyer address Austrasse 39, 4052 Basel as issuer.address).
4. Treat "Pay by" / "Fälligkeit" / "Pagabile entro" / "Date d'échéance" / "DATA DI SCADENZA" as due_on. Strip trailing tax labels (MWST/TVA/IVA/VAT) from issuer.uid; only output Swiss CHE-XXX.XXX.XXX UIDs for issuer.uid (null if absent or foreign-only VAT). Dates must be YYYY-MM-DD, currency CHF or EUR, country a 2-letter ISO code. Note " | " marks column separations, [SWISS_QR_BILL_DECODED] gives exact barcode fields for unredacted QR slips, and [VLM_HEADER_FOOTER_OCR] provides zoomed header/footer verification (use it when PP-OCRv6 dropped a trailing word, postcode half, or blurred digit, while preserving genuine 1-char optical spelling typos printed in page text / QR).
Schema: {"number": str|null, "issued_on": "YYYY-MM-DD"|null, "due_on": "YYYY-MM-DD"|null, "currency": "CHF"|"EUR"|null, "issuer": {"name": str|null, "address": {"street": str|null, "house_number": str|null, "zip": str|null, "city": str|null, "country": str|null}, "uid": str|null}, "subtotal": float|null, "total": float|null, "payment": {"iban": str|null, "reference": str|null}}"""


def make_example_v3(
    doc_id: str, pages_text: list[str], target_obj: dict[str, Any], meta: dict[str, Any]
) -> dict[str, Any]:
    canonical = InvoiceExtraction.model_validate(target_obj).model_dump_json()
    return {
        "id": doc_id,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT_V3},
            {"role": "user", "content": build_user_prompt(doc_id, pages_text)},
            {"role": "assistant", "content": canonical},
        ],
        "meta": meta,
    }


def _sync_qr_after_redact(pages: list[str], field: str) -> list[str]:
    """Ensure synthetic nulltrap redactions also redact the corresponding line in [SWISS_QR_BILL_DECODED]."""
    if not pages or "[SWISS_QR_BILL_DECODED]" not in pages[-1]:
        return pages
    key_map = {
        "total": "total",
        "payment.iban": "payment.iban",
        "payment.reference": "payment.reference",
    }
    qr_key = key_map.get(field)
    if not qr_key:
        return pages
    out = list(pages)
    out[-1] = re.sub(rf"(?m)^{re.escape(qr_key)}:.*$", f"{qr_key}: [REDACTED]", out[-1])
    return out


def _sync_qr_after_typo(
    pages: list[str], orig_ext: dict[str, Any], typo_ext: dict[str, Any]
) -> list[str]:
    """Mirror synthetic issuer/address typos into [SWISS_QR_BILL_DECODED] when present."""
    if not pages or "[SWISS_QR_BILL_DECODED]" not in pages[-1]:
        return pages
    out = list(pages)
    o_iss, t_iss = orig_ext.get("issuer") or {}, typo_ext.get("issuer") or {}
    o_addr, t_addr = o_iss.get("address") or {}, t_iss.get("address") or {}
    for key, ov, tv in (
        ("issuer.name", o_iss.get("name"), t_iss.get("name")),
        ("issuer.address.street", o_addr.get("street"), t_addr.get("street")),
        ("issuer.address.city", o_addr.get("city"), t_addr.get("city")),
    ):
        if ov and tv and ov != tv:
            out[-1] = out[-1].replace(f"{key}: {ov}", f"{key}: {tv}")
    return out


def _redact_number_flex(
    pages_text: list[str], ext: dict[str, Any], rng: random.Random
) -> tuple[list[str], bool]:
    """Redact invoice number including spacing variants inside [VLM_HEADER_FOOTER_OCR]."""
    num = (ext.get("number") or "").strip()
    if not num:
        return pages_text, False
    parts = [re.escape(ch) if ch not in "/-." else rf"\s*{re.escape(ch)}\s*" for ch in num]
    pat = re.compile("".join(parts))
    marker = rng.choice(["[REDACTED]", "XXXX", "____"])
    new_pages = [pat.sub(marker, p) for p in pages_text]
    return new_pages, (new_pages != pages_text)


def _inject_aligned_typo_v3(
    pages_text: list[str], ext: dict[str, Any], rng: random.Random
) -> tuple[list[str], dict[str, Any], bool]:
    """Inject double/drop/swap 1-char typo identically across pages and target (name, street, or city)."""
    iss = ext.get("issuer") or {}
    addr = iss.get("address") or {}
    candidates = [
        ("name", (iss.get("name") or "").strip()),
        ("street", (addr.get("street") or "").strip()),
        ("city", (addr.get("city") or "").strip()),
    ]
    rng.shuffle(candidates)
    for field, val in candidates:
        if len(val) < 6:
            continue
        idxs = [
            i
            for i in range(2, len(val) - 2)
            if val[i].isalpha() and val[i].islower() and val[i - 1].isalpha()
        ]
        if not idxs:
            continue
        pat = re.compile(re.escape(val))
        if not any(pat.search(p) for p in pages_text):
            continue
        idx = rng.choice(idxs)
        op = rng.choice(["double", "drop", "swap"])
        if op == "double":
            typo_val = val[:idx] + val[idx] + val[idx:]
        elif op == "drop":
            typo_val = val[:idx] + val[idx + 1 :]
        else:
            if val[idx] == val[idx - 1]:
                continue
            typo_val = val[: idx - 1] + val[idx] + val[idx - 1] + val[idx + 1 :]
        if typo_val == val:
            continue
        new_pages = [pat.sub(typo_val, p) for p in pages_text]
        new_ext = json.loads(json.dumps(ext))
        if field == "name":
            new_ext["issuer"]["name"] = typo_val
        else:
            new_ext["issuer"]["address"][field] = typo_val
        return new_pages, new_ext, True
    return _inject_aligned_typo(pages_text, ext, rng)


def _inject_vlm_rescue(
    pages_text: list[str], ext: dict[str, Any], rng: random.Random
) -> tuple[list[str], bool]:
    """Degrade a trailing legal suffix or spaced word in PP-OCRv6 body while keeping [VLM_HEADER_FOOTER_OCR] intact."""
    if not pages_text or "[VLM_HEADER_FOOTER_OCR]" not in pages_text[-1]:
        return pages_text, False
    name = ((ext.get("issuer") or {}).get("name") or "").strip()
    city = (((ext.get("issuer") or {}).get("address") or {}).get("city") or "").strip()
    target = name if (len(name.split()) >= 2 and rng.random() < 0.65) else city
    toks = target.split()
    if len(toks) < 2:
        return pages_text, False
    drop_ver = " ".join(toks[:-1])
    out = list(pages_text)
    changed = False
    for pi in range(len(out)):
        body, sep, tail = (
            out[pi].partition("[VLM_HEADER_FOOTER_OCR]")
            if pi == len(out) - 1
            else (out[pi], "", "")
        )
        if target in body:
            body = body.replace(target, drop_ver)
            out[pi] = body + sep + tail
            changed = True
    return out, changed


def _inject_logo_monogram(
    pages_text: list[str], ext: dict[str, Any], rng: random.Random
) -> tuple[list[str], bool]:
    """Prepend a 2-letter uppercase logo monogram before issuer.name on header only."""
    name = ((ext.get("issuer") or {}).get("name") or "").strip()
    if not pages_text or not name or name not in pages_text[0]:
        return pages_text, False
    initials = "".join(w[0].upper() for w in name.split()[:2] if w and w[0].isalpha())
    if len(initials) < 2 or f"{initials} " in name:
        return pages_text, False
    out = list(pages_text)
    out[0] = out[0].replace(name, f"{initials} | {name}", 1)
    return out, True


def _inject_buyer_uid_distractor(
    pages_text: list[str], rng: random.Random
) -> tuple[list[str], bool]:
    """Insert buyer UID (CHE-030.006.295) near Elsinore address if absent so model never confuses buyer UID for issuer.uid."""
    if not pages_text or "CHE-030.006.295" in pages_text[0]:
        return pages_text, False
    m = re.search(r"(4052\s+Basel[^\n]*)", pages_text[0])
    if not m:
        return pages_text, False
    lbl = rng.choice(
        [
            "Ihre UID: CHE-030.006.295",
            "Customer UID: CHE-030.006.295",
            "UID cliente: CHE-030.006.295",
        ]
    )
    out = list(pages_text)
    out[0] = out[0][: m.end()] + "\n" + lbl + out[0][m.end() :]
    return out, True


def _synthesize_fold_train_v3(
    train_recs: list[dict[str, Any]], rng: random.Random
) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    for rec in train_recs:
        items.append(
            make_example_v3(
                rec["id"],
                rec["pages_text"],
                rec["extraction"],
                {"source": "clean", "base_id": rec["id"]},
            )
        )

    # 1. Paired Beleg-Nr / Faktura-Nr / Réf. facture positives + negative number redactions (never "pay by"!)
    num_cues = ("beleg-nr", "faktura-nr", "réf. facture")
    cue_recs = [
        r for r in train_recs if any(any(c in p.lower() for c in num_cues) for p in r["pages_text"])
    ]
    rng.shuffle(cue_recs)
    for rec in cue_recs[:25]:
        items.append(
            make_example_v3(
                f"{rec['id']}__cue_pos",
                rec["pages_text"],
                rec["extraction"],
                {"source": "cue_pos", "base_id": rec["id"]},
            )
        )
        if rec["extraction"].get("number"):
            red_pages, ok = _redact_number_flex(rec["pages_text"], rec["extraction"], rng)
            if ok:
                neg_ext = json.loads(json.dumps(rec["extraction"]))
                neg_ext["number"] = None
                items.append(
                    make_example_v3(
                        f"{rec['id']}__cue_neg",
                        red_pages,
                        neg_ext,
                        {"source": "cue_neg", "base_id": rec["id"]},
                    )
                )

    # 2. Oversample real rare nulls (number / total / iban / uid) with presentation noise
    for rec in train_recs:
        ext = rec["extraction"]
        if (
            ext.get("number") is None
            or ext.get("total") is None
            or (ext.get("issuer") or {}).get("uid") is None
        ):
            noisy_p = _apply_presentation_noise(rec["pages_text"], ext, rng)
            items.append(
                make_example_v3(
                    f"{rec['id']}__osnull",
                    noisy_p,
                    ext,
                    {"source": "oversample_null", "base_id": rec["id"]},
                )
            )

    # 3. Buyer UID distractor contrasts (up to 20)
    pool = list(train_recs)
    rng.shuffle(pool)
    buyer_added = 0
    for rec in pool:
        if buyer_added >= 20:
            break
        b_pages, ok = _inject_buyer_uid_distractor(rec["pages_text"], rng)
        if ok:
            items.append(
                make_example_v3(
                    f"{rec['id']}__buyer_uid",
                    b_pages,
                    rec["extraction"],
                    {"source": "buyer_uid", "base_id": rec["id"]},
                )
            )
            buyer_added += 1

    # 4. Balanced synthetic redaction null-traps (10 per field = 40) with QR redaction sync
    rng.shuffle(pool)
    for field in ("total", "number", "payment.iban", "issuer.uid"):
        added = 0
        for rec in pool:
            if added >= 10:
                break
            if field == "number":
                red_pages, ok = _redact_number_flex(rec["pages_text"], rec["extraction"], rng)
            else:
                red_pages, ok = _redact_field_in_pages(
                    rec["pages_text"], field, rec["extraction"], rng
                )
            if not ok:
                continue
            red_pages = _sync_qr_after_redact(red_pages, field)
            neg_ext = json.loads(json.dumps(rec["extraction"]))
            if field == "payment.iban":
                neg_ext["payment"]["iban"] = None
            elif field == "issuer.uid":
                neg_ext["issuer"]["uid"] = None
            else:
                neg_ext[field] = None
            items.append(
                make_example_v3(
                    f"{rec['id']}__redact_{field}",
                    red_pages,
                    neg_ext,
                    {"source": f"redact_{field}", "base_id": rec["id"]},
                )
            )
            added += 1

    # 5. Multi-column RF bleed & wrap contrasts (up to 36)
    rng.shuffle(pool)
    wrap_added = 0
    for rec in pool:
        if wrap_added >= 36:
            break
        w_pages, ok = _inject_wrap_and_bleed(rec["pages_text"], rec["extraction"], rng)
        if ok:
            items.append(
                make_example_v3(
                    f"{rec['id']}__wrap",
                    w_pages,
                    rec["extraction"],
                    {"source": "wrap_bleed", "base_id": rec["id"]},
                )
            )
            wrap_added += 1

    # 6. Aligned typos across name/street/city (with QR sync + 50% VLM-autocorrect conflict contrast)
    rng.shuffle(pool)
    typo_added = 0
    for rec in pool:
        if typo_added >= 56:
            break
        t_pages, t_ext, ok = _inject_aligned_typo_v3(rec["pages_text"], rec["extraction"], rng)
        if ok:
            t_pages = _sync_qr_after_typo(t_pages, rec["extraction"], t_ext)
            if (
                t_pages
                and "[VLM_HEADER_FOOTER_OCR]" in t_pages[-1]
                and "[VLM_HEADER_FOOTER_OCR]" in rec["pages_text"][-1]
                and rng.random() < 0.5
            ):
                vlm_orig = (
                    "[VLM_HEADER_FOOTER_OCR]"
                    + rec["pages_text"][-1].split("[VLM_HEADER_FOOTER_OCR]", 1)[1]
                )
                prefix = t_pages[-1].split("[VLM_HEADER_FOOTER_OCR]", 1)[0]
                t_pages[-1] = prefix + vlm_orig
            items.append(
                make_example_v3(
                    f"{rec['id']}__typo",
                    t_pages,
                    t_ext,
                    {"source": "aligned_typo", "base_id": rec["id"]},
                )
            )
            typo_added += 1

    # 7. Synthetic VLM-rescue contrasts + logo-monogram distractors
    rng.shuffle(pool)
    vlm_added = 0
    for rec in pool:
        if vlm_added >= 16:
            break
        v_pages, ok = _inject_vlm_rescue(rec["pages_text"], rec["extraction"], rng)
        if ok:
            items.append(
                make_example_v3(
                    f"{rec['id']}__vlmres",
                    v_pages,
                    rec["extraction"],
                    {"source": "vlm_rescue", "base_id": rec["id"]},
                )
            )
            vlm_added += 1
    rng.shuffle(pool)
    logo_added = 0
    for rec in pool:
        if logo_added >= 12:
            break
        l_pages, ok = _inject_logo_monogram(rec["pages_text"], rec["extraction"], rng)
        if ok:
            items.append(
                make_example_v3(
                    f"{rec['id']}__logo",
                    l_pages,
                    rec["extraction"],
                    {"source": "logo_monogram", "base_id": rec["id"]},
                )
            )
            logo_added += 1

    rng.shuffle(pool)
    for rec in pool[:24]:
        n_pages = _apply_presentation_noise(rec["pages_text"], rec["extraction"], rng)
        items.append(
            make_example_v3(
                f"{rec['id']}__pres",
                n_pages,
                rec["extraction"],
                {"source": "pres_noise", "base_id": rec["id"]},
            )
        )

    rng.shuffle(items)
    return items


def _build_val_noisy_v3(val_recs: list[dict[str, Any]], rng: random.Random) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for rec in val_recs:
        n_pages = _apply_presentation_noise(rec["pages_text"], rec["extraction"], rng)
        w_pages, _ = _inject_wrap_and_bleed(n_pages, rec["extraction"], rng)
        t_pages, t_ext, ok = _inject_aligned_typo_v3(w_pages, rec["extraction"], rng)
        if ok:
            t_pages = _sync_qr_after_typo(t_pages, rec["extraction"], t_ext)
        rows.append(
            make_example_v3(
                rec["id"],
                t_pages if ok else w_pages,
                t_ext if ok else rec["extraction"],
                {"kind": "pres_wrap_typo"},
            )
        )
    for field in ("total", "number", "payment.iban", "issuer.uid"):
        added = 0
        for rec in val_recs:
            if added >= 6:
                break
            if field == "number":
                red_pages, ok = _redact_number_flex(rec["pages_text"], rec["extraction"], rng)
            else:
                red_pages, ok = _redact_field_in_pages(
                    rec["pages_text"], field, rec["extraction"], rng
                )
            if not ok:
                continue
            red_pages = _sync_qr_after_redact(red_pages, field)
            neg_ext = json.loads(json.dumps(rec["extraction"]))
            if field == "payment.iban":
                neg_ext["payment"]["iban"] = None
            elif field == "issuer.uid":
                neg_ext["issuer"]["uid"] = None
            else:
                neg_ext[field] = None
            rows.append(
                make_example_v3(
                    f"{rec['id']}__nulltrap_{field}",
                    red_pages,
                    neg_ext,
                    {"kind": f"nulltrap_{field}"},
                )
            )
            added += 1
    return rows


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Build 5-fold grouped CV and full v3 SFT datasets."
    )
    parser.add_argument("--data-dir", type=Path, default=Path("data"))
    parser.add_argument("--ocr-file", type=Path, default=Path("cache/ocr_v3.jsonl"))
    parser.add_argument("--out-dir", type=Path, default=Path("cache/v3_folds"))
    parser.add_argument("--k-folds", type=int, default=5)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    rng = random.Random(args.seed)
    ocr_map = {
        r["id"]: r
        for r in map(json.loads, args.ocr_file.read_text(encoding="utf-8").splitlines())
        if r
    }
    with (args.data_dir / "train.csv").open(encoding="utf-8") as f:
        train_rows = list(csv.DictReader(f))

    records: list[dict[str, Any]] = []
    clusters: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in train_rows:
        ext = json.loads(row["extraction"])
        rec = {
            "id": row["id"],
            "disposition": row["disposition"],
            "extraction": ext,
            "cluster": _vendor_cluster_key(ext),
            "rare_null": _has_rare_null(ext),
            "beleg": ext.get("number") is not None
            and any("beleg-nr" in p.lower() for p in ocr_map[row["id"]]["pages_text"]),
            "pages_text": ocr_map[row["id"]]["pages_text"],
        }
        records.append(rec)
        clusters[rec["cluster"]].append(rec)

    cluster_list = list(clusters.values())
    rng.shuffle(cluster_list)
    cluster_list.sort(
        key=lambda grp: (
            -sum(x["beleg"] for x in grp),
            -sum(x["rare_null"] for x in grp),
            -len(grp),
        )
    )
    folds: list[list[dict[str, Any]]] = [[] for _ in range(args.k_folds)]
    for grp in cluster_list:
        target_f = min(
            range(args.k_folds),
            key=lambda fi: (
                len(folds[fi]),
                sum(x["rare_null"] for x in folds[fi]),
                sum(x["beleg"] for x in folds[fi]),
            ),
        )
        folds[target_f].extend(grp)

    args.out_dir.mkdir(parents=True, exist_ok=True)
    fold_summary = []
    for fi in range(args.k_folds):
        val_recs = folds[fi]
        val_ids = {r["id"] for r in val_recs}
        tr_recs = [r for r in records if r["id"] not in val_ids]
        tr_items = _synthesize_fold_train_v3(tr_recs, random.Random(args.seed + fi + 1))
        val_items = [
            make_example_v3(
                r["id"],
                r["pages_text"],
                r["extraction"],
                {"fold": fi, "disposition": r["disposition"]},
            )
            for r in val_recs
        ]
        val_noisy = _build_val_noisy_v3(val_recs, random.Random(args.seed + 100 + fi))

        (args.out_dir / f"fold_{fi}_train.jsonl").write_text(
            "\n".join(json.dumps(x, ensure_ascii=False) for x in tr_items) + "\n", encoding="utf-8"
        )
        (args.out_dir / f"fold_{fi}_val.jsonl").write_text(
            "\n".join(json.dumps(x, ensure_ascii=False) for x in val_items) + "\n", encoding="utf-8"
        )
        (args.out_dir / f"fold_{fi}_noisy.jsonl").write_text(
            "\n".join(json.dumps(x, ensure_ascii=False) for x in val_noisy) + "\n", encoding="utf-8"
        )
        fold_summary.append({"fold": fi, "val_n": len(val_recs), "train_sft_n": len(tr_items)})

    full_items = _synthesize_fold_train_v3(records, random.Random(args.seed + 999))
    (args.out_dir / "full400_train.jsonl").write_text(
        "\n".join(json.dumps(x, ensure_ascii=False) for x in full_items) + "\n", encoding="utf-8"
    )
    (args.out_dir / "folds_meta.json").write_text(
        json.dumps({"folds": fold_summary, "full400_sft_n": len(full_items)}, indent=2),
        encoding="utf-8",
    )
    print(json.dumps({"folds": fold_summary, "full400_sft_n": len(full_items)}, indent=2))


if __name__ == "__main__":
    main()
