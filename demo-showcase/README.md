# Demo showcase: To Pay, or Not to Pay

`index.html` is a single, offline file: a replica of the web app (`artificialy/web`) plus a guided demo.
Double-click it. No server, no build, no internet (fonts are embedded).

## Presenting

| Key | What it does |
|---|---|
| **D**, the **Guided demo** button (bottom right) or **Guided demo** in the sidebar | Start from beat 1 |
| **→** / **Space** · **←** | Next / previous beat |
| Chapter names in the bar | Jump to that chapter |
| **Esc** | End the demo (the app stays usable) |
| `index.html#demo=7` | Open beat 7 |

4 chapters, 7 beats, about a minute and a half of clicks. A cursor plays each click on the real screens; the spotlight and caption follow.

| # | Chapter | Beat |
|---|---|---|
| 1 | Inbox | Every invoice in one list; the Don't pay filter |
| 2 | Inbox | The small **Upload** button: 4 sample invoices read, extracted, checked and decided |
| 3 | Invoice | Open Bureau Lemaire SA: the original with OCR highlights |
| 4 | Invoice | Extracted fields linked to their source on the paper, then the JSON |
| 5 | Invoice | Checks → open the failed IBAN check (both IBANs side by side) → the IBAN on the paper turns red → Don't pay → red **Reject** → Rejected, stamped |
| 6 | Vendors | Flagged → Tipografia Ticino: FT 2026/118 caught as a duplicate |
| 7 | Pay plan | Weekly budget → priority queue → Show reasoning (Hotel Les Trois Rois) → Schedule → calendar → payment card → reminder |

Audit log and Accuracy are not in the demo but still open from the sidebar.

## Pay plan (new page, only in this file)

`#/pay-plan`, in the sidebar after Payment run. Source: `src/plan.js` + `src/plan.css`.

- **Budget:** a December budget and one budget per week (7–11, 14–18, 21–24, 28–31 Dec), all editable.
- **Only acceptable invoices:** the six with a Pay decision. The rest are listed under "Not in the plan".
  Decisions made in the replica count: confirm Garage Rossi and it joins the plan, reject one and it leaves.
- **Priority score** (0–100) = due-date urgency × weight + amount × (1 − weight). Urgency is 1 − days left / 30,
  and amount is relative to the largest one. The weight slider defaults to 70 / 30.
- **Pay day:** highest priority picks first. Each invoice gets the latest business day that is still on time
  (one business day before it's due) in a week with enough budget left, weekly and monthly. EUR is converted at 0.94.
  When nothing fits, the invoice is marked "Doesn't fit" with the shortfall and a **Raise** button.
- **Schedule in N weeks** fixes the day; scheduled payments keep their day and use their week's budget first. Also: Cancel, Schedule all.
- **Calendar** (December, Monday to Sunday, plus each week's budget): scheduled payments in black, suggestions dashed
  (they can be hidden), due dates in red, today and holidays marked. Click a payment to open its card: pick another day
  (only business days that are still on time, each labelled "fits the budget" or "over by …"), then **Move to …**,
  **Schedule …** or **Cancel payment**. You can also drag a payment to another day: valid days light up green.
  Moving a payment over a week's budget is allowed, with a warning.
- **Reminders** go out 1–3 business days before each pay day: "Cancel by …" for scheduled ones,
  "isn't scheduled yet" for suggestions.
- **Show reasoning** shows the planner's own steps for that invoice: acceptable?, deadline, score maths,
  each week checked with the budget left and the verdict, why this day, conclusion.

## Differences from the web app (only in this file)

- Upload is merged into the inbox: a small **Upload** button opens it as a dialog; the sidebar has no Upload item.
- Opening the failed "IBAN matches vendor record" check marks the IBAN on the paper, and its note, in red.
- "Block & flag" is **Reject** (red), "Block instead" is "Reject instead", "Blocked" is "Rejected".

Every other screen is the app's own rendered markup and CSS, so it looks the same.
What works when clicking freely: sidebar navigation, inbox filters and search, opening any invoice,
Checks / Extracted fields / JSON, Record / File, field highlights, zoom and the override dialog (Bureau Lemaire),
approve / reject / undo, Previous / Next, vendor filters, vendors and their tabs, audit filters and row details,
accuracy thresholds, settings sections.

## Rebuilding

`src/` holds what the page is made from: `snapshots/` (each screen state, captured from the running app),
`css/`, `fonts/`, `app.js` (the replica's runtime), `tour.js` + `tour.css` (the demo).
After editing, run `python src/build.py`. `node src/serve.cjs` serves it on http://127.0.0.1:8790 if needed.
