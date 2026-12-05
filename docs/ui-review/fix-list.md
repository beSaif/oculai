# Oscar UI: prioritised fix list

Merged from [Reviewer A](reviewer-a.md) and [Reviewer B](reviewer-b.md), 5 Dec 2026.
**Found by:** A, B or both. **Effort:** S = under an hour, M = half a day, L = more than a day.

Order: first the things that make the app say something false or let a bad invoice through, then what a
judge or buyer sees in the first minute, then what an AP clerk needs to work at volume, then polish.

---

## P0: Fix before anyone sees it again

These are the ones where the app says something untrue. Each costs trust in every other number.

| # | Fix | Found by | Where | Effort |
|---|---|---|---|---|
| 1 | **Blacklist name match.** A vendor whose *name* is on the blacklist (Perret Sàrl, `fake_invoice_campaign`) gets a green "Not on the blacklist" tick when its UID/IBAN differ. 5 test invoices. Add a normalised name match (casefold, strip AG/GmbH/SA/Sàrl/BV, exact or Levenshtein ≤ 2) as a warning; issue column says **"Name on fraud list"** in red. | B | `src/lib/dataset.ts` (blacklist check) | S |
| 2 | **IBAN check that wasn't run shows a pass.** "IBAN is valid and on file ✓" while the detail says no IBAN is on file (101 of 140 vendors). Split into "IBAN checksum ✓" and a grey "– nothing on file to compare". A green tick must never mean "not checked". | both | `src/lib/dataset.ts:262` | S |
| 3 | **Total check has only an upper bound.** `tot > sub*1.081` lets a lower total pass (76'151.71 → 76'151.17 passed). Recompute from the VAT lines (2.6 % / 8.1 %), show "expected X, read Y, Δ". | A | `src/lib/dataset.ts:278` | M |
| 4 | **Sidebar says Apertus is running while the assistant says no model is connected.** Both should read one flag: green "Apertus connected" or grey "Demo replies (no model)". Same for Settings › Models ("Healthy · 2 min ago"). | both | sidebar status pill, `Assistant.tsx`, Settings | S |
| 5 | **Mascot covers Release / Block on every invoice and looks like a real actor.** Replace the photo with an original mark (the stamp logo), make it a 40 px launcher or a sidebar/header "Ask Oscar ⌘K" button, show the bubble once per session, give `main` ~88 px bottom padding. | both | `Assistant.tsx:344-380`, `public/oscar-sticker.png` | S |
| 6 | **Accuracy is invented and contradicts the inbox** (300/100 and Kaggle 0.94864 vs real 168/232, 1 model error). Compute the confusion matrix and per-field match from `train.json`; drop the Kaggle number or show "not submitted yet"; tag any remaining illustrative panel inline. | both | Accuracy page, `train.json` | M |
| 7 | **Settings promise controls nothing enforces** (override reasons "locked on", 0.85 threshold, PO/tamper checks, approvals, roles). Until wired, split Settings into **Works now** (Data set, Demo mode) and **Preview**, greyed out with "Not built yet". | both | `components/settings/*` | S |

## P1: First minute for a judge or buyer

| # | Fix | Found by | Where | Effort |
|---|---|---|---|---|
| 8 | **Overview and Pay plan use 12 fake vendors** that aren't in the 400 invoices. Make Overview a triage summary from real rows (To review · Held · Released · Model disagreements, then oldest open invoices, calendar below). Feed Pay plan from released invoices, or label it "Sample plan" in the nav. | both | `data/pay-plan.ts`, Overview | M |
| 9 | **Unexplained blocks.** Test invoices with "Model says don't pay, all database checks pass" get Don't pay with no reason. Send these to a **Needs review** outcome instead, and show the model's own reason string in the Answer card and to the assistant. | both | `src/lib/dataset.ts:344`, Answer card | M |
| 10 | **On train, the big verdict is the truth, not the model.** Show both: "Model: Pay · Truth: Pay ✓", model first. | both | `DatasetDetail.tsx` Answer card | S |
| 11 | **Decision is at the bottom of the invoice page.** Put a decision bar at the top of the right column (verdict, reason, amount, due, buttons); failed checks inline under it, passed ones collapsed. | A | invoice right column | S |
| 12 | **Name on invoice ≠ vendor record** ("Almedia" vs "Almeida", 13 in test). Info line in the vendor check with the differing letters highlighted; for unknown vendors, "closest known: … 1 letter apart". | both | `src/lib/dataset.ts` vendor check | S–M |
| 13 | **First-run explanation.** One dismissible banner: "400 invoices read · 232 held · 1 disagreement → Start reviewing". | B | Overview | S |

## P2: An AP clerk working at volume

| # | Fix | Found by | Where | Effort |
|---|---|---|---|---|
| 14 | **Row checkboxes.** The bulk-release bar, confirm dialog and CSV export already exist but can't be reached. Add the column, shift-click range, "select all clean Pay". | both | `InvoiceTable.tsx`, `InboxScreen.tsx:105-150, 263-293` | S |
| 15 | **Reason required on overrides** (Release anyway / Block instead): picklist + note, written to the audit event. | both | `DatasetDetail.tsx:300-304` | S |
| 16 | **Persist decisions, corrections and the audit log** (`localStorage` now, append-only table later); add a "By" column and Export CSV. | both | `lib/dataset-store.ts` | M |
| 17 | **Work-state tabs and queue:** To decide / Released / Blocked, a status dot per row, "12 of 200 done", and *Next* that stays inside the queue ("4 of 37 to review"). | both | `data/inbox.ts`, invoice header | M |
| 18 | **Keyboard flow:** J/K, R/A release, B block, E edit, `/` search, `?` cheat sheet; hints on the buttons. | both | invoice page | S |
| 19 | **Overdue signal** under due dates (inbox and Answer card); default sort due-date ascending with the arrow shown. | both | `lib/format.ts` `dueText()` | S |
| 20 | **Filters:** Issue · Status · Currency · Amount chips; clicking an Issue filters by it. | both | Inbox | M |
| 21 | **Second approver above a limit** (CHF 480k / 875k currently release in one click): "Awaiting AP lead" state. | both | invoice page | M |
| 22 | **Undo a correction:** "↺ Restore read value" next to `was …`, logged. | B | `components/dataset` | S |
| 23 | **Duplicate links to the earlier payment** instead of plain text. | A | Checks tab | S |

## P3: Polish and later

| # | Fix | Found by | Effort |
|---|---|---|---|
| 24 | Mobile: card list under 720 px, sticky Block/Release bar, hamburger nav; `/approve` (in FRONTEND.md) is a 404. | both | M |
| 25 | Failed checks named by the problem ("✗ Already paid on 11.06.2026", not "✗ Not paid before"). | A | S |
| 26 | Payment fields (IBAN, Reference) first in the fields panel, as a "Pay to" block. | both | S |
| 27 | "≈ CHF" under EUR amounts; sort on CHF. | both | S |
| 28 | Train/Test segmented control in the inbox header; permanent data-set pill in the sidebar. | both | S |
| 29 | Vendors: Blacklist filter chip, risk tags, preselect "Unknown vendors" instead of an empty pane. | both | S |
| 30 | Overview copy: "7 suggested · 0 scheduled"; Pay plan: one primary "Schedule all", formula in "Show reasoning". | both | S |
| 31 | Assistant: overlay instead of squeezing the document; in demo mode offer only the scripted prompts. | A | S |
| 32 | `overflow-x-auto` on Accuracy › By source (last column clipped). | both | S |
| 33 | Upload a new invoice (`UploadDialog` is in FRONTEND.md, not in `src`). | B | L |
| 34 | Seed the audit log with the pipeline's own decisions. | B | M |

---

## Suggested first afternoon

All S, together about half a day, and they remove most of what a judge would catch in the first minute:
**#1 blacklist name, #2 IBAN wording, #4 status pill, #5 mascot, #7 Settings "Preview", #14 checkboxes, #15 override reason.**
Then #6 (real Accuracy) and #16 (persistence) as the two M items with the most weight.
