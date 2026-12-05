# Invoice payment rules: pay or not_pay

You decide whether Elsinore pays an invoice. You get the invoice's extracted fields and Elsinore's
records (`elsinore.sqlite`: `vendors`, `blacklist`, `paid_invoices`). Answer `not_pay` if **any**
refusal rule below applies; otherwise answer `pay`.

These rules were mined from the 400 labeled training invoices (232 not_pay, 168 pay), not taken
from an official rulebook. Applied to the correct field values, rules 1–14 catch 218 of the 232
refusals and refuse none of the paid invoices. The evidence column gives "invoices matched → share
that were not_pay" on train.

## Before you compare anything

- **Normalize** before every comparison: Unicode NFKC, upper case, remove all whitespace.
  `CH14 3159 0351 5426 8944 5` and `CH1431590351542689445` are the same IBAN.
- **Find the vendor by UID** (`vendors.uid`, format `CHE-123.456.789`). Every record check uses this
  vendor row.
- **The records are partial.** Most vendor rows have no IBAN, name or street on file. Compare a
  field only where the record has a value. **A blank in the record is never a mismatch.**
- **Suspect your own reading first.** The fields come from OCR. Before you refuse because a value
  is missing or doesn't match the records, check whether a misread character explains it (0/O,
  1/I/l, 5/S, 8/B, a dropped digit). Refuse only when the value on the invoice really is
  missing or different.

## Refusal rules (any one → `not_pay`)

### A. Who is asking to be paid

| # | Rule | Evidence (train) |
|---|---|---|
| 1 | **UID is missing** from the invoice. | 29 → 100% not_pay |
| 2 | **UID is not in `vendors`**: the issuer is not a known supplier. | 87 → 100% |
| 3 | **UID fails its checksum** (Swiss mod-11: weights 5,4,3,2,7,6,5,4 on the first 8 digits; check digit = 11 − sum mod 11, 11 → 0, 10 is invalid). | 11 → 100% |
| 4 | **Blacklisted**: the UID, the IBAN or the issuer name appears in `blacklist` (reasons include fake invoice campaigns, litigation holds and sanctions lists). | 37 → 100% |

### B. Where the money would go

| # | Rule | Evidence (train) |
|---|---|---|
| 5 | **IBAN is missing** from the invoice. | 20 → 100% |
| 6 | **IBAN fails its checksum** (ISO 13616 mod-97: move the first 4 characters to the end, letters → numbers A=10…Z=35, the result mod 97 must be 1). | 10 → 100% |
| 7 | **IBAN differs from the vendor's IBAN on file** (only when the record has one). | 15 → 100% |
| 8 | **IBAN belongs to a different vendor** in `vendors`. | 19 → 100% |
| 9 | **IBAN country ≠ issuer country**: the IBAN's first two letters differ from the issuer's address country. | 16 → 100% |

### C. Has it already been paid?

| # | Rule | Evidence (train) |
|---|---|---|
| 10 | **Duplicate**: this vendor's invoice number is already in `paid_invoices`. | 31 → 100% |
| 11 | **Same total already paid** to this vendor under a different invoice number. | 2 → 100% |

### D. Is the invoice complete and plausible?

| # | Rule | Evidence (train) |
|---|---|---|
| 12 | **Invoice number is missing.** | 8 → 100% |
| 13 | **Total is missing or can't be read.** | 14 → 100% |
| 14 | **Absurd tax**: total ÷ subtotal − 1 is **20% or more** (seen: 24%, 900%, 981%, typically a total about 10× the subtotal). | 11 → 100% |
| 15 | **The numbers on the page don't add up**: line items don't sum to the subtotal, or subtotal + VAT lines ≠ total. Check this by reading the line items, not just the subtotal and total. | Probably explains most of the 14 refusals rules 1–14 miss |

## Things that are NOT reasons to refuse

Each of these was paid at least once in train; on its own it never justifies `not_pay`:

- **The name or address differs slightly from the record** (typos such as "Auttomatisme", "Chein des
  Prés"). 31 invoices with a name mismatch and 24 with an address mismatch were **all paid**. Copy the
  name and address exactly as printed, typos included, and pay.
- **VAT of 0%, or a blended rate below 20%** (e.g. 0.5%, 7.1%, 7.4%, 8.0%). Mixed line items and
  exempt services produce these. Swiss rates are 8.1% (standard), 2.6% and 3.8%; 7.7% before 2024.
- **A foreign issuer, or EUR instead of CHF.** 29% of invoices are in EUR, including from
  Swiss vendors.
- **No payment reference**, or a reference you can't classify. Missing on 35% of invoices.
- **A vendor with no payment history**, or a total larger than earlier payments to the vendor.
- **Poor image quality.** Scans and phone photos are refused at the same rate as clean PDFs; the
  decision depends only on content.

## Order of work

1. Read the fields: number, dates, currency, issuer (name, address, UID), subtotal, total, IBAN,
   reference, and the line items.
2. Check what is missing (rules 1, 5, 12, 13).
3. Check the checksums (rules 3, 6).
4. Look up the UID and run the record checks (rules 2, 4, 7, 8, 10, 11).
5. Check the arithmetic (rules 9, 14, 15).
6. If nothing applies, answer `pay`.

Give the decision with the number of the first rule that applies, e.g. `not_pay (rule 10:
invoice 00013 already paid on 2025-04-01)`, or `pay`.
