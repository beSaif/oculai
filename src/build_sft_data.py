"""Build stratified unseen-vendor/seen-vendor split, SFT datasets, and noisy stress val sets."""

from __future__ import annotations

import argparse
import csv
import json
import random
import re
from collections import defaultdict
from pathlib import Path
from typing import Any

from src.rules import norm_spaces, norm_uid
from utils.models import InvoiceExtraction

SYSTEM_PROMPT = """Extract the fields of this Swiss or European invoice as one valid JSON object matching the exact schema below and nothing else.
Rules:
1. Copy printed strings (number, issuer.name, issuer.address fields, issuer.uid, payment.iban, payment.reference) VERBATIM from the document — NEVER autocorrect typos, doubled letters, or misspellings (e.g. keep "Auttomatisme").
2. Output null for any field that is absent, blank, blurred out, or scribbled over. Never substitute a delivery note number (LS-/BL-/DN) for invoice number, never recompute a missing total from subtotal+VAT, and never invent an IBAN from a BIC.
3. issuer is the vendor/supplier billing Elsinore Research AG (never output Elsinore Research AG as issuer).
4. Strip trailing tax labels (MWST/TVA/IVA/VAT) from issuer.uid. Dates must be YYYY-MM-DD, currency CHF or EUR, country a 2-letter ISO code.
Schema: {"number": str|null, "issued_on": "YYYY-MM-DD"|null, "due_on": "YYYY-MM-DD"|null, "currency": "CHF"|"EUR"|null, "issuer": {"name": str|null, "address": {"street": str|null, "house_number": str|null, "zip": str|null, "city": str|null, "country": str|null}, "uid": str|null}, "subtotal": float|null, "total": float|null, "payment": {"iban": str|null, "reference": str|null}}"""


def build_user_prompt(doc_id: str, pages_text: list[str]) -> str:
    joined = "\n\n".join(f"--- PAGE {i + 1} ---\n{t}" for i, t in enumerate(pages_text))
    return f"Invoice ID: {doc_id}\n\n{joined}"


def _vendor_cluster_key(ext: dict[str, Any]) -> str:
    uid = norm_uid((ext.get("issuer") or {}).get("uid"))
    if uid:
        return f"uid:{uid}"
    name = ((ext.get("issuer") or {}).get("name") or "").strip().lower()
    # Collapse repeated consecutive letters only for clustering intentional-typo vendors together
    collapsed = re.sub(r"(.)\1+", r"\1", re.sub(r"[^a-z0-9]", "", name))
    return f"name:{collapsed[:16]}"


def _has_rare_null(ext: dict[str, Any]) -> bool:
    return (
        ext.get("number") is None
        or ext.get("total") is None
        or (ext.get("payment") or {}).get("iban") is None
        or (ext.get("issuer") or {}).get("uid") is None
    )


def _norm_chars_for_match(val: str) -> str:
    return re.sub(r"[\s'\u2019.,-]+", "", val).lower()


def _redact_field_in_pages(
    pages_text: list[str], field: str, ext: dict[str, Any], rng: random.Random
) -> tuple[list[str], bool]:
    """Replace printed occurrences of one field in OCR text with scribble artifacts."""
    marker = rng.choice(["[ILLEGIBLE]", "///", "~~~~"])
    if field == "payment.iban":
        val = (ext.get("payment") or {}).get("iban")
        if not val:
            return pages_text, False
        compact = norm_spaces(val)
        # Match spaced 4-char groups or unspaced IBAN
        pat = re.compile(r"\s*".join(re.escape(ch) for ch in compact), flags=re.IGNORECASE)
        new_pages = [pat.sub(marker, p) for p in pages_text]
        return new_pages, (new_pages != pages_text)

    if field == "issuer.uid":
        val = (ext.get("issuer") or {}).get("uid")
        if not val:
            return pages_text, False
        digits = re.sub(r"[^0-9]", "", val)
        if len(digits) != 9:
            return pages_text, False
        pat = re.compile(
            rf"CHE[-\s]*{digits[0:3]}[.\s]*{digits[3:6]}[.\s]*{digits[6:9]}(?:\s*(?:MWST|TVA|IVA|VAT))?",
            flags=re.IGNORECASE,
        )
        new_pages = [pat.sub(marker, p) for p in pages_text]
        return new_pages, (new_pages != pages_text)

    if field == "number":
        val = ext.get("number")
        if not val or len(val) < 3:
            return pages_text, False
        pat = re.compile(re.escape(val.strip()), flags=re.IGNORECASE)
        new_pages = [pat.sub(marker, p) for p in pages_text]
        return new_pages, (new_pages != pages_text)

    if field == "total":
        tot = ext.get("total")
        if tot is None:
            return pages_text, False
        # Match Swiss/EU/EN formatted total amounts across invoice body and QR slip
        s2 = f"{tot:.2f}"
        whole, frac = s2.split(".")
        sep_groups = r"['\u2019.,\s]?"
        whole_pat = sep_groups.join(list(whole))
        frac_pat = rf"(?:[.,]{frac}|[.,]-)" if frac == "00" else rf"[.,]{frac}"
        pat = re.compile(rf"(?<!\d){whole_pat}{frac_pat}(?!\d)")
        new_pages = [pat.sub(marker, p) for p in pages_text]
        return new_pages, (new_pages != pages_text)

    return pages_text, False


def _inject_aligned_typo(
    pages_text: list[str], ext: dict[str, Any], rng: random.Random
) -> tuple[list[str], dict[str, Any], bool]:
    """Inject a 1-char typo identically into OCR text and target issuer.name to train verbatim copying."""
    name = ((ext.get("issuer") or {}).get("name") or "").strip()
    if len(name) < 6:
        return pages_text, ext, False
    # Choose an interior lowercase alphabetic character cleanly
    cand_indices = [
        i
        for i in range(2, len(name) - 3)
        if name[i].isalpha() and name[i].islower() and name[i - 1].isalpha()
    ]
    if not cand_indices:
        return pages_text, ext, False
    idx = rng.choice(cand_indices)
    typo_name = name[:idx] + name[idx] + name[idx:]
    pat = re.compile(re.escape(name))
    if not any(pat.search(p) for p in pages_text):
        return pages_text, ext, False
    new_pages = [pat.sub(typo_name, p) for p in pages_text]
    new_ext = json.loads(json.dumps(ext))
    new_ext["issuer"]["name"] = typo_name
    return new_pages, new_ext, True


def _apply_presentation_noise(
    pages_text: list[str], ext: dict[str, Any], rng: random.Random
) -> list[str]:
    """Apply label-preserving OCR/layout jitter: UID suffix, IBAN spacing breaks, shuffled top header lines."""
    out = list(pages_text)
    uid = (ext.get("issuer") or {}).get("uid")
    if uid and rng.random() < 0.6:
        suffix = rng.choice([" MWST", " TVA", " IVA", " VAT"])
        out = [
            re.sub(re.escape(uid) + r"(?!\s*(?:MWST|TVA|IVA|VAT))", uid + suffix, p) for p in out
        ]
    iban = (ext.get("payment") or {}).get("iban")
    if iban and rng.random() < 0.6:
        spaced = " ".join(iban[i : i + 4] for i in range(0, len(iban), 4))
        broken = spaced[:9] + "\n" + spaced[9:]
        out = [p.replace(spaced, broken) for p in out]
    if out:
        lines = out[0].splitlines()
        if len(lines) > 12:
            # Swap two adjacent lines in upper header to simulate slight tilt/block order flip
            hi = min(10, len(lines) - 2)
            k = rng.randint(1, hi)
            lines[k], lines[k + 1] = lines[k + 1], lines[k]
            out[0] = "\n".join(lines)
    return out


def make_example(
    doc_id: str, pages_text: list[str], target_obj: dict[str, Any], meta: dict[str, Any]
) -> dict[str, Any]:
    canonical = InvoiceExtraction.model_validate(target_obj).model_dump_json()
    return {
        "id": doc_id,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": build_user_prompt(doc_id, pages_text)},
            {"role": "assistant", "content": canonical},
        ],
        "meta": meta,
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Build stratified Path B SFT dataset and noisy val sets."
    )
    parser.add_argument("--data-dir", type=Path, default=Path("data"))
    parser.add_argument("--cache-dir", type=Path, default=Path("cache"))
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    rng = random.Random(args.seed)
    ocr_map = {
        r["id"]: r
        for r in map(
            json.loads, (args.cache_dir / "ocr_all.jsonl").read_text(encoding="utf-8").splitlines()
        )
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
            "kind": ocr_map[row["id"]]["kind"],
            "pages_text": ocr_map[row["id"]]["pages_text"],
        }
        records.append(rec)
        clusters[rec["cluster"]].append(rec)

    # 1. Select 40 unseen-vendor val rows (whole clusters held out, matching ~42% pay)
    cluster_items = list(clusters.items())
    rng.shuffle(cluster_items)
    # Prefer compact clusters (<=4 docs) without hoarding rare nulls into val_unseen
    cluster_items.sort(key=lambda kv: (len(kv[1]) > 4, sum(1 for x in kv[1] if x["rare_null"]) > 1))

    val_unseen: list[dict[str, Any]] = []
    val_unseen_clusters: set[str] = set()
    pay_target = 17
    for ckey, members in cluster_items:
        if len(val_unseen) >= 40:
            break
        if len(val_unseen) + len(members) > 42:
            continue
        cur_pay = sum(1 for x in val_unseen if x["disposition"] == "pay")
        cur_rn = sum(1 for x in val_unseen if x["rare_null"])
        m_pay = sum(1 for x in members if x["disposition"] == "pay")
        m_rn = sum(1 for x in members if x["rare_null"])
        if cur_rn + m_rn > 9:
            continue
        if len(val_unseen) >= 16 and cur_pay < int(0.35 * len(val_unseen)) and m_pay == 0:
            continue
        if cur_pay + m_pay > pay_target + 2:
            continue
        val_unseen.extend(members)
        val_unseen_clusters.add(ckey)

    # 2. Select 40 seen-vendor val rows from multi-invoice clusters NOT in val_unseen
    seen_candidates: list[dict[str, Any]] = []
    for ckey, members in clusters.items():
        if ckey in val_unseen_clusters or len(members) < 2:
            continue
        shuffled = list(members)
        rng.shuffle(shuffled)
        seen_candidates.append(shuffled[0])

    rng.shuffle(seen_candidates)
    need_pay_seen = max(0, 34 - sum(1 for x in val_unseen if x["disposition"] == "pay"))
    need_notpay_seen = 40 - need_pay_seen
    seen_pay = [x for x in seen_candidates if x["disposition"] == "pay"]
    seen_notpay = [
        x for x in seen_candidates if x["disposition"] == "not_pay" and not x["rare_null"]
    ]
    seen_rn = [x for x in seen_candidates if x["disposition"] == "not_pay" and x["rare_null"]]
    val_seen: list[dict[str, Any]] = (
        seen_pay[:need_pay_seen]
        + seen_rn[:6]
        + seen_notpay[: max(0, need_notpay_seen - min(6, len(seen_rn)))]
    )
    used_ids = {r["id"] for r in val_unseen + val_seen}
    if len(val_seen) < 40:
        for rec in seen_candidates:
            if rec["id"] not in used_ids:
                val_seen.append(rec)
                used_ids.add(rec["id"])
                if len(val_seen) >= 40:
                    break

    val_ids = {r["id"] for r in val_unseen + val_seen}
    train_split = [r for r in records if r["id"] not in val_ids]

    split_meta = {
        "train_ids": [r["id"] for r in train_split],
        "val_unseen_ids": [r["id"] for r in val_unseen],
        "val_seen_ids": [r["id"] for r in val_seen],
        "stats": {
            "train_n": len(train_split),
            "val_unseen_n": len(val_unseen),
            "val_seen_n": len(val_seen),
            "val_pay": sum(1 for r in val_unseen + val_seen if r["disposition"] == "pay"),
            "val_rare_null": sum(1 for r in val_unseen + val_seen if r["rare_null"]),
            "train_rare_null": sum(1 for r in train_split if r["rare_null"]),
        },
    }
    (args.cache_dir / "split_320_80.json").write_text(
        json.dumps(split_meta, indent=2), encoding="utf-8"
    )

    # 3. Build SFT training set: clean 320 + targeted augmentations (~440 total)
    sft_train: list[dict[str, Any]] = []
    for rec in train_split:
        sft_train.append(
            make_example(
                rec["id"],
                rec["pages_text"],
                rec["extraction"],
                {"source": "clean", "base_id": rec["id"]},
            )
        )

    # Oversample rare real null rows once so rare nulls aren't drowned out
    for rec in train_split:
        if rec["extraction"].get("number") is None or rec["extraction"].get("total") is None:
            noisy_p = _apply_presentation_noise(rec["pages_text"], rec["extraction"], rng)
            sft_train.append(
                make_example(
                    f"{rec['id']}__osnull",
                    noisy_p,
                    rec["extraction"],
                    {"source": "oversample_null", "base_id": rec["id"]},
                )
            )

    # 48 synthetic redaction/null augmentations (12 per key rare field)
    clean_pool = list(train_split)
    rng.shuffle(clean_pool)
    for field in ("total", "number", "payment.iban", "issuer.uid"):
        added = 0
        for rec in clean_pool:
            if added >= 12:
                break
            red_pages, ok = _redact_field_in_pages(rec["pages_text"], field, rec["extraction"], rng)
            if not ok:
                continue
            new_ext = json.loads(json.dumps(rec["extraction"]))
            if field == "payment.iban":
                new_ext["payment"]["iban"] = None
            elif field == "issuer.uid":
                new_ext["issuer"]["uid"] = None
            else:
                new_ext[field] = None
            sft_train.append(
                make_example(
                    f"{rec['id']}__redact_{field}",
                    red_pages,
                    new_ext,
                    {"source": f"redact_{field}", "base_id": rec["id"]},
                )
            )
            added += 1

    # 48 aligned verbatim typo augmentations
    rng.shuffle(clean_pool)
    typo_added = 0
    for rec in clean_pool:
        if typo_added >= 48:
            break
        t_pages, t_ext, ok = _inject_aligned_typo(rec["pages_text"], rec["extraction"], rng)
        if not ok:
            continue
        sft_train.append(
            make_example(
                f"{rec['id']}__typo",
                t_pages,
                t_ext,
                {"source": "aligned_typo", "base_id": rec["id"]},
            )
        )
        typo_added += 1

    # 24 presentation-noise examples (UID suffix, broken IBAN spacing, header swap)
    rng.shuffle(clean_pool)
    for rec in clean_pool[:24]:
        n_pages = _apply_presentation_noise(rec["pages_text"], rec["extraction"], rng)
        sft_train.append(
            make_example(
                f"{rec['id']}__pres",
                n_pages,
                rec["extraction"],
                {"source": "pres_noise", "base_id": rec["id"]},
            )
        )

    rng.shuffle(sft_train)
    with (args.cache_dir / "sft_train.jsonl").open("w", encoding="utf-8") as f:
        for ex in sft_train:
            f.write(json.dumps(ex, ensure_ascii=False) + "\n")

    # 4. Build clean val (80) + noisy stress val (80 presentation noise + 32 null-trap redactions)
    val_clean: list[dict[str, Any]] = []
    val_noisy: list[dict[str, Any]] = []
    val_all = [(r, "unseen") for r in val_unseen] + [(r, "seen") for r in val_seen]
    for rec, slice_name in val_all:
        val_clean.append(
            make_example(
                rec["id"],
                rec["pages_text"],
                rec["extraction"],
                {"slice": slice_name, "disposition": rec["disposition"]},
            )
        )
        n_pages = _apply_presentation_noise(rec["pages_text"], rec["extraction"], rng)
        t_pages, t_ext, ok = (
            _inject_aligned_typo(n_pages, rec["extraction"], rng)
            if slice_name == "unseen"
            else (n_pages, rec["extraction"], False)
        )
        val_noisy.append(
            make_example(
                rec["id"],
                t_pages if ok else n_pages,
                t_ext if ok else rec["extraction"],
                {"slice": slice_name, "kind": "pres_typo"},
            )
        )

    # Add 32 strict null-trap stress rows from val (8 per redacted field)
    for field in ("total", "number", "payment.iban", "issuer.uid"):
        added = 0
        for rec, slice_name in val_all:
            if added >= 8:
                break
            red_pages, ok = _redact_field_in_pages(rec["pages_text"], field, rec["extraction"], rng)
            if not ok:
                continue
            new_ext = json.loads(json.dumps(rec["extraction"]))
            if field == "payment.iban":
                new_ext["payment"]["iban"] = None
            elif field == "issuer.uid":
                new_ext["issuer"]["uid"] = None
            else:
                new_ext[field] = None
            val_noisy.append(
                make_example(
                    f"{rec['id']}__nulltrap_{field}",
                    red_pages,
                    new_ext,
                    {"slice": slice_name, "kind": f"nulltrap_{field}"},
                )
            )
            added += 1

    with (args.cache_dir / "sft_val_clean.jsonl").open("w", encoding="utf-8") as f:
        for ex in val_clean:
            f.write(json.dumps(ex, ensure_ascii=False) + "\n")
    with (args.cache_dir / "sft_val_noisy.jsonl").open("w", encoding="utf-8") as f:
        for ex in val_noisy:
            f.write(json.dumps(ex, ensure_ascii=False) + "\n")

    print(
        json.dumps(
            {
                "split": split_meta["stats"],
                "sft_train_examples": len(sft_train),
                "sft_val_clean": len(val_clean),
                "sft_val_noisy": len(val_noisy),
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
