Definition

VAT rate = (total ÷ subtotal − 1) × 100, rounded to 2 decimals.
If subtotal or total is missing or zero, the rate can't be computed and the VAT rules don't apply. A missing total is refused separately by rule R11.
Tolerance: a rate counts as "equal to" a reference rate if it's within ±0.15 points, to allow for rounding in the printed totals.
Tier 1: impossible values (all issuers, hard refusal)

V1, negative VAT: if total < subtotal, refuse (not_pay).
V2, tenfold error: if the rate is 900% or more, refuse. The printed total is about 10× the subtotal, a known arithmetic error.
V3, above any European rate: if the rate is over 27%, refuse.
Tier 2: issuers with a Swiss UID (any country; a model feature, not a hard rule)

These apply when the issuer UID is in CHE- format.

V4, valid Swiss rate: the rate equals one of these:

current Swiss rates: 8.1, 3.8, 2.6 or 0
pre-2024 Swiss rates: 7.7, 3.7 or 2.5
If so, treat VAT as plausible.

V5, possible blended rate: the rate isn't a listed rate but lies between 0 and 8.1. Mark it as possibly blended (mixed line items), not as an error.

V6, implausible Swiss rate: the rate isn't a listed rate and is above 8.1. Mark it implausible.

Tier 3: issuers outside Switzerland (a model feature, never a refusal on its own)

V7, home-country rate: if the issuer's country is not CH and the rate equals one of that country's rates, set vat_matches_home_rate = 1:
IT: 22, 10, 5, 4
FR: 20, 10, 5.5, 2.1
DE: 19, 7
AT: 20, 13, 10
Add other countries as they appear in the data.
V8, zero-rated: if the issuer's country is not CH and the rate is 0, mark it as a zero-rated export or reverse charge. Treat it as plausible.
Order of evaluation

Missing subtotal or total: skip all VAT rules.
V1 → V2 → V3. The first match refuses the invoice.
If the issuer has a CHE- UID, apply V4 to V6.
If the issuer's country is not CH, also apply V7 and V8.
As model features

Feature	Value	Rule
vat_impossible	1 / 0	V1, V2 or V3
vat_valid_swiss	1 / 0	V4, or V8 at 0%
vat_blended	1 / 0	V5
vat_implausible	1 / 0	V6
vat_matches_home_rate	1 / 0	V7
Caveats

Tier 1 is the only part I'd make a hard refusal. Tiers 2 and 3 should go into the model, because blended rates mean a strict rate check refuses some good invoices. The current R12 check does exactly that to 6 paid invoices.
V3's 27% cut-off is an assumption. The dashboard listed 24% and 68% among the unexplained refusals. 68% would be caught; 24% wouldn't, and would only be flagged by V6.
The ±0.15 tolerance and the home-country rate lists are my assumptions. Training data may show other values.