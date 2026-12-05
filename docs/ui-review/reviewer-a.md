# Oscar UI review: Reviewer A

**Score: 18 missing features · 34 UI criticisms** (31 numbered by screen + 3 on the assistant; each comes with an alternative)

Reviewed on 5 Dec 2026 against the running app at http://localhost:3000, at 1440×900 and at 390×844 (phone).
I clicked through both data sets, invoices with Pay and Don't pay, the Checks tab, a value correction, the
assistant, the error state and every sidebar page. I read `web/src` only to confirm what I saw.
Screenshots are in `docs/ui-review/shots-a/`.

Who I judged it for: an accounts-payable clerk at Elsinore Research AG who has to clear hundreds of invoices
a month and must never pay a wrong one. I also judged it as a hackathon judge, who (per
`challenge_description.md`) weighs *"evaluation procedure ... the most important metric"* and
*"deterministic and verifiable processes"*.

---

## Top 5 changes, ranked by impact for the company

### 1. Three of the seven pages show made-up data that contradicts the real data
**Problem.** The Inbox and invoice pages use the real 400 train / 200 test invoices. Overview, Pay plan and
Accuracy don't:
- **Overview and Pay plan** run on 12 hard-coded sample invoices (`src/data/pay-plan.ts`: "Müller Elektro",
  "CleanTeam Basel", "DataForge GmbH"…). None of them is in the Inbox (`grep Müller train.json test.json` → 0).
  If you release an invoice in the Inbox, it never shows up in the Pay plan. (shots `01-overview.png`, `08b-payplan-full.png`)
- **Accuracy** is labelled "Mock evaluation data" in small type but shows a "Kaggle leaderboard score 0.94864",
  "Truth: Pay 300 / Don't pay 100", "Two AP clerks labelled each one", and fields such as `po_number` and
  `vat_id` that are not in the challenge schema. The real train set is **168 Pay / 232 Don't pay**, which the
  Inbox shows one click away. (shot `11b-accuracy-full.png`)

**Why it matters.** A judge who compares the Accuracy page with the Inbox will find the numbers made up
within a minute, and after that won't trust any number in the app. The challenge says evaluation is
the most important criterion, so this is the most damaging problem in the product. An AP manager
would also expect the Pay plan to plan the invoices they just approved.

**Alternative.**
- Compute Accuracy from `train.json`, which already holds both the truth and the model's answer per invoice
  (the Inbox already counts "Model wrong 1"). Show a real confusion matrix, the false-pay count with links to the
  invoices, and the per-field exact-match rate. Remove the Kaggle score until you have a real submission,
  or show it as "— (not submitted yet)".
- Feed the Pay plan from `S.dec` (released invoices) in `lib/dataset-store.ts`. Because real due dates are
  Jun–Aug 2026, let the plan's "today" follow the data set (e.g. the latest invoice date + 1 day) instead of
  `TODAY = "2026-12-04"` in `lib/constants.ts`.
- If there isn't time, hide Overview / Pay plan / Accuracy behind a "Preview" group in the sidebar with a
  grey "Sample data" tag on the nav item itself, not only in the page's small print:
  ```
  Workspace            Preview (sample data)
    Inbox   200          Pay plan
    Vendors              Accuracy
    Audit log
  ```

### 2. Decisions, corrections and the audit log disappear when the page reloads
**Problem.** Every release, block and correction is kept in memory only. The Audit log page says so itself:
"The log lives in memory for this browser session: reloading or closing the page clears it" (shot
`10-audit.png`). Only the data-set choice is kept (`localStorage` in `lib/dataset-store.ts`). My correction
on Cereghetti 00041 was gone after one reload.

**Why it matters.** An AP tool whose audit trail can be lost by pressing F5 can't be used for payments:
auditors and the four-eyes principle depend on a permanent record of who released what, when, and why. A judge
checking "verifiable processes" will notice this right away.

**Alternative.** Save `dec`, `edits` and the audit events to `localStorage` now (a few lines in
`dataset-store.ts`), and later to an append-only SQLite table next to `elsinore.sqlite`. Change the Audit header to
"412 entries · kept on this machine · Export CSV". Add a required **reason** field whenever the user goes
against the recommendation ("Release anyway" / "Block instead"), and write it to the log:
```
┌ Release against the recommendation ──────────────┐
│ Why?  ( ) Vendor confirmed by phone              │
│       ( ) Duplicate is a partial payment         │
│       ( ) Other: [____________________]          │
│                         [Cancel] [Release]       │
└──────────────────────────────────────────────────┘
```

### 3. The assistant sticker covers the main button on every screen and can't be closed
**Problem.** The 136 px photo sticker plus its speech bubble sit fixed at the bottom right. On the invoice page they
cover **"Release payment" / "Block & flag"** and the amount (shots `03-invoice-pay.png`,
`04-invoice-checks.png`, `05b-invoice-dontpay-checks.png`). In the Inbox they cover the Decision column (`02-inbox.png`), and
in Pay plan a "Schedule in…" button (`08b-payplan-full.png`). There's no way to dismiss it (`Assistant.tsx:344-380`). The photo also
looks like a real actor in a well-known TV role. If so, using that likeness is a legal and brand risk
for a product shown to a company.

**Why it matters.** The one action the product exists for is half-hidden, on every invoice. The first five
seconds feel like a joke app rather than a finance tool.

**Alternative.** Replace it with a 40 px round button (an original icon or illustration) at the bottom right,
with a tooltip "Ask Oscar ⌘K". Show the speech bubble once per session, then hide it. On the invoice page, give the
right column `padding-bottom: 72px` so nothing can sit on the decision card. Or move "Ask Oscar" into the
page header next to "1 of 400".

### 4. No way to work the queue: no selection, no status, no keyboard
**Problem.**
- The Inbox has a full bulk-action bar ("Release N payments", "Export CSV", reasons why some can't be
  released, undo toast) in `InboxScreen.tsx:105-150, 263-293`, but **there are no row checkboxes**, so `sel` is
  never set and the bar can never appear.
- Tabs filter by *recommendation* (All / Pay / Don't pay), not by *work state*. Nothing answers "what is
  left for me to do?" A decided invoice only gets a tiny grey "released" next to its badge
  (`InvoiceTable.tsx:232`).
- No keyboard shortcuts for review. The only global keys are ⌘K (assistant) and `D` (tour).

**Why it matters.** At "a huge number of invoices" a month, clicking into each of 168 Pay invoices one by one
is what the company wants to get rid of. The product promise is triage at volume.

**Alternative.**
```
[ To decide 188 ] [ Released 9 ] [ Blocked 3 ]   ·  Pay 86 · Don't pay 114   ▓▓▓░░░ 12 of 200 done
☐ | Vendor            | Due        | Amount        | Issue            | Decision
☑ | Villa & Ferri     | 06.07.2026 | EUR 1'252.34  | All checks pass  | ✓ Pay
```
Add a checkbox column with shift-click range select and "select all Pay with all checks passing". Make the
first tab group *work state*, and keep Pay / Don't pay as a second filter. On the invoice page: `J/K` next/previous,
`R` release, `B` block, `E` edit the selected field. Show the hints under the Answer card.

### 5. Every invoice shows a decision but no confidence, and some decisions have no reason
**Problem.**
- Settings → Decision rules has a "Confidence threshold 0.85" slider that is supposed to send low-confidence fields
  to "Needs review" (shot `13b-settings-rules.png`). Accuracy builds its whole threshold table on it. But the
  real invoice page shows **no confidence anywhere**, the inbox has no "Needs review" outcome (only Pay / Don't
  pay), and no Settings value is read by any code outside `components/settings/` (only `SettingsScreen` imports it).
- On the test set, many invoices are "Don't pay" with the reason **"Model says don't pay, all database checks
  pass"** (`lib/dataset.ts:344`; e.g. Weber Kunststoffe AG 00164, Syrdall Talent, Fontana Sagl). The clerk is
  told to block a supplier without any reason they could pass on to the supplier.
- The rule toggles describe checks that don't exist (purchase order, tampered PDF, "name and VAT number
  match"), and "Not paid before: same vendor, number **and amount**" while the code matches vendor + number only.

**Why it matters.** The challenge's core message is "LLMs ... but a real production AP system needs high reliability,
enforced with deterministic and verifiable processes". A settings page full of switches that do nothing, plus
unexplained blocks, is the opposite of verifiable.

**Alternative.** Add a third outcome, **Needs review**, to the inbox and the Answer card, and use it for "model says no,
checks say yes" instead of a silent Don't pay. In the Answer card, add a line "Why the model said no:" with the
model's own reason (or "no reason given"). Mark any field below the threshold with a small amber "0.62" beside it in
Extracted fields. In Settings, show only the six checks that `runChecks()` actually runs, each read-only
with a "Rule: …" description that matches the code, and remove or grey out the others with "Not built yet".

---

## Missing features

| # | Feature | Evidence it is missing | Why the company needs it | Proposed alternative | Effort |
|---|---|---|---|---|---|
| 1 | Row selection → bulk release / export | Bulk bar exists in `InboxScreen.tsx:263-293` but no checkbox renders; `setSel` only ever clears | Clearing 86 clean invoices one by one defeats automation | Checkbox column + "Select all clean Pay" + the existing bar | S |
| 2 | Persistent decisions & audit trail | Audit page: "reloading or closing the page clears it"; `dec`/`edits` are in memory only | Audit, four-eyes, compliance | `localStorage` now, SQLite append-only log later; Export CSV on Audit page | M |
| 3 | Work-state queue (To decide / Released / Blocked) + progress | Tabs are All/Pay/Don't pay only (`data/inbox.ts`) | A clerk must see what is left and finish a batch | Work-state tabs + "12 of 200 done" progress bar | S |
| 4 | Reason when overriding the recommendation | "Release anyway"/"Block instead" act in one click (`DatasetDetail.tsx:300-304`) | Overrides are where fraud and errors slip through; auditors ask "why" | Modal with reason picklist, written to the audit log | S |
| 5 | Per-field confidence / "Needs review" outcome | No confidence in `train.json`/`test.json` UI; only Pay/Don't pay; Settings threshold not read anywhere | Lets humans spend time only on uncertain reads | Amber score chip per field; Needs review tab | M |
| 6 | Real evaluation page | Accuracy is "Mock evaluation data"; numbers contradict the train set | Judges weigh evaluation most; managers need to trust the false-pay rate | Compute from `train.json` (truth vs model); link each false pay to its invoice | M |
| 7 | Pay plan fed by approved invoices | `PLAN_INVOICES` hard-coded in `data/pay-plan.ts` | Scheduling what you approved is the next step after approving | Build plan from released decisions; dates from the data set | M |
| 8 | Settings that do something | No import of `components/settings/*` outside Settings; `runChecks(f)` takes no config | Configurable rules are a selling point only if real | Wire the threshold + check on/off into `runChecks`, or make the page read-only | M–L |
| 9 | Keyboard review flow | Only ⌘K and `D` handlers exist (`Assistant.tsx:299`, `Tour.tsx:362`) | Power users clear queues from the keyboard | J/K, R, B, E, `/` for search; `?` cheat sheet | S |
| 10 | "On invoice vs on file" comparison | Invoice says "Almedia Connect…", DB says "Almeida Connect…" (V-0084); page shows only the invoice side, check says "All checks pass" | Look-alike names and changed addresses are classic fraud signals | Two-column field view: Read · On file · ✓/≠ | M |
| 11 | Look-alike vendor hint for unknown vendors | "Donau Getärnke GmbH", "Kronbogr Energie AG", "Arnold Reviion AG" are just "Unknown vendor" | Tells the clerk if it's a typo/OCR slip or an impostor | "Unknown vendor — closest known: Donau Getränke GmbH (V-00xx), 1 letter apart" | M |
| 12 | Amount limits / second approver | Istituto Mendrisiotto CHF 480'859.50 and Hürlimann CHF 875'791.82 are one-click "Release payment" | Large payments need four eyes in any AP policy | "Above CHF 50'000 needs a second approver" badge; release goes to "Awaiting 2nd approval" | M |
| 13 | Link from duplicate to the earlier payment | "Invoice 00041 was paid on 11.06.2026, CHF 76'151.71" is plain text | Clerk must verify it's really the same invoice | Make it a link to the payment/past invoice, side by side | S |
| 14 | Real arithmetic check | "Total follows from the subtotal" only tests `tot > sub*1.081` (`dataset.ts:278`); a total *below* the subtotal passes; my edit 76'151.71→76'151.17 still passed | Altered totals are a key "clerical error / fraud" case in the brief | Recompute from VAT summary lines (2.6% + 8.1%), show "expected 76'151.71, read 76'151.17, Δ 0.54" | M |
| 15 | Overdue / due-soon signal | All real due dates are Jun–Aug 2026, "today" is 4 Dec 2026, yet no row is marked overdue | Late payments cost fees and supplier goodwill | Red "38 days overdue" under the due date; sort by urgency | S |
| 16 | Mobile approval | FRONTEND.md lists `/approve`; it returns 404. On a phone the inbox shows only Vendor + Due date (`16-mobile-inbox.png`) | Managers approve from their phone | Card list per invoice: vendor, amount, decision, swipe/two buttons | M |
| 17 | Filters beyond tabs | Only free-text search; no filter by issue, currency, amount, vendor | "Show all IBAN-checksum failures" is a daily question | Filter chips: Issue ▾ · Currency ▾ · Amount ≥ ▾ | S |
| 18 | Assistant dismiss / minimise | No close on the sticker; panel open state persists and squeezes pages (`19-test-invoice-with-assistant.png`) | Screen space for the document | Collapse to a button; remember "hidden" | S |

---

## Screen by screen

### Overview (`01-overview.png`)
**First impression.** Clean calendar, calm. But nothing tells me how many invoices are waiting, how much
money is at risk, or what to do first. The photo sticker is the loudest thing on screen.

**After understanding.** It's a sample December calendar of 6 invoices that don't exist in the inbox of
400. "Calendar 0 scheduled" next to six suggested cards is confusing.

**Criticisms → alternatives.**
1. Not a summary of the work. → A row of 4 tiles above the calendar: "To decide 188 · Don't pay 114
   (CHF 4.1 M held) · Due in 7 days 12 · Overdue 200", each linking to the filtered inbox.
2. Sample data with no visible label. → Use real released invoices (Top 5 #1), or a "Sample" tag in the page title.
3. "Today" is fixed at Fri 4 Dec (`constants.ts`) while the real date was 5 Dec. → Use the real date, or the data set's date.
4. "Week 1: Not planned" with no explanation. → "No payments planned this week · Plan this week" link.

### Inbox (`02-inbox.png`, `07-inbox-test.png`, `16-mobile-inbox.png`, `18-inbox-error.png`)
**First impression.** Readable, good red/green with icons (not colour-only), mono invoice numbers. Within
5 seconds I know Pay vs Don't pay. But I can't tell what's mine to do, and the sticker hides the
Decision badges in the bottom rows.

**After understanding.** The issue column is the best thing in the product: "Already paid on
11.06.2026", "No IBAN on the invoice" are plain and specific. The default sort is "newest by
*issue* date", but the column shown is *due* date, so the order looks random. Rows have no status
column, and decided rows are hard to tell apart.

**Criticisms → alternatives.**
5. No checkboxes, so the bulk bar never appears. → See Top 5 #4.
6. Sorting by an invisible column. → Default sort by Due date ascending (most urgent first), with the arrow shown.
7. No work-state tabs. → "To decide / Released / Blocked" (Top 5 #4).
8. "Model wrong 1" tab on train is a developer view mixed into a clerk's queue. → Move it to Accuracy, or rename
   to "Model disagreed (1)" and put it after a divider.
9. Amounts in EUR and CHF are mixed with no CHF equivalent, so sorting by amount compares unlike values. → Show
   "≈ CHF" in grey under EUR amounts (Pay plan already does this) and sort on CHF.
10. Phone: Amount, Issue and Decision are pushed off-screen. → Below 720 px switch to cards:
    `Brunner Repairs AG · 00177 / CHF 1'021.55 · due 30.07 / ⦸ Don't pay — Already paid on 04.07.2026`.
11. Error state ("Can't reach the company database") is good, but the sidebar still says 200 and the assistant still
    "Sees 200 rows". → Show "–" in the sidebar badge during errors.
12. Only the data-set subtitle says Train or Test; the sidebar badge just changes from 400 to 200 with no label.
    → Put a permanent pill in the sidebar: `Data: Test set (200)`.

### Invoice detail (`03-invoice-pay.png`, `03b-invoice-pay-full.png`, `04-invoice-checks.png`, `05b-invoice-dontpay-checks.png`, `06-correct-total.png`, `06b-after-correct.png`, `19-test-invoice.png`)
**First impression.** Strong: the real page with highlighted boxes next to the extracted values feels
trustworthy. Standardized / Straightened / Photo is a nice touch for phone photos. But the decision (the reason I came) is
at the bottom right, below the fold in a short window, and half-covered by the sticker.

**After understanding.** The Checks tab is the real explanation and is hidden behind a tab. Correction works well:
the crop of the printed value plus "was 76'151.71" and "you" tag is exactly right, and the decision re-runs.
On the *train* set the "Answer" is the ground truth, not the model's decision (`dataset.ts`: "the truth on train"),
so a judge browsing train sees a perfect system. I only understood that from the code.

**Criticisms → alternatives.**
13. Decision is last on the page. → Put a decision bar at the top of the right column:
    ```
    ⦸ Don't pay — Already paid on 11.06.2026        CHF 76'151.71 · due 15.06
    [Block & flag]  Release anyway
    ```
    Fields and checks go below it.
14. Checks hidden behind a tab while fields are shown by default. → Show failed checks inline at the top (always
    visible), and keep passed checks collapsed ("5 more checks passed ▾").
15. **"IBAN is valid and on file ✓ — … No IBAN on file for this vendor to compare with."** The label claims something
    the detail denies (`dataset.ts:262`). Only 39 of 140 vendors have an IBAN on file, so this shows up a lot.
    → Split it: "IBAN checksum ✓" and "IBAN matches vendor record — not possible, no IBAN on file" as a grey "skip".
16. Failed-check labels read as double negatives: "✗ Not paid before". → Name the problem when it fails: "✗ Already paid
    on 11.06.2026".
17. Extracted fields scroll inside a small box, so IBAN and Reference (the payment fields) are below the fold
    (`03b`). → Order the fields Payment → Amounts → Vendor → Invoice, or let the panel grow and the page scroll.
18. Train-set "Answer" is the label, not the model. → Show both: "Model: Pay · Truth: Pay ✓". Call the card
    "Model recommendation" on both sets.
19. "The model also said Pay" is unclear: which model, versus what? → "Apertus agreed with the checks."
20. The "Total follows from the subtotal (8.1%)" detail prints 8.1% for invoices with mixed 2.6 % / 8.1 % VAT. → Show
    the VAT lines it used.
21. Vendor name on the invoice ("Almedia") differs from the DB ("Almeida") but the page shows only one. → Missing
    feature #10.
22. "Release anyway" is a quiet underlined link with no confirmation, for a blocked CHF 76k invoice. → Confirmation
    with reason (Top 5 #2).
23. With the assistant panel open, the document shrinks to ~430 px wide and is hard to read (`19-test-invoice-with-assistant.png`).
    → Let the assistant overlay the page instead of squeezing it, or collapse the document toolbar.

### Pay plan (`08-payplan.png`, `08b-payplan-full.png`)
**First impression.** Polished: weekly budgets, priority bars, reminders. Feels like a finished product.

**After understanding.** None of these invoices are in the inbox. "Not in the plan" shows reasons
("18% over the PO", "PDF edited after it was issued") that the real checks never produce.

**Criticisms → alternatives.**
24. Disconnected from real decisions. → Top 5 #1.
25. The "Priority = 70% due date / 30% amount" slider has no explanation of what priority does to my money. → One
    line under it: "Higher due-date weight pays urgent invoices first; higher amount weight pays large ones first."
26. Eight dark "Schedule in N weeks" buttons on one page compete with each other. → One primary "Schedule all 6", and
    secondary row buttons.

### Vendors (`09-vendors.png`)
**First impression.** A clear master list with UID and vendor ID. Empty right side ("No vendor selected") wastes space.

**After understanding.** Invoice counts are for the current data set only ("Almeida Connect: 0 invoices" while there is a
train invoice for it). Unknown vendors are grouped, which is useful.

**Criticisms → alternatives.**
27. Empty detail panel on arrival. → Pick the "Unknown vendors" group by default. It's the actionable one.
28. List shows no risk signal. → Small tags per vendor: "Blacklisted", "No IBAN on file", "3 refused".
29. Counts depend on a data-set switch elsewhere. → "1 invoice (train) · 0 (test)".

### Audit log (`10-audit.png`)
**First impression.** Honest empty state with a clear next step. Good.

**After understanding.** In memory only. See Top 5 #2.

30. → Persist it, add Export CSV, filters by user/action/invoice, and the reason column.

### Accuracy (`11-accuracy.png`, `11b-accuracy-full.png`)
**First impression.** Impressive, dense, very "enterprise". The "Mock evaluation data" tag is tiny and orange at
the top left. "0.94864" is the first number your eye lands on.

**After understanding.** Every figure is invented, and some contradict the app (300/100 vs 168/232; PO and VAT fields
that aren't extracted; "Two AP clerks labelled each one"). The "By source" table is cut off on the right at
1440 px ("Media tin…").

31. → Top 5 #1. Also fix the clipped table (`overflow-x-auto` on the card).

### Settings (`12b-settings-full.png`, `13b-settings-rules.png`)
**First impression.** A thorough settings page with nine sections. Looks configurable.

**After understanding.** Only "Data set" does anything. The rules describe checks that don't exist and aren't read by
the checks code. See Top 5 #5.

(Counted under #5 and missing #8.) The data-set switch should also say "Applies to Inbox, Invoice and Vendors only.
Overview, Pay plan and Accuracy use sample data" until that's fixed.

### Assistant (`14-assistant-open.png`, `15-assistant-answer.png`)
**First impression.** Nice: "Sees: Inbox · Don't pay · 114 rows" makes it clear what context it has, and
"acts only with your approval" is exactly the right promise for finance.

**After understanding.** The panel header says **"Scripted demo replies · no model connected"** while the sidebar has a
green dot "On-prem · Apertus 70B". I asked "Which Don't pay invoices have no failed database check, and why are they
blocked?" and got all 200 invoices sorted by amount, Pay ones included, then "start with Hürlimann…", which
wasn't the first row it listed.

**Criticisms → alternatives** (criticisms 32–34; the sticker is covered in Top 5 #3):
- Sidebar status is wrong when no model is connected. → Make the sidebar pill read the same status as the
  assistant: grey dot "Apertus not connected · demo replies".
- Scripted replies answer a different question than asked. → In demo mode, show only the suggested prompts as buttons and
  disable free text, or say "In demo mode I can answer: …".
- The list mixes *invoice* dates (2024–2025) with the table's *due* dates. → Label the date "issued 31.07.2024".

---

## Quick wins (under an hour each)

1. **Shrink the sticker** to a 40 px button and give the decision card bottom padding (`Assistant.tsx:344-380`). Unhides "Release payment" everywhere.
2. **Add a checkbox column** to `InvoiceTable.tsx` and wire it to `setSel`. The bulk bar, CSV export and undo toast already exist.
3. **Fix the IBAN check wording** in `lib/dataset.ts:262`: "IBAN checksum OK · no IBAN on file to compare" as a grey skip, not a green "on file" pass.
4. **Rename failed checks** to say what's wrong ("Already paid on …" instead of "✗ Not paid before").
5. **Default the inbox sort to due date ascending** and show the sort arrow, so the order makes sense.
6. **Persist `dec`, `edits` and audit events to `localStorage`** in `dataset-store.ts` so a reload doesn't erase work.
7. **Make the sidebar model pill honest**: same source as the assistant's "no model connected".
8. **Label sample pages**: a "Sample data" tag on the Overview, Pay plan and Accuracy nav items.
9. **Overdue tag** under the due date in the inbox: `dueText()` already exists in `lib/format.ts`.
10. **Make "Already paid on …" a link** to the earlier payment or invoice in the Checks tab.
11. **Put a decision bar at the top** of the invoice right column (reuse the existing Answer card markup).
12. **Add `overflow-x-auto`** to the Accuracy "By source" card so the last column isn't clipped.
