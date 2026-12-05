# Oscar UI review: Reviewer B

**Score: 16 missing features · 34 UI criticisms** (each with an alternative). Screenshots are in `docs/ui-review/shots-b/`.

Method: I opened every sidebar page in Orca's browser at 1440×900 and 390×844 and clicked through real train and test invoices. I corrected a total, blocked an invoice, read the audit log afterwards, switched the data set, opened the assistant and went through every Settings section. I read `web/src` only to confirm that something is missing. I also checked claims against `src/data/generated/{train,test,db}.json`.

Who I judged for: Elsinore's AP clerk and finance lead, who decide at volume whether money leaves the company, and a hackathon judge. The challenge brief says *"a real production AP system needs high reliability, to be enforced with deterministic and verifiable processes."* Most of the findings below are places where the UI claims a control it does not enforce, or hides one it does.

---

## Top 5 (ranked by impact for the company)

### 1. Settings promises controls that the decision screen does not enforce
**Problem.** Settings › Approvals says *"Overrides always require a reason. Locked on: needed for a complete audit trail"* and *"Only an AP lead can pay a Don't pay invoice."* Settings › Decision rules sets a *confidence threshold 0.85* that sends fields to *Needs review*, plus PO and tampering checks. In practice:
- **Block & flag** and **Release anyway** act on one click and ask for no reason. My audit entry reads only `Blocked` (shots `16-after-block.png`, `17-audit-after.png`).
- No *Needs review* state exists anywhere outside Settings. `grep "Needs review"` finds it only in Settings copy and the mock pay-plan data. The inbox has *Pay / Don't pay / Model wrong* only.
- The invoice page runs 6 checks. None is the PO check or the tampering check that Settings lists (`09-invoice-checks.png`, `19-settings-decision_rules.png`, `20-settings-approvals.png`).
- Nothing in `src/lib/dataset.ts` reads a threshold or a rule toggle.

**Why it matters.** This is the worst failure for an AP product, because the UI asserts a control that does not exist. An auditor or a judge who finds it will stop trusting every other number. It also contradicts the challenge's "deterministic and verifiable" message.

**Alternative.**
- Make the overrides real. In `DatasetDetail.tsx` (the Answer card, around l.260–290), *Release anyway* and *Block instead* open a small inline form. It has a required reason select (`Vendor confirmed by phone`, `Known new supplier`, `Duplicate`, `Suspected fraud`, `Other…`) and a free-text field. The reason is written to the audit event.
  ```
  ┌ Release anyway? ─────────────────────────────┐
  │ This invoice failed: Vendor not in database  │
  │ Reason  [Known new supplier          ▾]      │
  │ Note    [Onboarding ticket #…           ]    │
  │ [Cancel]                [Release with reason]│
  └──────────────────────────────────────────────┘
  ```
- For everything Settings lists that does not run yet, either grey it out with a visible "Not wired in this prototype" tag, or remove it. Honesty scores better than mock depth.

### 2. A blacklisted vendor name shows a green "Not on the blacklist" tick
**Problem.** Test invoice `doc-06f217fb0498` is issued by **Perret Sàrl**. `db.json › blacklist` lists *Perret Sàrl* with reason `fake_invoice_campaign`. The invoice carries a different UID and IBAN, so the check reads *"✓ Not on the blacklist. Neither the UID nor the IBAN is listed."* The issue line says only *Unknown vendor* (`26-test-blacklisted-name.png`). In the test set, 5 vendor names match blacklist entries exactly (Perret Sàrl, Michiels Facility Services BV, Schouten CNC N.V., Moreau & Fils SNC, Rosenkranz & Güldenstern GmbH). The train demo invoice *"Auttomatisme Perret SA"* also sits next to a blacklisted *Perret*.

**Why it matters.** A clerk who sees "Unknown vendor" thinks "new supplier, I'll release anyway." A clerk who sees "Name matches a vendor on the fraud list" phones nobody and blocks. The same data produces opposite actions. A fake-invoice campaign that rotates UIDs and IBANs is exactly what the blacklist exists for.

**Alternative.** Extend the blacklist check in `src/lib/dataset.ts` with a normalised name match: casefold, strip legal forms (`SA|Sàrl|AG|GmbH|S.p.A.|BV`), then exact match or Levenshtein ≤ 2. Show the result as a third outcome, a warning:
```
⚠ Not on the blacklist by UID or IBAN
  But the name "Perret Sàrl" matches blacklist entry CHE-002.847.786
  (fake invoice campaign). Treat as suspected fraud.
```
Then make the issue column say **"Name on fraud list"** in red, ahead of "Unknown vendor".

### 3. Mock numbers sit next to real ones, and some contradict them
**Problem.**
- **Accuracy** reports *96.5% decision accuracy, 300 Pay / 100 Don't pay, Kaggle 0.94864* (`06-accuracy.png`). The real train data in the app has **168 Pay / 232 Don't pay** (Inbox tabs, `02-inbox.png`) and the model disagrees with the truth on **1 of 400** (the *Model wrong 1* tab). The real, better number is already in `train.json`, yet the page shows invented ones under a small "Mock evaluation data" chip.
- **Overview** (the landing page) and **Pay plan** show *Müller Elektro, CleanTeam Basel, Swisscom, DataForge…*. None of these vendors is among the 400 invoices or the 140 company vendors (`src/data/pay-plan.ts` says so in a comment).
- **Settings › Models & privacy** shows *Apertus 70B, Running, Healthy · last check 2 min ago*, and the sidebar shows a green *On-prem · Apertus 70B*. The assistant header says *"Scripted demo replies · no model connected"* (`13-assistant-answer.png`).
- *Average time per invoice 38 s* (Settings) disagrees with *1.2 s / 2.6 s / 2.1 s median* (Accuracy). *41'208 documents since 2017* (Retention) is invented.

**Why it matters.** For a judge, "evaluation procedure" is *"the most important metric"* in the brief, and the page meant to show it is fake while the real data sits one click away. For a buyer, three different "truths" about the same system destroy trust within a minute.

**Alternative.**
- Compute Accuracy from `train.json`: confusion matrix from `truthDisp` vs `modelDisp`, per-field exact match from `truth` vs `model`, both cheap. Keep the mock panels (threshold sweep, by-source, by-language) only where real data is missing, each with an inline "Illustrative" tag on that panel instead of one chip at the top.
- Drive the sidebar status pill from the same flag the assistant uses: `● Apertus connected` in green, or `○ Demo replies (no model)` in grey.
- Make the Overview a work overview built from the real inbox (see Overview, below). Keep the Pay plan's mock invoices, but label the page "Sample December plan", or derive the plan from real Pay invoices shifted into the planning window.

### 4. The mascot covers the decision and the primary button on every invoice
**Problem.** The fixed bottom-right "Oscar" sticker and its speech bubble sit on top of the **Answer** card. They cover the amount and due date (`08-invoice-pay.png`), the **Block & flag** button (`09-invoice-checks.png`) and *Reopen* (`16-after-block.png`). The sticker is also a photograph of a real, recognisable TV actor (`web/public/oscar-sticker.png`), next to a catchphrase-style line.

**Why it matters.** The most important pixels in the product are "Pay / Don't pay, CHF X, [button]", and they are obscured. Using a real person's likeness is a reputational and IP risk in a pitch to a Swiss enterprise buyer, and an easy point for a judge to take off.

**Alternative.**
- Replace the photo with an original illustrated mark (the existing stamp logo works) and drop the catchphrase.
- Move the launcher: put an "Ask Oscar ⌘K" button in the sidebar footer under the status pill, or in the page header. Or dock a 40px round button at bottom-right that never overlaps content, and give `<main>` `padding-bottom: 88px` so cards can scroll clear of it.
- On invoice pages, add "Ask about this invoice" as a link inside the Answer card.

### 5. A clerk cannot work through volume: no row selection, no keyboard flow, no review queue
**Problem.**
- `InboxScreen.tsx` already contains a bulk-release bar, a confirm dialog and a CSV export (`exportCsv`, l.~99–146). But no checkbox exists and `setSel` is only ever called with `{}`, so bulk release and export are **unreachable dead code**.
- No keyboard shortcuts on the invoice page. The only key handlers are ⌘K (assistant) and the demo tour.
- *Next* walks the whole list. There is no "next invoice that needs me".
- Inbox rows open the invoice and come back to the top of the list.

**Why it matters.** The brief's premise is "a large volume of vendor invoices." At 120 invoices a day (the Accuracy page's own figure), clicking 120 rows, scrolling to a button and coming back is the job the product was supposed to remove.

**Alternative.**
- Add a checkbox column to `InvoiceTable.tsx` with a header "select all in view". The existing bar then appears:
  ```
  ☑ 23 selected · CHF 184'220.40   [Release 23 payments]  [Export CSV]   Clear
  ```
- Invoice page keys: `J/K` next/previous, `A` approve/release, `B` block (opens the reason form), `E` edit the focused field, `?` shows a cheatsheet. Show the hints on the buttons (`Release payment  A`).
- A **"Review queue"** default tab that holds open invoices the model marked Don't pay, invoices with a failed check, and the model-vs-truth disagreements, sorted by due date. *Next* stays inside that queue, and the header reads "4 of 37 to review".

---

## Missing features

| # | Feature | Evidence it is missing | Why the company needs it | Proposed alternative | Effort |
|---|---|---|---|---|---|
| 1 | Override reason capture | Blocking `doc-5d410850c24f` asked nothing. The audit row has no reason (`17-audit-after.png`). Settings claims it is "Locked on". | Audit trail, SOX-style control, the "why" for the next clerk | Required reason form on Release anyway / Block instead, saved in the audit event (Top 5 #1) | S |
| 2 | Row selection → bulk release / bulk export | No checkboxes. `setSel` is never set to true in `InboxScreen.tsx`, so `exportCsv` and the bulk bar are unreachable | Volume. ERP handoff | Checkbox column + existing bar (Top 5 #5) | S |
| 3 | Needs-review state and per-field confidence | No field shows a confidence. No inbox tab or status for review. The 0.85 threshold in Settings changes nothing | The brief's pivot is "safe to pay automatically **or held for a human**" | Third decision `review`. Per-field confidence as a small bar next to each value (`Total 66'847.31 ▮▮▮▯ 0.81`). A low field gets a yellow outline on the page image | M |
| 4 | Fuzzy and blacklist name matching | Perret Sàrl case above (`26-…png`) | Catches fake-invoice campaigns that rotate UID/IBAN | Name-normalised blacklist match as a warning check (Top 5 #2) | S |
| 5 | "Name differs from vendor record" notice | `doc-cbc2b69c6550` prints *Almedia*, the record has *Almeida* (V-0084). The UI shows only "Vendor V-0084" with no comparison (`10-invoice-almedia.png`). The test set has 13 such cases, e.g. *Kronbogr Energie AG* vs *Kronborg*, CHF 96'008.93, Pay | Lookalike names are a classic fraud pattern. The clerk should at least see it | Info line (not a fail) in the vendor check: `Matched by UID. Name on invoice "Kronbogr Energie AG" ≠ record "Kronborg Energie AG"`, with the differing letters highlighted | S |
| 6 | Persistent audit log with actor | The log says *"lives in memory… reloading clears it."* No "who" column. No export | An audit log that disappears on reload is not an audit log | Persist to `localStorage` now (the backend later). Add a `By` column (`SK`). Add "Export CSV" in the log header | M |
| 7 | Undo or revert a correction | After correcting the total, only `was 131'664.32` is shown. There is no "revert" (`grep -i revert/undo` in `components/dataset`: none) | Typos in corrections change Pay/Don't pay. They must be reversible | A "↺ Restore read value" link next to `was …`, logged as its own audit event | S |
| 8 | Inbox filters beyond the tabs | Only the All/Pay/Don't pay tabs and free-text search. No filter by issue type, currency, amount band, status (released/blocked/open) or vendor known/unknown | "Show all duplicates this month", "everything over CHF 50k" | Filter chips row: `Issue ▾  Status ▾  Currency ▾  Amount ▾`. The Issue column becomes clickable to filter by that issue | M |
| 9 | Due-date urgency / overdue | Inbox shows absolute dates only. Today is 04.12.2026, so every invoice due in 2024–2026 is overdue, and nothing says so | Late fees and lost early-payment discounts drive AP priority | Relative chip under the date (`overdue 157 d` red, `in 3 d` amber). Default sort: overdue first | S |
| 10 | Approval routing / four-eyes | Settings › Approvals lists thresholds and roles. The invoice page has no "Send to AP lead", no pending-approval state, and releases CHF 480'859.50 (`Istituto Mendrisiotto`, test) in one click | Large-amount control is the first thing a finance lead asks about | Above the limit, the primary button becomes `Request approval from Lea M.` and the status becomes `Awaiting AP lead` | M |
| 11 | Real accuracy and evaluation | Accuracy is mock (Top 5 #3) | The judges' "most important metric" | Compute from `train.json`. Show the experiment history (baseline → v3) as a small table: run id, date, extraction %, decision BA, product score | M |
| 12 | A "why" from the model when it disagrees | `doc-5d410850c24f`: the model said Don't pay and all checks pass. Asked "Why did the model say don't pay?", the assistant only restated the verdict (`13-assistant-answer.png`) | A clerk can't learn to trust or distrust a model that never explains itself | Show the model's own reason string in the Answer card (`Model: "IBAN country LU ≠ vendor country CH"`) and pass it to the assistant | M |
| 13 | Intake / upload of a new invoice | No upload UI. `UploadDialog` is listed in `FRONTEND.md` but absent from `src` | A demo where a judge drops a phone photo in is the strongest live moment | An "Upload invoice" button in the inbox header → dialog → stream fields in → land on the invoice page | L |
| 14 | Mobile approve flow | `/approve` from `FRONTEND.md` does not exist. On 390px the inbox cuts off Amount, Issue and Decision, and the nav takes 240px (`27-mobile-inbox.png`). The invoice page puts the decision below 3 toolbars and the image (`28-mobile-invoice.png`) | AP leads approve large payments from a phone | Card list on narrow widths (`Vendor / CHF 45'461.22 / Don't pay · Unknown vendor`). Sticky bottom action bar on the invoice: `[Block] [Release]`. Hamburger nav | M |
| 15 | Vendor list filter for the blacklist | The header says *"20 on the blacklist"*, but the filters are only *All / With invoices* (`04-vendors.png`) | Maintaining the fraud list is a core AP-lead task | Add a `Blacklist 20` chip. Show blacklisted rows with a red tag and the reason (`fake invoice campaign`) | S |
| 16 | Onboarding / first-run explanation | The landing page is a December payment calendar. Nothing says what Oscar does, what the train/test switch means, or where to start | Judges and new clerks get 5 seconds | One dismissible banner on Overview: "400 invoices read · 232 held · 1 disagreement with the truth → Start reviewing" | S |

---

## Screen by screen

### Overview (`/overview`, `01-overview.png`)
- **First impression (5 s).** A clean calendar with dashed cards and "Week budget" bars. It reads like a treasury tool, not an invoice-triage tool. The header says *"Calendar 0 scheduled"* while 7 cards sit in it.
- **After understanding.** The cards are *suggestions* (the dashed legend). The vendors come from a mock list that matches nothing else in the app. The real work (400 invoices, 232 held) is invisible on the home page.
- **Criticisms → alternatives**
  1. The landing page doesn't answer "what needs me today?" → Make Overview a triage summary built from `useRows()`: four tiles `To review 37 · Held 232 · Released today 0 · Model disagreements 1`, then "Oldest open invoices" (5 rows), then the calendar *below*.
  2. "0 scheduled" next to 7 cards reads as a bug → `7 suggested · 0 scheduled`.
  3. Mock vendors on the home screen undermine trust (Top 5 #3) → Use real Pay invoices or label it "Sample".
  4. The sidebar avatar circle at bottom-left is an empty grey disc on this screen, while other screens show "SK" → Render initials consistently.

### Inbox (`/inbox`, `02-inbox.png`, `25-inbox-test.png`)
- **First impression.** Dense, legible, good use of red for issues. The badge "400" in the nav says "400 things to do", which is alarming and not true (most are decided).
- **After understanding.** "Issue" is the first failing check, "Decision" is the machine's (or truth's) call. *Model wrong* is a great idea but hidden as the fourth tab. Rows can't be selected.
- **Criticisms → alternatives**
  5. The nav badge counts *all* invoices → Badge = open invoices that need a human (Don't pay + failed checks, not yet blocked or released).
  6. No status column. Released/blocked/open is invisible in the list → Add a narrow status dot before the vendor (`● open ✓ released ⊘ blocked`) and a Status filter.
  7. The Issue column shows only one issue → Append `+2` when more checks fail, with the full list in a tooltip.
  8. Amounts in mixed currencies can't be compared → Show `≈ CHF` in muted text under EUR amounts (the pay plan already does this).
  9. Sortable only by due date and amount → Make Vendor and Issue sortable too, and show the active sort in the header.
  10. 400 rows render at once with no sense of position → A sticky table header and a footer `Showing 400 · 232 Don't pay · CHF 12.4 M`.
  11. The train/test switch lives in Settings, and the inbox only hints at it ("Change in Settings") → A segmented control `[Train 400 | Test 200]` right in the inbox header.

### Invoice detail (`/invoices/[id]`, `08`, `09`, `10`, `11`, `15`, `16`)
- **First impression.** Strong. The page image with yellow boxes on the read values plus the fields panel is the best screen in the product. The eye then lands on the mascot.
- **After understanding.** Clicking a field highlights it on the page (good). Corrections re-run the checks live and flip the decision with a "Re-checked after your correction" header (excellent, `15-corrected.png`). On the **train** set, the big verdict is the *truth*, and the model's call is one muted sentence below ("The model said Don't pay. That is wrong.", `11-invoice-model-wrong.png`). I understood this only on the third invoice. In production there is no truth, so the demo trains judges to read the wrong line.
- **Criticisms → alternatives**
  12. The mascot covers the Answer card (Top 5 #4).
  13. Truth and model are not visually distinguished on train → Two-column Answer card on train: `Model: Don't pay ✗ | Truth: Pay`, with the model column first and larger, since the model is what ships.
  14. "UID · check failed" in red on the field, but the failing *check* is "Vendor in company database". The UID itself is fine → Mark the field amber with the label "UID not found in vendor master", not "check failed".
  15. A tick on "IBAN is valid and on file" when the detail says *"No IBAN on file for this vendor to compare with"* → Use a neutral `–` state, "IBAN valid · nothing on file to compare", so a green tick never means "not checked".
  16. "Total follows from the subtotal (8.1%)" passes with no line-item or VAT-rate check → Show the arithmetic: `61'838.40 + 8.1 % VAT 5'008.91 = 66'847.31 ✓`.
  17. The Payment section sits below the fold inside a scrolling panel (`08-invoice-pay.png`, "Payment" cut off) → Put IBAN + Reference first in a "Pay to" block at the top of the fields panel. That is what fraud changes.
  18. The toolbar shows Standardized / Straightened / Photo plus zoom plus Previous/Next at equal weight. With the assistant open it wraps to 3 rows (`13-assistant-answer.png`) → Put Previous/Next in the page header next to "374 of 400", and the view and zoom controls in an overflow `⋯` menu.
  19. "374 of 400" shows the position in an unexplained order. On mobile with the test set active, a train invoice said "17 of 400" → "17 of 37 to review" (queue-scoped).
  20. "Block & flag" (red, full width) vs "Release anyway" (text link) is the right weighting, but nothing confirms either → Reason form (Top 5 #1). After blocking, the "Next invoice →" button is good. Keep it.
  21. No due-date urgency on the Answer card (`due 18.08.2024` with no "overdue") → `due 18.08.2024 · 838 days overdue`.

### Assistant (⌘K, `12`, `13`)
- **First impression.** A photo of a person in a speech-bubble popup ("Actually… let me check that.") on every screen. Jokey.
- **After understanding.** Good suggested prompts ("Should I pay this?", "Which checks fail?", "Where is the IBAN on the page?") and a "Sees: Invoice · …" context line, which is great for trust. But the replies are scripted, and the panel admits it in small orange text.
- **Criticisms → alternatives**
  22. "No model connected" contradicts the green "Apertus 70B" pill → Same source of truth (Top 5 #3).
  23. Asked "why", it restates the verdict → Answer from the check details and the model's reason string, citing each check (`Vendor ✓ V-0075 · IBAN ✓ … · so the model's Don't pay is unexplained by the checks`).
  24. The always-on bubble is noise on screens where it has nothing to say → Show the bubble once per session, then the icon only.

### Pay plan (`/pay-plan`, `03-payplan.png`)
- **First impression.** Polished: budget per week, a priority slider, reasoning toggles, reminders.
- **After understanding.** Built entirely on 12 mock invoices that never appear in the inbox. "Not in the plan" lists *DataForge, Garage Rossi, Alpenfrisch…*, none of which a judge can click through to an invoice.
- **Criticisms → alternatives**
  25. Disconnected from real data → Rows link to `/invoices/[id]`. Source the queue from released/Pay invoices.
  26. "Priority = 70% due date / 30% amount" is opaque → Show the formula in the "Show reasoning" disclosure: `0.7 × urgency (16 d → 0.62) + 0.3 × size (CHF 4'872 → 0.70) = 63`.
  27. A primary black button on every row ("Schedule in 2 weeks") makes 7 equal CTAs → Secondary buttons per row. "Schedule all 6" stays the single primary.

### Vendors (`/vendors`, `04-vendors.png`)
- **First impression.** A searchable master list with an empty right pane. Clear.
- **After understanding.** "Unknown vendors: 116 invoices from 97 names" is a useful grouping. The blacklist is mentioned but not browsable.
- **Criticisms → alternatives**
  28. No blacklist filter → missing feature #15.
  29. The empty right pane wastes half the screen on load → Preselect the first vendor, or show summary stats there (top vendors by spend, vendors with missing IBAN on file: of 140, most have `iban: null`).
  30. Many master records are mostly null (`name`, `iban` null in `db.json`), so "IBAN on file" checks rarely bite → Flag incomplete records with `Record incomplete: no IBAN on file` and an "Ask vendor for bank details" action.

### Audit log (`/audit`, `05`, `17`)
- **First impression.** An empty state with a good message and a CTA. After actions, a tidy timeline with filters.
- **After understanding.** It forgets everything on reload, has no actor, and carries no reasons.
- **Criticisms → alternatives**
  31. Ephemeral, anonymous, reason-less → missing features #1 and #6. Add a row layout `06:11:41 · SK · Blocked · "Suspected fraud: name on blacklist" · Syrdall Talent 2025-0001 ›`.
  32. The pipeline's own decisions are not logged ("Decided Don't pay by model v0.3 at 07:10") → Seed the log with one machine event per invoice, so human actions sit in context.

### Accuracy (`/accuracy`, `06-accuracy.png`)
- **First impression.** A rich, well-designed scorecard: confusion matrix, cost framing ("False-pay rate, the costly error"), threshold sweep. A judge would love it if it were real.
- **After understanding.** A "Mock evaluation data" chip at the top and a footer disclaimer. The numbers contradict the inbox (Top 5 #3). The "By source" table clips its last column ("Media… tin…") at 1440px.
- **Criticisms → alternatives**
  33. Mock while real data exists → compute it (missing feature #11).
  34. The table overflows → `overflow-x-auto` on the By-source card, or drop "OCR characters" into a tooltip.

### Settings (`/settings`, `07`, `19–24`)
- **First impression.** Thorough: 9 sections, roles matrix, Swiss retention law (OR 958f), pain.001 export. Feels enterprise-ready.
- **After understanding.** Apart from *Data set* and *Demo mode*, it is a façade. Rules, threshold, approvals, roles, integrations and retention do not change behaviour anywhere (Top 5 #1). The fake users (*Saif K., Nadia Bühler…*) and "Healthy · last check 2 min ago" are presented as fact.
- **Alternative.** Split it into **"Works now"** (Data set, Demo mode) and **"Roadmap (preview)"**, with the second group visibly disabled and a one-line note each. A judge rewards knowing what you left out ("Trade-offs and decision-making" is an explicit criterion).

---

## Quick wins (under an hour each)

1. **Move or shrink the mascot** so it never covers the Answer card: `main { padding-bottom: 96px }` plus a smaller launcher. Swap the actor photo for the stamp logo. (Top 5 #4)
2. **Status pill truth:** the sidebar pill reads the same "model connected" flag as the assistant header.
3. **Checkbox column** in `InvoiceTable.tsx` wired to the existing `setSel`, which unlocks the bulk-release bar and CSV export that already exist.
4. **Reason prompt** on Release anyway / Block instead: a `<select>` + note saved into the audit event.
5. **Blacklist name match** as a warning in the blacklist check (normalised exact name match is ~10 lines).
6. **Name ≠ record** info line on the vendor check.
7. **Overdue chip** under due dates in the inbox and the Answer card.
8. **Neutral "–" state** instead of a green tick when nothing was compared (IBAN with nothing on file).
9. **"Restore read value"** link next to `was …` on corrected fields.
10. **"7 suggested · 0 scheduled"** copy fix on the Overview calendar header.
11. **Blacklist chip** on the Vendors page.
12. **Disable or tag** unimplemented Settings sections as "Preview".
13. **Train/Test segmented control** in the inbox header.
14. **`overflow-x-auto`** on Accuracy › By source.

---

*Note on method:* in Orca's browser at an emulated 1440px viewport, real pointer clicks did not reach React handlers, so I drove the clicks through DOM `click()`. This comes from the viewport emulation and is not an app bug. Every interaction in this report was verified that way.
