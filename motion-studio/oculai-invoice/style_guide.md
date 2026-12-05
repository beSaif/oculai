# OculAI invoice film: style guide

Everything here was sampled from `refs/dashboard.png` (2872×1480, a 2× device-pixel screenshot) and `refs/row.png`.
Sizes are CSS pixels (screenshot px ÷ 2). In the film they are also the world unit `u`: the dashboard is rebuilt
1:1 in world space, and the camera decides how big a `u` is on screen.

The browser chrome, bookmarks bar, status-bar URL, the dev-tools "N" badge and the "Ask Oscar" card (it carries a
photograph of a real person) are not part of the product UI and are not reproduced.

## Palette (sampled hex)

| Role | Hex | Where |
|---|---|---|
| Ink (primary text, active pills) | `#171717` | titles, vendor names, dates, active tab counter, "All bills" chip |
| Secondary text | `#525252` | column headers, invoice numbers, "No total", "All checks pass", tab labels |
| Tertiary text | `#737373` | sidebar "Workspace", footnote |
| Search placeholder | `#8f8f8f` | "Search vendor, number or amount" |
| App background | `#fafafa` | main area behind the card, table header row |
| Surface | `#ffffff` | sidebar, card, rows |
| Filter bar | `#fcfcfc` | "Priority:" strip |
| Border | `#e7e7e7` | card outline, section dividers, sidebar edge |
| Row divider | `#f1f1f1` | between table rows |
| Control border | `#d4d4d4` | chips, "Group by vendor", search field |
| Neutral chip fill | `#f4f4f5` | tab counters, sidebar active item (border `#e7e7e8`) |
| Danger text | `#a53224` | "Overdue 746d", "Missing total", "Don't pay", group header |
| Danger, soft | `#b7584d` | "· pinned, most days late first" |
| Risk number | `#8e3b1f` | 52, 78, 85 ... |
| Overdue group fill / border | `#fcf4f3` / `#f7d4d3` | "Overdue · 360" band |
| Don't-pay pill fill / border | `#fcf3f2` / `#f6cfcb` | decision pill |
| Pay pill fill / border / text | `#f2fdf5` / `#c7f5d3` / `#2f6f3e` | decision pill |
| Risk track | `#ededed` | 62×7 u, fully rounded |
| Risk, purple segment | `#743ee4` | grows left from the centre divider |
| Risk, blue segment | `#2d679c` | grows right from the centre divider |
| On-prem dot | `#3fae5a` | sidebar status chip |

Film-only additions are kept to the same family: the desk is a warm light grey (`#e8e6e1` → `#f1efea` under the
key light). Detection boxes and the scan line use the risk-bar blue `#2d679c`, the model node uses the risk-bar purple
`#743ee4`, and passing checks use a neutral grey-green `#5d7a68`. Failing checks use the dashboard's danger red.

## Type

- **IBM Plex Sans** (variable, 400–600) for all UI text. **IBM Plex Mono** for invoice numbers and IBANs.
- Sizes below were fitted by matching canvas ink widths to the screenshot's ink widths (`tools/fitfont.js`), not by
  eye; cap-height guesses came out 1–2 px too large and were discarded.
- Page title "Invoices": 28 / 500, ink. Subtitle: 13 / 400, `#525252`, with "Change in Settings" in ink.
- Tabs: 14 / 500. The active tab is in ink with a 2 u ink underline; the rest are `#525252`. Counters: 12.5 / 500 in
  a 19 u pill, radius 6 (`#171717` with white text when active, otherwise `#f4f4f5`).
- Filter chips: 12 / 500, height 26, radius 6, border `#d4d4d4`; counters 11 / 500 in a `#f4f4f5` inset pill.
- Table header: 13 / 500, `#525252`, with sort arrows. The sorted column ("Risk") is in ink.
- Group header: 12 / 600 danger + 12 / 400 danger-soft.
- Row: vendor 14 / 500 ink; number Plex Mono 12 / 400 `#525252`; due date 14 / 500 ink; "Overdue Nd" 12 / 500
  danger. Amount: currency 14 / 400 `#525252` + value 14 / 600 ink; "No total" 14 / 400 `#525252`; "High amount"
  11 / 500 danger. Issue: 13 / 500 danger, or 13 / 400 `#525252` for "All checks pass". Pill text 13 / 500. Risk
  number 13.5 / 600 `#8e3b1f`.
- Sidebar: nav 14 / 400 (500 for the active item), "Workspace" 12, brand 15 / 600, footnote 12, on-prem chip 12.
- Swiss formatting everywhere: `CHF 1'485.29`, `EUR 390'905.82`, dates `DD.MM.YYYY`.

## Spacing and geometry (CSS px)

- Window 1436 × 600 in the film (the screenshot's viewport is 652; 600 ends the view before the ninth row, whose
  values are not visible in the screenshot). Sidebar 0–231 with a 1 px `#e7e7e7` right edge.
- Card x 264–1393, top y 100, radius 8, 1 px `#e7e7e7`. Bands: tabs 100–149 · filter bar 150–195 ·
  table header 196–229 · group header 229–261 · rows from 261.5 at a 52 u pitch.
- Columns (left edge of text): vendor 281 · due date 536 · amount right-aligned to 807.5 · issue 852 ·
  decision 1088 · risk bar 1278–1340 (divider at 1309) · risk number right-aligned to 1376.
- Row text: line one baseline at row top + 23, line two at row top + 41; single-line cells are centred.
- Decision pill: 24 u tall, radius 7, 1 px border, 14 u Lucide icon (`ban` / `check`, stroke 2 in a 24 grid) +
  8 u gap + label, 12 u side padding.

## Pills and risk bars

- **Don't pay**: `⊘` (Lucide `ban`) + "Don’t pay" (typographic apostrophe), danger text, fill `#fcf3f2`, border
  `#f6cfcb`.
- **Pay**: Lucide `check` + "Pay", green text, fill `#f2fdf5`, border `#c7f5d3`.
- **Risk bar**: track 62 × 7, radius 3.5. A dark 1 u divider marks the centre. Purple extends left of the centre
  and blue extends right, each with round outer ends. Segment lengths are read from the screenshot row by row
  (Telecom Bianchi 52: purple 6 u, blue 17.5 u).

## Icons

Lucide outlines, stroke 2 in a 24 grid, drawn at 18 u in the sidebar: inbox, layout-dashboard, calendar-range,
warehouse, file-text, sliders-vertical. The search icon is 16 u and the sort arrows 12 u. The brand mark
is a Lucide `stamp` in white on a 28 u `#171717` rounded square.

## Film-only elements

- **Invoice page**: 620 × 877 u, warm paper `#fffdf9`, IBM Plex type at invoice scale. Detection boxes are 1 u
  risk-blue outlines (1.6 u when a check points at them) with 2.2 u corner ticks and Plex Mono 11 / 500 tags; the line-item table splits into four columns with
  dashed guides.
- **Side UI** (field chips, model node, checklist) is drawn 1.25× the dashboard scale so it stays legible on a phone.
  Chips are white, radius 8, `key:` in Plex Mono `#737373` + value in ink. The model node is a white card with a
  purple `#743ee4` mark. Checklist items are white rows; pass = grey-green `#5d7a68`, warning and fail = danger red.
- **Stage label**: a small screen-space pill in the top-right corner (number, stage in Plex Mono caps, description),
  never motion-blurred.
- **Light**: one key light from the upper left (`LIGHT = [0.36, 0.62]`). Every lifted object casts a two-layer soft
  shadow whose offset and blur grow with its height; slow window-mullion shadows drift across the desk.

## Motion language (film)

- Closed-form springs only: `springStep(t, ω, ζ)`; every value with more than one target sums one spring per change.
- **Heavy**: paper glide ω 3.5 ζ 0.9, then a friction slide ω 6.5 ζ 1 summed at touchdown; rotation ω 4.2 ζ 0.5.
  Morph: height ω 4.6 ζ 0.92, width ω 4.8 ζ 0.86 (starts 0.16 s later), centre ω 4.6 ζ 1.
- **Snappy**: chips and checkmarks ω 22 ζ 0.62; the decision pill ω 24 ζ 0.68 (a tiny overshoot on the stamp).
- **Text never overshoots**: anything carrying text that moves uses ζ = 1 (travellers ω 6.6, the word swap ω 8.5).
- **Camera**: a top-down pinhole (height = 1800 / zoom), so lifted objects show parallax; framings are springs on
  centre, log-zoom and roll, with a slow seeded drift that stops at the dock and small jolts on impacts.
- **Motion blur**: a 180° shutter at 60 fps, up to 28 sub-frames, only where something moves more than 2 px.
- Nothing fades in. Elements slide, draw on, roll (counters, case changes) or emerge from another element.
