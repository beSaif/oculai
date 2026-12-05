# Demo showcase: Oculai

`index.html` is a single, offline file: a replica of the web app (`artificialy/web`, current UI) plus a text-free
demo animation (a cursor, click ripples and a spotlight). Double-click it. No server, no build, no internet
(fonts and invoice images are embedded).

The previous version, built from the old UI, is kept as `archive/index-2026-12-05-old-ui.html`, with its sources in
`archive/src-old-ui/`.

## Presenting

| Key | What it does |
|---|---|
| **D** | Start the demo (there is no on-screen button). After **Esc**, D picks up at the beat it stopped on; once the demo has run to the end, D starts from beat 1 |
| **→** / **Space** · **←** | Next / previous beat |
| **Esc** | End the demo (the app stays usable) |
| `index.html#demo=6` | Open beat 6 |

8 beats, about a minute. No captions, no control bar. Moving to another page, the cursor clicks it in the sidebar.

| # | Screen | Beat |
|---|---|---|
| 1 | Overview | Press and hold a Pay invoice on the calendar, drag it (the days it can go to turn green) and drop it on its pay day |
| 2 | Inbox | Sidebar → Inbox, then a quick scroll down the list and back |
| 3 | Invoice | Search "Auttomatisme", open it: the app's opening animation runs on its own from the photo to the straightened page (values light up) to the standardized sheet (each value flies to its place) |
| 4 | Invoice | Open the Risk card and highlight the model's confidence part (OCR extraction, LLM reasoning) |
| 5 | Invoice | Extracted fields: select the UID, the one a check failed on |
| 6 | Invoice | Checks against the company database → the answer (Don't pay) → **Block & flag** → Blocked |
| 7 | Vendors | Sidebar → Vendors, a vendor record → its past payments |
| 8 | Pay plan | Sidebar → Pay plan: the budget, the priority queue, one invoice's reasoning opened, **Schedule** on it, the suggested pay days in soft green, then the reminders |

## What works when clicking freely

Sidebar navigation; inbox views, Group by vendor and search; the 24 captured invoices (the top of the inbox, the
ones on the Overview calendar and the demo invoice) with Standardized / Straightened (or Original) / Photo and
Extracted fields / Checks, Previous / Next between them; on the demo invoice, the opening animation (photo to standardized), the Risk card, the UID highlight, Block & flag,
Release anyway and Reopen (the Audit log follows); vendor filters, the first 14 vendors and their tabs; every
Settings section. Links to invoices that were not captured blink and stay put. Zoom, corrections, Schedule, dragging on the calendar (only the demo does it),
the calendar's month arrows and Ask Oscar do nothing here.

Settings has no Demo mode section in this file. The sidebar's EN · DE · FR switch is there, but only the English
screens are captured: DE and FR blink and stay put. The Pay plan is main's version (priority queue, suggested pay days, reasoning, Schedule, reminders, not in the
plan) without the weekly budgets: no week boxes, bars or legend. Show reasoning, Schedule, Cancel, Schedule all and a
reminder's Schedule now work one at a time.

## Rebuilding

`src/` holds what the page is made from: `capture/` (each screen's rendered `<main>`, the shell, CSS and fonts,
captured from the running web app at 1440×860), `app.js` (the replica's runtime), `tour.js` + `tour.css` (the demo).
Invoice images are read from `../cache/web-pages/` and re-encoded smaller. After editing, run `python src/build.py`
(needs Pillow).

To re-capture after the web app changes, run it (`pnpm dev` in `web/`), then save each state's visible `<main>`
`outerHTML` to `src/capture/screens/<name>.html` with the names `app.js` expects (`inbox_all`, `inv_<id>_<view>_<panel>`,
`vendor_<i>`, `settings_<section>`, …).
