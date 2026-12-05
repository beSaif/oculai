"""Mechanical refusal rules: decide not_pay from the extracted fields and the company records.

Each rule is a plain check against `data/elsinore.sqlite` (`vendors`, `blacklist`,
`paid_invoices`). Any rule that fires means `not_pay`. An invoice no rule refuses is left
for the next step (the Apertus arithmetic check); the rules never decide `pay` on their own.

The rules are the 13 that only ever matched refused invoices on train (R1-R18 numbering of
the Dataset Explorer, `rules.md` number in brackets), plus the 20% VAT rule (rules.md 14).

    # check the rules against the true train fields and labels
    uv run python -m src.rules data/train.csv --labels data/train.csv
    # apply them to test predictions
    uv run python -m src.rules results/submission.csv --out ocr_outputs/test/rules_v1.csv
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sqlite3
import unicodedata
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from src.llm import REPO_ROOT

DB_PATH = REPO_ROOT / "data" / "elsinore.sqlite"
VAT_LIMIT = 0.20
AMOUNT_TOL = 0.005
UID_DIGITS = re.compile(r"^CHE(\d{9})$")
UID_VAT_SUFFIX = re.compile(r"(MWST|TVA|IVA|VAT)$")


def norm(value: Any) -> str | None:
    """NFKC, upper case, no whitespace; None for a missing or blank value."""
    if value is None:
        return None
    text = re.sub(r"\s+", "", unicodedata.normalize("NFKC", str(value)).upper())
    return text or None


def norm_uid(value: Any) -> str | None:
    """A UID without the tax name some vendors print after it (`CHE-123.456.789 MWST`)."""
    text = norm(value)
    return UID_VAT_SUFFIX.sub("", text) or None if text else None


def iban_checksum_ok(iban: str) -> bool:
    """ISO 13616 mod-97: first 4 characters to the end, letters to numbers, result mod 97 == 1."""
    if not re.fullmatch(r"[A-Z]{2}\d{2}[A-Z0-9]{8,30}", iban):
        return False
    digits = "".join(str(int(c, 36)) for c in iban[4:] + iban[:4])
    return int(digits) % 97 == 1


def uid_checksum_ok(uid: str) -> bool:
    """Swiss UID mod-11: weights 5,4,3,2,7,6,5,4 on the first 8 digits; 11 -> 0, 10 invalid."""
    match = UID_DIGITS.fullmatch(re.sub(r"[.\-]", "", uid))
    if not match:
        return False
    digits = [int(d) for d in match.group(1)]
    check = 11 - sum(w * d for w, d in zip((5, 4, 3, 2, 7, 6, 5, 4), digits[:8], strict=True)) % 11
    check = 0 if check == 11 else check
    return check != 10 and check == digits[8]


@dataclass
class Records:
    """The company records, indexed for the checks."""

    vendor_by_uid: dict[str, dict[str, Any]]
    vendor_keys_by_iban: dict[str, set[int]]
    blacklist_uids: set[str]
    blacklist_ibans: set[str]
    blacklist_names: set[str]
    paid_numbers: set[tuple[int, str]]
    paid_totals: dict[int, list[tuple[str, float]]] = field(default_factory=dict)

    @classmethod
    def load(cls, path: Path = DB_PATH) -> Records:
        db = sqlite3.connect(path)
        db.row_factory = sqlite3.Row
        vendors = [dict(r) for r in db.execute("SELECT * FROM vendors")]
        by_iban: dict[str, set[int]] = {}
        for v in vendors:
            if norm(v["iban"]):
                by_iban.setdefault(norm(v["iban"]), set()).add(v["vendor_key"])
        black = [dict(r) for r in db.execute("SELECT * FROM blacklist")]
        paid = [dict(r) for r in db.execute("SELECT * FROM paid_invoices")]
        totals: dict[int, list[tuple[str, float]]] = {}
        for p in paid:
            totals.setdefault(p["vendor_key"], []).append(
                (norm(p["invoice_number"]), float(p["total"]))
            )
        return cls(
            vendor_by_uid={norm_uid(v["uid"]): v for v in vendors},
            vendor_keys_by_iban=by_iban,
            blacklist_uids={norm_uid(b["uid"]) for b in black},
            blacklist_ibans={norm(b["iban"]) for b in black},
            blacklist_names={norm(b["name"]) for b in black},
            paid_numbers={(p["vendor_key"], norm(p["invoice_number"])) for p in paid},
            paid_totals=totals,
        )


@dataclass(frozen=True)
class Rule:
    code: str  # Dataset Explorer number (R1-R18), or VAT20
    rules_md: int  # number in prompts/rules.md
    name: str


RULES = [
    Rule("R2", 1, "uid_missing"),
    Rule("R1", 2, "uid_not_in_vendors"),
    Rule("R14", 3, "uid_checksum_fails"),
    Rule("R3", 4, "blacklisted"),
    Rule("R6", 5, "iban_missing"),
    Rule("R7", 6, "iban_checksum_fails"),
    Rule("R5", 7, "iban_differs_from_record"),
    Rule("R8", 8, "iban_of_another_vendor"),
    Rule("R18", 9, "iban_country_differs"),
    Rule("R4", 10, "already_paid_number"),
    Rule("R17", 11, "same_total_already_paid"),
    Rule("R16", 12, "number_missing"),
    Rule("R11", 13, "total_missing"),
    Rule("VAT20", 14, "vat_20_percent_or_more"),
]


def fired_rules(ext: dict[str, Any], rec: Records) -> list[str]:
    """The names of the rules that refuse this extraction (empty: no rule refuses it)."""
    issuer = ext.get("issuer") or {}
    address = issuer.get("address") or {}
    payment = ext.get("payment") or {}
    uid, iban, name = (
        norm_uid(issuer.get("uid")),
        norm(payment.get("iban")),
        norm(issuer.get("name")),
    )
    number, country = norm(ext.get("number")), norm(address.get("country"))
    total, subtotal = ext.get("total"), ext.get("subtotal")
    vendor = rec.vendor_by_uid.get(uid) if uid else None
    key = vendor["vendor_key"] if vendor else None

    checks = {
        "uid_missing": uid is None,
        "uid_not_in_vendors": uid is not None and vendor is None,
        "uid_checksum_fails": uid is not None and not uid_checksum_ok(uid),
        "blacklisted": (uid is not None and uid in rec.blacklist_uids)
        or (iban is not None and iban in rec.blacklist_ibans)
        or (name is not None and name in rec.blacklist_names),
        "iban_missing": iban is None,
        "iban_checksum_fails": iban is not None and not iban_checksum_ok(iban),
        # Counted as in the Dataset Explorer: a missing IBAN also differs from one on file.
        "iban_differs_from_record": vendor is not None
        and norm(vendor["iban"]) is not None and norm(vendor["iban"]) != iban,
        "iban_of_another_vendor": iban is not None and bool(rec.vendor_keys_by_iban.get(iban, set()) - {key}),
        "iban_country_differs": iban is not None and country is not None and iban[:2] != country,
        "already_paid_number": key is not None and number is not None and (key, number) in rec.paid_numbers,
        "same_total_already_paid": key is not None and total is not None and any(
            abs(paid_total - float(total)) < AMOUNT_TOL and paid_number != number
            for paid_number, paid_total in rec.paid_totals.get(key, [])
        ),
        "number_missing": number is None,
        "total_missing": total is None,
        "vat_20_percent_or_more": total is not None and subtotal not in (None, 0)
        and float(total) / float(subtotal) - 1 >= VAT_LIMIT,
    }  # fmt: skip
    return [r.name for r in RULES if checks[r.name]]


# --------------------------------------------------------------------------- CLI


def read_extractions(path: Path) -> dict[str, dict[str, Any] | None]:
    with path.open(encoding="utf-8") as f:
        return {
            r["id"]: (json.loads(r["extraction"]) if r["extraction"] else None)
            for r in csv.DictReader(f)
        }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("extractions", type=Path, help="CSV with id and extraction columns")
    parser.add_argument(
        "--labels", type=Path, help="CSV with id and disposition, to measure the rules"
    )
    parser.add_argument("--out", type=Path, help="write id, rule_decision, rules_fired, extraction")
    args = parser.parse_args()

    rec = Records.load()
    fired = {
        doc_id: (fired_rules(ext, rec) if ext else ["no_extraction"])
        for doc_id, ext in read_extractions(args.extractions).items()
    }
    refused = {i for i, f in fired.items() if f}
    print(
        f"{len(fired)} invoices: rules refuse {len(refused)}, leave {len(fired) - len(refused)} for the model"
    )

    if args.labels:
        with args.labels.open(encoding="utf-8") as f:
            label = {r["id"]: r["disposition"] for r in csv.DictReader(f)}
        print(f"\n{'rule':<28}{'code':>6}{'md#':>5}{'matched':>9}{'not_pay':>9}{'pay':>5}")
        for r in RULES:
            hit = [i for i, f in fired.items() if r.name in f]
            bad = sum(label[i] == "pay" for i in hit)
            print(f"{r.name:<28}{r.code:>6}{r.rules_md:>5}{len(hit):>9}{len(hit) - bad:>9}{bad:>5}")
        n_np = sum(v == "not_pay" for v in label.values())
        caught = sum(label[i] == "not_pay" for i in refused)
        wrong = sum(label[i] == "pay" for i in refused)
        n_p = len(label) - n_np
        balanced = ((caught / n_np) + ((n_p - wrong) / n_p)) / 2
        print(f"\nnot_pay caught {caught}/{n_np}, pay wrongly refused {wrong}/{n_p}, "
              f"balanced accuracy if the rest is paid: {balanced:.3f}")  # fmt: skip

    if args.out:
        extractions = read_extractions(args.extractions)
        args.out.parent.mkdir(parents=True, exist_ok=True)
        with args.out.open("w", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            writer.writerow(["id", "rule_decision", "rules_fired", "extraction"])
            for doc_id, names in fired.items():
                writer.writerow([doc_id, "not_pay" if names else "to_model", ";".join(names),
                                 json.dumps(extractions[doc_id], ensure_ascii=False)])  # fmt: skip
        print(f"wrote {args.out}")
        print(Counter(n for names in fired.values() for n in names).most_common())


if __name__ == "__main__":
    main()
