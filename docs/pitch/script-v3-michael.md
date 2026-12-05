# Pitch script, v3 "Michael's first week" (cut to 5 minutes)

Target: **4:30 spoken**, leaving 30 s of buffer for laughs, a slow demo load or a clicker hiccup.
**10 slides**, the challenge's limit for the PDF deck.

| # | Slide | Time | Who |
|---|---|---|---|
| 1 | Monday 08:57, the inbox (title on it) | 0:25 | Story |
| 2 | Monday 14:30, every invoice is a puzzle | 0:25 | Story |
| 3 | Wednesday 10:14, Oscar has a link + the pipeline | 0:30 | Story |
| 4 | Live demo | 1:45 | Saif |
| 5 | Apertus reads, code decides | 0:25 | Back end |
| 6 | How we got from 0.41 to 0.997 | 0:30 | Back end |
| 7 | Security, cost, speed (real numbers) | 0:20 | Back end |
| 8 | Friday 16:30, home early | 0:15 | Story |
| 9 | Thank you + stamps | 0:05 | Story |
| | **Total** | **4:40** | |

Cut from v3: the separate cover, Tuesday 22:40, Thursday 09:00 (the demo shows it), Thursday 16:00 "doubts",
the chart slide, and the "every finance team has a Michael" journey slide (its line moves to slide 8).

---

## 1. Monday 08:57 · 0:25

> This is Michael. Monday morning, the person who ran accounts payable quit, and Michael now owns it.
> 600 invoices. German, French, Italian, English. Clean PDFs, scans, and photos taken on someone's desk.
> The payment run is Friday. And nobody wrote down which invoices you're *not* supposed to pay.

## 2. Monday 14:30 · 0:25

> Every one of them is a little puzzle. Which number is the total? Didn't we already pay this one?
> Is this the IBAN we have on file? Is this vendor on a blacklist? Subtotal plus VAT doesn't equal the total, do I pay it?
> Get one wrong and the money is gone. By Tuesday night he has done 41 of 600.

*(The "41 of 600" line replaces the whole Tuesday slide.)*

## 3. Wednesday 10:14 · 0:30

> On Wednesday, Oscar from accounting sends him a link.
> He drops in the whole folder. It **reads** every invoice, OCR in any of the four languages.
> Apertus **extracts** the fields exactly as printed, typos included.
> Plain code **checks** them against the company's own records: blacklist, IBAN on file, duplicates, totals.
> And it **decides**: pay, or don't pay, with the reason written next to it.
> Let me show you what Michael saw.

## 4. Live demo · 1:45 · Saif

Five clicks. Pick the invoices beforehand and keep them open in tabs.

1. **Inbox** (0:15). "Every invoice already has a verdict. Green ones are safe to pay. Michael only has to look at the red ones."
2. **A phone-photo invoice → original → fields** (0:30). "A photo at an angle. Click any field and it shows where on the paper it was read. If a field isn't printed, it stays blank. Nothing is guessed."
3. **Checks on the changed-IBAN invoice** (0:30). "Here's why this one is blocked: the IBAN isn't the one we have for this vendor. One red check, and you can see exactly which."
4. **Pay / not pay stamp + audit log** (0:15). "Nothing gets paid until Michael stamps it, and every decision lands in the audit log."
5. **⌘K, ask Oscar "why did we block this one?"** (0:15). "And if he's unsure, he asks."

> Hand-over line: "So how do we know it's right?"

## 5. Apertus reads, code decides · 0:25 · Back end

> The model never decides whether money moves. OCR turns the pages into text. A fine-tuned Apertus 8B copies out the fields.
> Then deterministic rules check them against the database: the blacklist, 140 known vendors and their IBANs, 632 invoices already paid.
> Every refusal has a reason a person can check, and running it twice gives the same answer.

## 6. How we got there · 0:30 · Back end

> Our first baseline scored **0.41**. *(one beat)*
> We held out 82 invoices, half of them from vendors the model never saw, and measured every change against them.
> Fine-tuning plus the database guards took us to **0.997** on that held-out set.
> On Kaggle's public leaderboard we're at **0.949**, currently **#1**.

*(Check the rank right before going on stage.)*

## 7. Security, cost, speed · 0:20 · Back end

> Remember Michael's doubts? Security: zero invoices leave the building, everything runs on Apertus on-prem.
> Reading: 99.8 % of fields come out word for word. Cost: OCR for all 600 invoices ran in under six minutes for 54 cents of CPU.

## 8. Friday 16:30 · 0:15

> Friday, the payment run went out before lunch, and Michael went home early.
> He doesn't process invoices any more. He reviews decisions.
> Every finance team has a Michael. Let's give him his evenings back.

## 9. Thank you · 0:05

> Thank you. Judges, you can stamp your verdict.

---

## Fixes to make in the deck before this script works

- **Slides 5 to 7 still show mock numbers.** Replace `CONFIG.bench` with the real ones above and set `mock: false`. The mock values contradict the real ones: they put OCR on a GPU, but the measured OCR ran on CPU.
- **Fill in the Apertus extraction time per invoice** (GPU). It's the one speed number we don't have measured yet. Without it, drop "speed" from slide 7 rather than show a placeholder.
- **Use 600 invoices, not 614.** The dataset is 400 train + 200 test.
- **"23 checks" and "11 fields"** on the pipeline slide: confirm them against the code, or say "every field" and "checks against the records".
- **Company name:** the deck says Dunder Mifflin, the demo shows Elsinore Research AG, and the assistant prompt says Basler Werkstoffe AG. One line fixes it: "Michael got transferred to Elsinore's Basel office."
- **The demo slide is an iframe.** It renders blank in the PDF export, so add a screenshot fallback for the submitted deck.
