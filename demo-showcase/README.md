# Demo showcase: Oculai

`index.html` is a single, offline file: a replica of the web app (`artificialy/web`, current UI) plus a text-free
demo animation (a cursor and click ripples, no highlight). Double-click it. No server, no build, no internet
(fonts and invoice images are embedded).

The previous version, built from the old UI, is kept as `archive/index-2026-12-05-old-ui.html`, with its sources in
`archive/src-old-ui/`.

## Presenting

| Key | What it does |
|---|---|
| **D** | Start the demo (there is no on-screen button). It plays through all the beats on its own. After **Esc**, D picks up at the beat it stopped on; once the demo has run to the end, D starts from beat 1 |
| **→** / **Space** · **←** | Skip to the next / previous beat |
| **Esc** | End the demo (the app stays usable) |
| `index.html#demo=6` | Open beat 6 |

9 beats, about a minute and a half. No captions, no control bar. Moving to another page, the cursor clicks it in the sidebar.

| # | Screen | Beat |
|---|---|---|
| 1 | Inbox | Sidebar → Inbox, then a quick scroll down the list and back |
| 2 | Invoice | Search "Auttomatisme", open it: the app's opening animation runs on its own from the photo to the straightened page (values light up) to the standardized sheet (each value flies to its place) |
| 3 | Invoice | Open the Risk card; the cursor points at the model's confidence part (OCR extraction, LLM reasoning) |
| 4 | Invoice | Extracted fields: select the UID, the one a check failed on |
| 5 | Invoice | **Ask Oscar** (sidebar): "Should I pay this?" → Oscar thinks, then answers Don't pay (the UID is not in the vendor database). Then "Where is the IBAN on the page?" is typed → Oscar selects the IBAN on the page and in the field list |
| 6 | Invoice | Checks against the company database → the answer (Don't pay) → **Block & flag** → Blocked |
| 7 | Overview | Sidebar → Overview: press and hold a Pay invoice on the calendar, drag it (the days it can go to turn green) and drop it on its pay day |
| 8 | Vendors | Sidebar → Vendors, a vendor record → its past payments |
| 9 | Pay plan | Sidebar → Pay plan (pay only what's due): **Pay this week** and its total, **Can wait** (the cash that stays in the account), then **Schedule** on one of this week's |

## What works when clicking freely

Sidebar navigation; inbox views, Group by vendor and search; the 24 captured invoices (the top of the inbox, the
ones on the Overview calendar and the demo invoice) with Standardized / Straightened (or Original) / Photo and
Extracted fields / Checks, Previous / Next between them; on the demo invoice, the opening animation (photo to standardized), Ask Oscar (⌘K / Ctrl+K) with its two captured questions ("Should I pay this?" and "Where is the IBAN on the page?", as chips or typed), New chat and close, the Risk card, the UID highlight, Block & flag,
Release anyway and Reopen (the Audit log follows); vendor filters, the first 14 vendors and their tabs; every Settings section (Payment details, Decision rules, Approvals, Data set, Vendor data source, Language, Users & roles, Integrations). Links to invoices that were not captured blink and stay put. Zoom, corrections, dragging on the calendar (only the demo does it),
the calendar's month arrows and Oscar on any page but the demo invoice do nothing here.

Settings has no Demo mode section in this file. The sidebar's EN · DE · FR switch is there, but only the English
screens are captured: DE and FR blink and stay put. The Pay plan is the "pay only what's due" version (branch `pay-what-is-due`): Pay this week, Can wait,
reminders, not in the plan. Schedule, Cancel, Schedule all and a reminder's Schedule now work one at a time.

## Rebuilding

`src/` holds what the page is made from: `capture/` (each screen's rendered `<main>`, the shell, CSS and fonts,
captured from the running web app at 1440×860), `app.js` (the replica's runtime), `tour.js` + `tour.css` (the demo).
Invoice images are read from `../cache/web-pages/` and re-encoded smaller. After editing, run `python src/build.py`
(needs Pillow).

To re-capture after the web app changes, run it (`pnpm dev` in `web/`), then save each state's visible `<main>`
`outerHTML` to `src/capture/screens/<name>.html` with the names `app.js` expects (`inbox_all`, `inv_<id>_<view>_<panel>`,
`vendor_<i>`, `settings_<section>`, …).
