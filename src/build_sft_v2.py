"""Build 5-fold grouped CV + v2 SFT datasets with paired Beleg-Nr. contrasts and multi-column/wrap hardening."""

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
from utils.models import InvoiceExtraction

SYSTEM_PROMPT_V2 = """Extract the fields of this Swiss or European invoice as one valid JSON object matching the exact schema below and nothing else.
Rules:
1. Copy printed strings (number, issuer.name, issuer.address fields, issuer.uid, payment.iban, payment.reference) VERBATIM from the document — NEVER autocorrect typos, doubled letters, or misspellings (e.g. keep "Auttomatisme").
2. Output null for any field that is absent, blank, blurred out, or scribbled over. Treat Beleg-Nr., Rechnungs-Nr., Document no., Fattura n., or Facture n° as the invoice number when printed (never substitute delivery note identifiers like LS-/BL-/DN-/Lieferschein/DDT). Never recompute a missing total from subtotal+VAT, and never invent an IBAN from a BIC.
3. issuer is the vendor/supplier billing Elsinore Research AG (never output Elsinore Research AG as issuer).
4. Strip trailing tax labels (MWST/TVA/IVA/VAT) from issuer.uid; only output Swiss CHE-XXX.XXX.XXX UIDs for issuer.uid (null if absent or foreign-only VAT). Dates must be YYYY-MM-DD, currency CHF or EUR, country a 2-letter ISO code. Note " | " marks column separations on the same visual row.
Schema: {"number": str|null, "issued_on": "YYYY-MM-DD"|null, "due_on": "YYYY-MM-DD"|null, "currency": "CHF"|"EUR"|null, "issuer": {"name": str|null, "address": {"street": str|null, "house_number": str|null, "zip": str|null, "city": str|null, "country": str|null}, "uid": str|null}, "subtotal": float|null, "total": float|null, "payment": {"iban": str|null, "reference": str|null}}"""


def make_example_v2(
    doc_id: str, pages_text: list[str], target_obj: dict[str, Any], meta: dict[str, Any]
) -> dict[str, Any]:
    canonical = InvoiceExtraction.model_validate(target_obj).model_dump_json()
    return {
        "id": doc_id,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT_V2},
            {"role": "user", "content": build_user_prompt(doc_id, pages_text)},
            {"role": "assistant", "content": canonical},
        ],
        "meta": meta,
    }


def _inject_wrap_and_bleed(
    pages_text: list[str], ext: dict[str, Any], rng: random.Random
) -> tuple[list[str], bool]:
    """Simulate vertical label wrapping and multi-column footer neighbor tokens without corrupting target values."""
    out = list(pages_text)
    changed = False

    # 1. Split ISO 11649 RF reference across column tokens or append adjacent Trade Register distractor
    ref = (ext.get("payment") or {}).get("reference")
    if isinstance(ref, str) and ref.startswith("RF") and len(ref) >= 12:
        spaced = " ".join(ref[i : i + 4] for i in range(0, len(ref), 4))
        mid = max(8, len(spaced) // 2)
        if " " in spaced[mid - 2 : mid + 3]:
            cut = spaced.find(" ", mid - 2)
            head_r, tail_r = spaced[:cut], spaced[cut + 1 :]
            distractor = f"B{rng.randint(100000, 999999)}"
            for pi, p in enumerate(out):
                if spaced in p:
                    # Half put tail on left with pipe separator, half wrap across line with distractor
                    repl = (
                        f"{tail_r} | Reference: {head_r} | {distractor}"
                        if rng.random() < 0.5
                        else f"Reference: {head_r} | {distractor}\n{tail_r}"
                    )
                    out[pi] = p.replace(spaced, repl, 1)
                    changed = True
                    break

    # 2. Wrap Italian/German multi-word date labels around their printed date line
    if out:
        for lbl_a, lbl_b in [
            ("DATA EMISSIONE", "DATA\n{date_line}\nEMISSIONE"),
            ("DATA DI SCADENZA", "DATA DI\n{date_line}\nSCADENZA"),
            ("Fälligkeitsdatum", "Fälligkeits-\n{date_line}\ndatum"),
        ]:
            m = re.search(
                rf"({re.escape(lbl_a)})\s+([0-9]{{1,2}}[./\s]+[A-Za-zäöüàéè0-9]+[./\s]+[0-9]{{2,4}})",
                out[0],
                re.IGNORECASE,
            )
            if m:
                out[0] = (
                    out[0][: m.start()] + lbl_b.format(date_line=m.group(2)) + out[0][m.end() :]
                )
                changed = True
                break

    return out, changed


def _synthesize_fold_train(
    train_recs: list[dict[str, Any]], rng: random.Random
) -> list[dict[str, Any]]:
    """Generate clean + targeted Beleg-Nr / wrap / redaction / typo SFT examples strictly inside one train fold."""
    items: list[dict[str, Any]] = []
    for rec in train_recs:
        items.append(
            make_example_v2(
                rec["id"],
                rec["pages_text"],
                rec["extraction"],
                {"source": "clean", "base_id": rec["id"]},
            )
        )

    # 1. Oversample Beleg-Nr positives (2x) + paired Beleg-Nr negative contrasts (only LS/BL/DN survives -> null)
    beleg_recs = [
        r
        for r in train_recs
        if r["extraction"].get("number") and any("beleg-nr" in p.lower() for p in r["pages_text"])
    ]
    for rec in beleg_recs:
        items.append(
            make_example_v2(
                f"{rec['id']}__beleg_pos",
                rec["pages_text"],
                rec["extraction"],
                {"source": "beleg_pos", "base_id": rec["id"]},
            )
        )
        red_pages, ok = _redact_field_in_pages(rec["pages_text"], "number", rec["extraction"], rng)
        if ok:
            neg_ext = json.loads(json.dumps(rec["extraction"]))
            neg_ext["number"] = None
            items.append(
                make_example_v2(
                    f"{rec['id']}__beleg_neg",
                    red_pages,
                    neg_ext,
                    {"source": "beleg_neg", "base_id": rec["id"]},
                )
            )

    # 2. Oversample real rare nulls (number / total / iban) with jitter
    for rec in train_recs:
        if rec["extraction"].get("number") is None or rec["extraction"].get("total") is None:
            noisy_p = _apply_presentation_noise(rec["pages_text"], rec["extraction"], rng)
            items.append(
                make_example_v2(
                    f"{rec['id']}__osnull",
                    noisy_p,
                    rec["extraction"],
                    {"source": "oversample_null", "base_id": rec["id"]},
                )
            )

    # 3. Balanced synthetic redaction null-traps (10 per field = 40 total)
    pool = list(train_recs)
    rng.shuffle(pool)
    for field in ("total", "number", "payment.iban", "issuer.uid"):
        added = 0
        for rec in pool:
            if added >= 10:
                break
            red_pages, ok = _redact_field_in_pages(rec["pages_text"], field, rec["extraction"], rng)
            if not ok:
                continue
            neg_ext = json.loads(json.dumps(rec["extraction"]))
            if field == "payment.iban":
                neg_ext["payment"]["iban"] = None
            elif field == "issuer.uid":
                neg_ext["issuer"]["uid"] = None
            else:
                neg_ext[field] = None
            items.append(
                make_example_v2(
                    f"{rec['id']}__redact_{field}",
                    red_pages,
                    neg_ext,
                    {"source": f"redact_{field}", "base_id": rec["id"]},
                )
            )
            added += 1

    # 4. Multi-column RF bleed & wrapped header-label examples (up to 36)
    rng.shuffle(pool)
    wrap_added = 0
    for rec in pool:
        if wrap_added >= 36:
            break
        w_pages, ok = _inject_wrap_and_bleed(rec["pages_text"], rec["extraction"], rng)
        if not ok:
            continue
        items.append(
            make_example_v2(
                f"{rec['id']}__wrap",
                w_pages,
                rec["extraction"],
                {"source": "wrap_bleed", "base_id": rec["id"]},
            )
        )
        wrap_added += 1

    # 5. Aligned 1-char issuer typo examples (up to 48) + presentation noise (24)
    rng.shuffle(pool)
    typo_added = 0
    for rec in pool:
        if typo_added >= 48:
            break
        t_pages, t_ext, ok = _inject_aligned_typo(rec["pages_text"], rec["extraction"], rng)
        if not ok:
            continue
        items.append(
            make_example_v2(
                f"{rec['id']}__typo",
                t_pages,
                t_ext,
                {"source": "aligned_typo", "base_id": rec["id"]},
            )
        )
        typo_added += 1

    rng.shuffle(pool)
    for rec in pool[:24]:
        n_pages = _apply_presentation_noise(rec["pages_text"], rec["extraction"], rng)
        items.append(
            make_example_v2(
                f"{rec['id']}__pres",
                n_pages,
                rec["extraction"],
                {"source": "pres_noise", "base_id": rec["id"]},
            )
        )

    rng.shuffle(items)
    return items


def _build_val_noisy(val_recs: list[dict[str, Any]], rng: random.Random) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for rec in val_recs:
        n_pages = _apply_presentation_noise(rec["pages_text"], rec["extraction"], rng)
        w_pages, _ = _inject_wrap_and_bleed(n_pages, rec["extraction"], rng)
        t_pages, t_ext, ok = _inject_aligned_typo(w_pages, rec["extraction"], rng)
        rows.append(
            make_example_v2(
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
            red_pages, ok = _redact_field_in_pages(rec["pages_text"], field, rec["extraction"], rng)
            if not ok:
                continue
            neg_ext = json.loads(json.dumps(rec["extraction"]))
            if field == "payment.iban":
                neg_ext["payment"]["iban"] = None
            elif field == "issuer.uid":
                neg_ext["issuer"]["uid"] = None
            else:
                neg_ext[field] = None
            rows.append(
                make_example_v2(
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
        description="Build 5-fold grouped CV and full v2 SFT datasets."
    )
    parser.add_argument("--data-dir", type=Path, default=Path("data"))
    parser.add_argument("--ocr-file", type=Path, default=Path("cache/ocr_all.jsonl"))
    parser.add_argument("--out-dir", type=Path, default=Path("cache/v2_folds"))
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

    # Greedy stratified group k-fold: balance fold sizes, pay count, rare nulls, and Beleg-Nr. clusters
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
        tr_items = _synthesize_fold_train(tr_recs, random.Random(args.seed + fi + 1))
        val_items = [
            make_example_v2(
                r["id"],
                r["pages_text"],
                r["extraction"],
                {"fold": fi, "disposition": r["disposition"]},
            )
            for r in val_recs
        ]
        val_noisy = _build_val_noisy(val_recs, random.Random(args.seed + 100 + fi))

        (args.out_dir / f"fold_{fi}_train.jsonl").write_text(
            "\n".join(json.dumps(x, ensure_ascii=False) for x in tr_items) + "\n", encoding="utf-8"
        )
        (args.out_dir / f"fold_{fi}_val.jsonl").write_text(
            "\n".join(json.dumps(x, ensure_ascii=False) for x in val_items) + "\n", encoding="utf-8"
        )
        (args.out_dir / f"fold_{fi}_noisy.jsonl").write_text(
            "\n".join(json.dumps(x, ensure_ascii=False) for x in val_noisy) + "\n", encoding="utf-8"
        )
        fold_summary.append(
            {
                "fold": fi,
                "val_n": len(val_recs),
                "val_pay": sum(1 for r in val_recs if r["disposition"] == "pay"),
                "val_rare_null": sum(1 for r in val_recs if r["rare_null"]),
                "val_beleg": sum(1 for r in val_recs if r["beleg"]),
                "train_sft_n": len(tr_items),
            }
        )

    # Full 400-doc final training file (to be used only AFTER 5-fold OOF gate passes)
    full_items = _synthesize_fold_train(records, random.Random(args.seed + 999))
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
