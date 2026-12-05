"""The refusal rules reproduce the Dataset Explorer counts on the true train fields."""

import csv
import json

import pytest

from src.llm import REPO_ROOT
from src.rules import DB_PATH, RULES, Records, fired_rules, iban_checksum_ok, uid_checksum_ok

EXPECTED = {
    "uid_missing": 29, "uid_not_in_vendors": 87, "uid_checksum_fails": 11, "blacklisted": 37,
    "iban_missing": 20, "iban_checksum_fails": 10, "iban_differs_from_record": 15,
    "iban_of_another_vendor": 19, "iban_country_differs": 16, "already_paid_number": 31,
    "same_total_already_paid": 2, "number_missing": 8, "total_missing": 14,
    "vat_20_percent_or_more": 11,
}  # fmt: skip


def test_checksums():
    assert iban_checksum_ok("GB82WEST12345698765432")
    assert not iban_checksum_ok("GB82WEST12345698765433")
    assert uid_checksum_ok("CHE116281710")
    assert not uid_checksum_ok("CHE116281711")


@pytest.mark.skipif(not DB_PATH.is_file(), reason="needs data/elsinore.sqlite (make download-data)")
def test_rules_on_true_train_fields():
    rec = Records.load()
    with (REPO_ROOT / "data" / "train.csv").open(encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    fired = {r["id"]: fired_rules(json.loads(r["extraction"]), rec) for r in rows}
    label = {r["id"]: r["disposition"] for r in rows}
    for rule in RULES:
        hits = [i for i, names in fired.items() if rule.name in names]
        assert len(hits) == EXPECTED[rule.name], rule.name
        assert all(label[i] == "not_pay" for i in hits), rule.name
    refused = [i for i, names in fired.items() if names]
    assert len(refused) == 218
    assert all(label[i] == "not_pay" for i in refused)
