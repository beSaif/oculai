"""Offline unit tests for v3 post-processing guards, Stage 2 VAT resolution, and Swiss QR parsing."""

from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest

from src.ensemble_v3 import merge_extractions, merge_printed_vat
from src.eval_pathb import _safe_postprocess, salvage_pred_parsed
from src.qr_extract import parse_swiss_qr_payload
from src.rules import ElsinoreDB, resolve_printed_vat_amounts
from utils.models import InvoiceExtraction


def _build_synthetic_db(db_path: Path) -> ElsinoreDB:
    conn = sqlite3.connect(db_path)
    try:
        conn.execute("CREATE TABLE vendors (vendor_key TEXT, uid TEXT, name TEXT, iban TEXT)")
        conn.execute("CREATE TABLE blacklist (uid TEXT, name TEXT, iban TEXT)")
        conn.execute("CREATE TABLE paid_invoices (vendor_key TEXT, invoice_number TEXT)")
        conn.execute(
            "INSERT INTO vendors VALUES (?, ?, ?, ?)",
            ("v-muster", "CHE-552.764.283", "Muster Dienstleistungen AG", "CH9300762011623852957"),
        )
        conn.commit()
    finally:
        conn.close()
    return ElsinoreDB(db_path)


@pytest.fixture()
def synthetic_db(tmp_path: Path) -> ElsinoreDB:
    return _build_synthetic_db(tmp_path / "elsinore.sqlite")


def test_parse_swiss_qr_payload_complete_and_blank_total() -> None:
    sample = (
        "SPC\r\n0200\r\n1\r\nCH9300762011623852957\r\nS\r\nMuster Tech AG\r\n"
        "Rennweg\r\n10\r\n8001\r\nZürich\r\nCH\r\n\r\n\r\n\r\n\r\n\r\n\r\n\r\n"
        "1234.56\r\nCHF\r\nS\r\nElsinore Research AG\r\nAustrasse\r\n39\r\n4052\r\nBasel\r\nCH\r\n"
        "SCOR\r\nRF31987757626554\r\n"
    )
    parsed = parse_swiss_qr_payload(sample)
    assert parsed is not None
    assert parsed["iban"] == "CH9300762011623852957"
    assert parsed["issuer_name"] == "Muster Tech AG"
    assert parsed["total"] == 1234.56
    assert parsed["currency"] == "CHF"
    assert parsed["reference"] == "RF31987757626554"

    blank_amt = sample.replace("1234.56", "")
    parsed_blank = parse_swiss_qr_payload(blank_amt)
    assert parsed_blank is not None
    assert parsed_blank["total"] is None


def test_resolve_printed_vat_amounts_rejects_swapped_base_line() -> None:
    bad_vat = {
        "vat_lines": [
            {"rate_pct": 3.8, "base": 23344.5, "vat_amount": 850.0},
            {"rate_pct": 8.1, "base": 21721.0, "vat_amount": 1759.4},
            {"rate_pct": 0.0, "base": 773.5, "vat_amount": 0.0},
        ],
        "vat_total": 2619.4,
    }
    assert resolve_printed_vat_amounts(bad_vat, subtotal=23344.5, total=25136.2) is None


def test_buyer_uid_rejected_and_uid_dots_restored(synthetic_db: ElsinoreDB) -> None:
    raw = {
        "number": "2026-0023",
        "issued_on": "2026-03-29",
        "due_on": "2026-05-13",
        "currency": "CHF",
        "issuer": {
            "name": "Muster Dienstleistungen AG",
            "address": {
                "street": "Bahnhofplatz",
                "house_number": "12",
                "zip": "3001",
                "city": "Bern",
                "country": "CH",
            },
            "uid": "CHE-030.006.295",
        },
        "subtotal": 100.0,
        "total": 108.1,
        "payment": {"iban": "CH9300762011623852957", "reference": None},
    }
    ext = _safe_postprocess(
        raw,
        ["Ihre UID: CHE-030.006.295\nMWST-Nr.: CHE-552.764.283"],
        synthetic_db,
        enable_guards=True,
    )
    assert ext.issuer.uid == "CHE-552.764.283"

    raw_dots = {**raw, "issuer": {**raw["issuer"], "uid": "CHE-231149.834"}}
    ext_dots = _safe_postprocess(
        raw_dots, ["UID: CHE-231149.834"], synthetic_db, enable_guards=True
    )
    assert ext_dots.issuer.uid == "CHE-231.149.834"


def test_guard7_does_not_overwrite_omitted_line_fraud_subtotal(synthetic_db: ElsinoreDB) -> None:
    raw = {
        "number": "00009",
        "issued_on": "2026-04-18",
        "due_on": "2026-05-18",
        "currency": "CHF",
        "issuer": {
            "name": "Sample Energy AG",
            "address": {
                "street": "Hauptstrasse",
                "house_number": "28",
                "zip": "5000",
                "city": "Aarau",
                "country": "CH",
            },
            "uid": "CHE-676.848.037",
        },
        "subtotal": 39718.92,
        "total": 55608.50,
        "payment": {"iban": "CH9300762011623852957", "reference": None},
    }
    vat = {
        "vat_lines": [
            {"rate_pct": 8.1, "base": 39718.92, "vat_amount": 3217.23},
            {"rate_pct": 7.28, "base": 11812.50, "vat_amount": 859.85},
        ],
        "vat_total": 4077.08,
    }
    ext = _safe_postprocess(
        raw,
        ["Net 39'718.92 | Total 55'608.50 | UID CHE-676.848.037"],
        synthetic_db,
        enable_guards=True,
        vat_parsed=vat,
    )
    assert ext.subtotal == 39718.92


def test_qrr_iban_po_ref_fr_date_apostrophe_and_rf_wrap(synthetic_db: ElsinoreDB) -> None:
    raw = {
        "number": "2026\u201901",
        "issued_on": "2026-03-01",
        "due_on": "2026-04-01",
        "currency": "EUR",
        "issuer": {
            "name": "Helvetia\u2019s Service Sàrl",
            "address": {
                "street": "Rue de l\u2019Industrie",
                "house_number": "20",
                "zip": "1202",
                "city": "Genève",
                "country": "CH",
            },
            "uid": "CHE-667.635.896",
        },
        "subtotal": 100.0,
        "total": 108.1,
        "payment": {
            "iban": "452033507226087474299054435",
            "reference": "62617/13",
        },
    }
    ext = _safe_postprocess(
        raw,
        ["Fr. 01.03.2026 EUR 108.10 Your reference: 62617/13 | CHE-667.635.896"],
        synthetic_db,
        enable_guards=True,
    )
    assert ext.currency == "EUR"
    assert ext.payment.iban is None
    assert ext.payment.reference is None
    assert ext.issuer.name == "Helvetia's Service Sàrl"
    assert ext.issuer.address.street == "Rue de l'Industrie"

    raw_rf = {**raw, "payment": {"iban": "IE04GSWV46000295076595", "reference": "RF318994"}}
    ocr_rf = [
        "UID CHE-667.635.896 | REMITTANCE REFERENCE: RF31 8994 | Web www.example.ie | 4791 2232"
    ]
    ext_rf = _safe_postprocess(raw_rf, ocr_rf, synthetic_db, enable_guards=True)
    assert ext_rf.payment.reference == "RF31899447912232"


def test_ensemble_weighted_field_vote_and_tiebreak() -> None:
    base = {
        "number": "2026-0001",
        "issued_on": "2026-01-10",
        "due_on": "2026-02-10",
        "currency": "CHF",
        "issuer": {
            "name": "Vendor A AG",
            "address": {
                "street": "Hauptstr.",
                "house_number": "1",
                "zip": "4000",
                "city": "Basel",
                "country": "CH",
            },
            "uid": "CHE-111.111.111",
        },
        "subtotal": 100.0,
        "total": 108.1,
        "payment": {"iban": "CH9300762011623852957", "reference": None},
    }
    e1 = InvoiceExtraction.model_validate(base)
    e2 = InvoiceExtraction.model_validate({**base, "number": "wrong-ref", "due_on": None})
    e3 = InvoiceExtraction.model_validate({**base, "number": "2026-0001"})
    merged = merge_extractions([(e1, 2.0), (e2, 1.0), (e3, 1.0)])
    assert merged.number == "2026-0001"
    assert str(merged.due_on) == "2026-02-10"
    assert merge_printed_vat([([8.1], 2.0), ([8.0], 1.0), ([8.1], 1.0)]) == [8.1]


def test_salvage_json_quote_buyer_addr_and_single_rf_fallback(synthetic_db: ElsinoreDB) -> None:
    row = {"parsed": None, "raw_text": '{"number":"0015/2024",currency":"EUR"}'}
    salvaged = salvage_pred_parsed(row)
    assert salvaged == {"number": "0015/2024", "currency": "EUR"}

    raw_buyer_addr = {
        "number": "00007",
        "issued_on": "2025-12-01",
        "due_on": "2025-12-15",
        "currency": "CHF",
        "issuer": {
            "name": "Example Group Ltd",
            "address": {
                "street": "Austrasse",
                "house_number": "39",
                "zip": "4052",
                "city": "Basel",
                "country": "CH",
            },
            "uid": "CHE-618.624.456",
        },
        "subtotal": 100.0,
        "total": 108.1,
        "payment": {"iban": "FI9352074984036881", "reference": None},
    }
    ext = _safe_postprocess(
        raw_buyer_addr,
        ["Causale: RF45 8087 9550 6717 | CHE-618.624.456"],
        synthetic_db,
        enable_guards=True,
    )
    assert ext.issuer.address.street is None
    assert ext.issuer.address.city is None
    assert ext.payment.reference == "RF45808795506717"
    assert ext.issuer.uid == "CHE-618.624.456"

    raw_scribbled = {
        **raw_buyer_addr,
        "issuer": {**raw_buyer_addr["issuer"], "uid": "CHE-012.345.678"},
    }
    ext_scribbled = _safe_postprocess(
        raw_scribbled, ["UID/V\nElsinore Research AG"], synthetic_db, enable_guards=True
    )
    assert ext_scribbled.issuer.uid is None


def test_iban_prefix_mod97_repair_and_stage2_vat_consistencies(synthetic_db: ElsinoreDB) -> None:
    raw = {
        "number": "2026-0001",
        "issued_on": "2026-01-10",
        "due_on": "2026-01-23",
        "currency": "EUR",
        "issuer": {
            "name": "Sample Foods Lda.",
            "address": {
                "street": "Rua Industrial",
                "house_number": "1",
                "zip": "4800-019",
                "city": "Braga",
                "country": "PT",
            },
            "uid": "CHE-499.391.705",
        },
        "subtotal": 557.23,
        "total": 602.37,
        "payment": {"iban": "PT5021783613437366350789", "reference": None},
    }
    ext = _safe_postprocess(
        raw,
        ["Kindly remit to PT50 2178 3613 4373 3663 5078 9 | UID: CHE-499.391.705"],
        synthetic_db,
        enable_guards=True,
    )
    assert ext.payment.iban == "PT50217836134373366350789"

    vat_agree = {
        "vat_lines": [
            {"rate_pct": 2.6, "base": 5267.65, "vat_amount": 118.94},
            {"rate_pct": 8.1, "base": 792.0, "vat_amount": 64.15},
        ],
        "vat_total": 183.09,
    }
    assert resolve_printed_vat_amounts(vat_agree, subtotal=5267.65, total=5549.74) == [
        118.94,
        64.15,
    ]

    vat_leaked = {
        "vat_lines": [
            {"rate_pct": 8.1, "base": 46585.83, "vat_amount": 3771.59},
            {"rate_pct": 2.6, "base": 33.83, "vat_amount": 0.88},
        ],
        "vat_total": 3772.47,
    }
    assert resolve_printed_vat_amounts(vat_leaked, subtotal=46585.83, total=50357.42) == [3771.59]


def test_non_vlm_ocr_snap_and_total_or_number_recovery(synthetic_db: ElsinoreDB) -> None:
    raw = {
        "number": "0047/2026",
        "issued_on": "2026-06-01",
        "due_on": "2026-06-21",
        "currency": "EUR",
        "issuer": {
            "name": "Alpen Getränke GmbH",
            "address": {
                "street": "Stadtstrasse",
                "house_number": "14",
                "zip": "6020",
                "city": "Innsbruck",
                "country": "AT",
            },
            "uid": "CHE-795.634.046",
        },
        "subtotal": 100.0,
        "total": 108.1,
        "payment": {"iban": "CH9300762011623852957", "reference": None},
    }
    ocr_p = [
        "Alpen Getärnke GmbH | Stadtstrasse 14 | 6020 Innsbruck | MWST: CHE-795.634.046\n[VLM_HEADER_FOOTER_OCR]\n--- HEADER ---\nAlpen Getränke GmbH"
    ]
    ext = _safe_postprocess(raw, ocr_p, synthetic_db, enable_guards=True)
    assert ext.issuer.name == "Alpen Getärnke GmbH"

    raw_city = {
        **raw,
        "issuer": {
            "name": "Fictional Printing Sàrl",
            "address": {
                "street": "Rue des Alpes",
                "house_number": "80",
                "zip": "1700",
                "city": "Mutsre-Stadt",
                "country": "CH",
            },
            "uid": "CHE-871.874.264",
        },
    }
    ext_city = _safe_postprocess(
        raw_city,
        ["Fictional Printing Sàrl | 1700 Muster-Stadt | TVA: CHE-871.874.264"],
        synthetic_db,
        enable_guards=True,
    )
    assert ext_city.issuer.address.city == "Muster-Stadt"

    raw_drop = {
        **raw_city,
        "number": None,
        "issuer": {
            "name": "Fictional Supplier S.n.c.",
            "address": {
                "street": "Via Roma",
                "house_number": "1",
                "zip": "41121",
                "city": "Bologna",
                "country": "IT",
            },
            "uid": "CHE-855.378.044",
        },
        "subtotal": 11272.94,
        "total": None,
    }
    vat_drop = {
        "vat_lines": [{"rate_pct": 8.1, "base": 11272.94, "vat_amount": 844.69}],
        "vat_total": 844.69,
    }
    ocr_drop = [
        "Fictional Supplier S.n.c. | 41121 Bologna | CHE-855.378.044\nN° documento | 0018/2026\nTotal exkl. MwSt 10 428,25 EUR | MwSt 844,69 | Gesamtbetrag 11 272,94 EUR"
    ]
    ext_drop = _safe_postprocess(
        raw_drop, ocr_drop, synthetic_db, enable_guards=True, vat_parsed=vat_drop
    )
    assert ext_drop.number == "0018/2026"
    assert ext_drop.subtotal == 10428.25
    assert ext_drop.total == 11272.94
