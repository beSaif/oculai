"""Deterministic Elsinore AP rule checks and e1-fin -> Kaggle schema mapper."""

from __future__ import annotations

import datetime as dt
import re
import sqlite3
from pathlib import Path
from typing import Any

from utils.constants import Country, Currency, Disposition
from utils.models import ExtractedAddress, ExtractedParty, ExtractedPayment, InvoiceExtraction

_IBAN_LENGTHS = {
    "CH": 21,
    "LI": 21,
    "DE": 22,
    "AT": 20,
    "FR": 27,
    "MC": 27,
    "BE": 16,
    "LU": 20,
    "NL": 18,
    "IT": 27,
    "SM": 27,
    "IE": 22,
    "ES": 24,
    "PT": 25,
    "FI": 18,
    "MT": 31,
    "GR": 27,
}
_MOD10_TABLE = (0, 9, 4, 6, 8, 2, 7, 1, 3, 5)
_VALID_CURRENCIES = {c.value for c in Currency}
_VALID_COUNTRIES = {c.value for c in Country}


def norm_spaces(s: str | None) -> str:
    return re.sub(r"\s+", "", s or "").upper()


def norm_uid(uid: str | None) -> str:
    if not uid:
        return ""
    cleaned = re.sub(r"\s+(MWST|TVA|IVA|VAT)$", "", uid.strip(), flags=re.IGNORECASE)
    return re.sub(r"\s+", "", cleaned).upper()


def iban_valid(iban: str | None) -> bool:
    s = norm_spaces(iban)
    if len(s) < 5 or not s[:2].isalpha() or not s[2:4].isdigit() or not s.isalnum():
        return False
    expected_len = _IBAN_LENGTHS.get(s[:2])
    if expected_len is not None and len(s) != expected_len:
        return False
    rearr = s[4:] + s[:4]
    digits = "".join(str(ord(c) - 55) if c.isalpha() else c for c in rearr)
    return int(digits) % 97 == 1


def is_qr_iban(iban: str | None) -> bool:
    s = norm_spaces(iban)
    return (
        len(s) == 21
        and s[:2] in ("CH", "LI")
        and s[4:9].isdigit()
        and 30000 <= int(s[4:9]) <= 31999
    )


def qr_ref_valid(ref: str | None) -> bool:
    s = norm_spaces(ref)
    if not s:
        return True
    if s.startswith("RF"):
        if len(s) < 5 or not s[2:4].isdigit() or not s.isalnum():
            return False
        rearr = s[4:] + s[:4]
        digits = "".join(str(ord(c) - 55) if c.isalpha() else c for c in rearr)
        return int(digits) % 97 == 1
    if len(s) == 27 and s.isdigit():
        carry = 0
        for ch in s[:-1]:
            carry = _MOD10_TABLE[(carry + int(ch)) % 10]
        return (10 - carry) % 10 == int(s[-1])
    return False


def parse_iso_date(val: Any) -> dt.date | None:
    if isinstance(val, dt.date):
        return val
    if not val or not isinstance(val, str):
        return None
    s = val.strip()
    for fmt in ("%Y-%m-%d", "%d.%m.%Y", "%d/%m/%Y", "%d-%m-%Y", "%Y.%m.%d"):
        try:
            return dt.datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    return None


def parse_amount(val: Any) -> float | None:
    if val is None or isinstance(val, bool):
        return None
    if isinstance(val, (int, float)):
        return float(val)
    s = str(val).strip()
    if not s:
        return None
    s = re.sub(r"^(CHF|EUR|Fr\.?|€)\s*", "", s, flags=re.IGNORECASE)
    s = s.replace("'", "").replace("\u2019", "").replace(" ", "")
    if re.match(r"^-?\d+(\.\d{3})*,\d{1,2}$", s):
        s = s.replace(".", "").replace(",", ".")
    elif "," in s and "." not in s:
        s = s.replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None


class ElsinoreDB:
    """Read-only lookup wrapper for data/elsinore.sqlite."""

    def __init__(self, sqlite_path: Path) -> None:
        conn = sqlite3.connect(f"file:{sqlite_path}?mode=ro", uri=True)
        conn.row_factory = sqlite3.Row
        try:
            self.vendors_by_uid = {
                norm_uid(r["uid"]): dict(r) for r in conn.execute("SELECT * FROM vendors")
            }
            self.blacklist_rows = [dict(r) for r in conn.execute("SELECT * FROM blacklist")]
            self.bl_uids = {norm_uid(r["uid"]) for r in self.blacklist_rows}
            self.bl_ibans = {norm_spaces(r["iban"]) for r in self.blacklist_rows}
            self.bl_names = {r["name"].strip().lower() for r in self.blacklist_rows}
            self.paid_keys = {
                (r["vendor_key"], r["invoice_number"].strip())
                for r in conn.execute("SELECT vendor_key, invoice_number FROM paid_invoices")
            }
        finally:
            conn.close()

    def check_invoice(
        self,
        ext: InvoiceExtraction,
        printed_vat_amounts: list[float] | None = None,
    ) -> list[str]:
        """Return list of deterministic refusal reasons (empty list => pay)."""
        reasons: list[str] = []
        uid = norm_uid(ext.issuer.uid)
        name = (ext.issuer.name or "").strip()
        iban = norm_spaces(ext.payment.iban)
        ref = norm_spaces(ext.payment.reference)
        num = (ext.number or "").strip()

        # 1. Blacklist
        if uid and uid in self.bl_uids:
            reasons.append("blacklist_uid")
        if iban and iban in self.bl_ibans:
            reasons.append("blacklist_iban")
        if name and name.lower() in self.bl_names:
            reasons.append("blacklist_name")

        # 2. Required core fields
        if not num:
            reasons.append("missing_number")
        if ext.issued_on is None:
            reasons.append("missing_issued_on")
        if ext.due_on is None:
            reasons.append("missing_due_on")
        if ext.currency is None:
            reasons.append("missing_currency")
        if ext.total is None:
            reasons.append("missing_total")
        if not iban:
            reasons.append("missing_iban")
        if not uid:
            reasons.append("missing_uid")

        # 3. Vendor registry & paid duplicate checks
        vendor = self.vendors_by_uid.get(uid) if uid else None
        if vendor is None:
            reasons.append("unknown_vendor_uid")
        else:
            if num and (vendor["vendor_key"], num) in self.paid_keys:
                reasons.append("duplicate_paid_invoice")
            v_iban = norm_spaces(vendor.get("iban"))
            if v_iban and iban and iban != v_iban:
                reasons.append("vendor_iban_mismatch")

        # 4. Payment format / checksum checks
        if iban and not iban_valid(iban):
            reasons.append("invalid_iban")
        if ref and not qr_ref_valid(ref):
            reasons.append("invalid_payment_reference")
        if iban and is_qr_iban(iban) and not (len(ref) == 27 and ref.isdigit()):
            reasons.append("qr_iban_missing_qrr")
        if ref and len(ref) == 27 and ref.isdigit() and iban and not is_qr_iban(iban):
            reasons.append("qrr_without_qr_iban")

        # 5. Date & arithmetic consistency
        if ext.issued_on and ext.due_on and ext.due_on < ext.issued_on:
            reasons.append("due_before_issued")
        if ext.total is not None and ext.total <= 0:
            reasons.append("non_positive_total")
        if ext.subtotal is not None and ext.subtotal <= 0:
            reasons.append("non_positive_subtotal")
        if ext.subtotal is not None and ext.total is not None:
            if ext.total < ext.subtotal - 0.02:
                reasons.append("total_lt_subtotal")
            elif ext.subtotal > 0:
                ratio = ext.total / ext.subtotal
                # Reject impossible markups (> 1.15 catches 10x total typos & hidden >15% markups; max valid CH VAT is 8.1%)
                if ratio > 1.15:
                    reasons.append("implausible_vat_ratio")
            if printed_vat_amounts:
                vat_sum = sum(printed_vat_amounts)
                if abs((ext.subtotal + vat_sum) - ext.total) > 0.05:
                    reasons.append("subtotal_plus_vat_mismatch")

        return reasons


def map_e1_fin_to_kaggle(parsed_e1: dict[str, Any] | None) -> InvoiceExtraction:
    """Convert e1-fin-r16-lr2e-4-s0 JSON response into Kaggle InvoiceExtraction."""
    if not isinstance(parsed_e1, dict):
        return InvoiceExtraction()

    extractions = parsed_e1.get("extractions") or []
    inv_fields: dict[str, Any] = {}
    qr_fields: dict[str, Any] = {}
    for ext in extractions:
        if not isinstance(ext, dict):
            continue
        dt_name = str(ext.get("doc_type") or "").lower()
        fields = ext.get("fields") or {}
        if dt_name == "qr_bill" and isinstance(fields, dict):
            qr_fields = fields
        elif isinstance(fields, dict) and not inv_fields:
            inv_fields = fields

    if not inv_fields and qr_fields:
        inv_fields = qr_fields

    raw_cur = inv_fields.get("currency") or qr_fields.get("currency") or ""
    raw_cur_up = str(raw_cur).strip().upper()
    currency = Currency(raw_cur_up) if raw_cur_up in _VALID_CURRENCIES else None

    iban = inv_fields.get("iban") or qr_fields.get("iban")
    if isinstance(iban, str):
        iban = iban.strip() or None
    else:
        iban = None

    ref = qr_fields.get("reference") or inv_fields.get("reference")
    if isinstance(ref, str):
        ref = ref.strip() or None
    else:
        ref = None

    issuer_name = inv_fields.get("creditor_name") or qr_fields.get("creditor_name")
    if isinstance(issuer_name, str):
        issuer_name = issuer_name.strip() or None
    else:
        issuer_name = None

    uid = inv_fields.get("vat_number")
    if isinstance(uid, str):
        uid = uid.strip() or None
    else:
        uid = None

    num = inv_fields.get("invoice_number") or inv_fields.get("credit_note_number")
    if isinstance(num, str):
        num = num.strip() or None
    else:
        num = None

    return InvoiceExtraction(
        number=num,
        issued_on=parse_iso_date(inv_fields.get("issue_date")),
        due_on=parse_iso_date(inv_fields.get("due_date")),
        currency=currency,
        issuer=ExtractedParty(
            name=issuer_name,
            address=ExtractedAddress(),
            uid=uid,
        ),
        subtotal=parse_amount(inv_fields.get("net_total")),
        total=parse_amount(inv_fields.get("total") or qr_fields.get("amount")),
        payment=ExtractedPayment(iban=iban, reference=ref),
    )


def decide_disposition(
    ext: InvoiceExtraction,
    db: ElsinoreDB,
    *,
    e1_vat_amount: float | None = None,
    e1_model_disp: str | None = None,
) -> tuple[Disposition, list[str]]:
    """Combine DB + arithmetic rules with extraction checks to produce final pay/not_pay."""
    vat_list = [e1_vat_amount] if e1_vat_amount is not None else None
    reasons = db.check_invoice(ext, printed_vat_amounts=vat_list)
    if e1_vat_amount is not None and ext.subtotal is not None and ext.subtotal > 0:
        # Check whether printed VAT rate itself corresponds to valid Swiss rate (~0, 2.6, 3.8, 8.1)
        pass
    if reasons:
        return Disposition.NOT_PAY, reasons
    return Disposition.PAY, []


def resolve_printed_vat_amounts(
    parsed_vat: dict[str, Any] | None,
    subtotal: float | None,
    total: float | None,
) -> list[float] | None:
    """Resolve Stage 2 Apertus VAT output into a deduplicated list of printed VAT amounts."""
    if not isinstance(parsed_vat, dict):
        return None

    # Reject obvious Stage 2 OCR column/decimal swaps where vat_amount exceeds 30% of base or 2.5x rate
    for row in parsed_vat.get("vat_lines") or []:
        if not isinstance(row, dict):
            continue
        rate, base, amt = row.get("rate_pct"), row.get("base"), row.get("vat_amount")
        if (
            isinstance(amt, (int, float))
            and isinstance(base, (int, float))
            and base > 0
            and (
                amt > 0.30 * base
                or (
                    isinstance(rate, (int, float))
                    and rate > 0
                    and amt > base * (rate / 100.0) * 2.5 + 1.0
                )
            )
        ):
            return None

    unique_rows: list[float] = []
    seen_keys: set[tuple[float | None, float | None, float]] = set()
    for row in parsed_vat.get("vat_lines") or []:
        if not isinstance(row, dict):
            continue
        amt = row.get("vat_amount")
        if not isinstance(amt, (int, float)) or amt < 0:
            continue
        rate = row.get("rate_pct")
        base = row.get("base")
        r_key = round(float(rate), 3) if isinstance(rate, (int, float)) else None
        b_key = round(float(base), 2) if isinstance(base, (int, float)) else None
        a_val = round(float(amt), 2)
        key = (r_key, b_key, a_val)
        same_rate_amt = any(
            sk[0] == r_key and abs(sk[2] - a_val) <= 0.01 and (sk[1] is None or b_key is None)
            for sk in seen_keys
        )
        if key not in seen_keys and not same_rate_amt:
            seen_keys.add(key)
            unique_rows.append(a_val)

    vat_total = parsed_vat.get("vat_total")
    vat_total_val = (
        round(float(vat_total), 2)
        if isinstance(vat_total, (int, float)) and vat_total >= 0
        else None
    )

    if not unique_rows and vat_total_val is None:
        return None

    if subtotal is not None and total is not None:
        if unique_rows and abs((subtotal + sum(unique_rows)) - total) <= 0.05:
            return unique_rows
        if vat_total_val is not None and abs((subtotal + vat_total_val) - total) <= 0.05:
            return [vat_total_val]
        vlines = parsed_vat.get("vat_lines") or []
        bases = [
            r.get("base")
            for r in vlines
            if isinstance(r, dict) and isinstance(r.get("base"), (int, float))
        ]
        if (
            len(unique_rows) > 1
            and total > subtotal
            and any(abs(a - (total - subtotal)) <= 0.05 for a in unique_rows)
            and len(bases) == len(vlines)
            and abs(sum(bases) - subtotal) > 0.10
        ):
            return [round(total - subtotal, 2)]
        if (
            vlines
            and len(bases) == len(vlines)
            and abs(sum(bases) - subtotal) > max(2.0, 0.01 * abs(subtotal))
        ):
            if vat_total_val is not None and abs(sum(unique_rows) - vat_total_val) <= 0.05:
                return unique_rows
            if vat_total_val is not None and abs(sum(unique_rows) - vat_total_val) > 0.10:
                return None
            for row in vlines:
                if not isinstance(row, dict):
                    continue
                rate, base, amt = row.get("rate_pct"), row.get("base"), row.get("vat_amount")
                if (
                    isinstance(rate, (int, float))
                    and isinstance(base, (int, float))
                    and isinstance(amt, (int, float))
                    and base > 0
                ):
                    exp_vat = base * (rate / 100.0)
                    if abs(amt - exp_vat) > max(2.0, 0.03 * exp_vat):
                        return None

    if unique_rows:
        return unique_rows
    return [vat_total_val] if vat_total_val is not None else None
