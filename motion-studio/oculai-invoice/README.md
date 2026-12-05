# OculAI: invoice to decision (20 s product film)

One invoice page, never cut. It lands on a desk, is read, judged and stamped, then morphs into its row and docks into
the Invoices dashboard. The picture is locked to an ElevenLabs voiceover, and the sound bed is synthesized in code.

## Deliverables (`out/`)

| File | What |
|---|---|
| `oculAI_invoice.mp4` | The film: 1920×1080, 60 fps, H.264 CRF 16 yuv420p BT.709, AAC 48 kHz, −14.3 LUFS integrated, −1.5 dBTP |
| `aocul_invoice.mp4` | The same file. The brief names the output both ways (`render.js` → `oculAI_invoice.mp4`, deliverables → `aocul_invoice.mp4`), so both are written |
| `voice/vo_01.mp3` … `vo_05.mp3` | The separate voice clips (also in `audio/`, with word alignments) |
| `poster.png` / `poster.jpg` | Poster frame (t = 13.9 s: checklist resolved, risk 52, "Don't pay" stamped) |
| `contact_sheet.jpg` | The six critique stills at 1, 4, 8, 12.5, 15.5 and 19 s (left to right, top to bottom) |
| `animatic.mp4` | The silent half-resolution animatic from the animatic gate |

Also: `style_guide.md` (palette, type, geometry, motion language), `critique/` (stills from both critique rounds, and
`compare_19s_vs_dashboard.png`: the 19 s frame above `refs/dashboard.png`).

## Re-render

Requirements: Node 22+, ffmpeg on the PATH, and Playwright's Chromium (resolved from `../node_modules`).

```sh
node voice.js      # only if the script or voice changed: generates changed lines, measures every clip
node fit.js        # places the clips, derives beats + word sync times, rewrites the TIMELINE block in index.html
node sound.js      # synthesizes the bed, mixes voice + ducked bed to -14 LUFS, prints the audio check
node render.js     # 1200 frames -> out/oculAI_invoice.mp4 and out/aocul_invoice.mp4 (about 70 s on 6 workers)
```

Useful variants:

- `node render.js --silent --scale 0.5`: a fast silent animatic.
- `node render.js --aspect 9x16` (or `1x1`): portrait or square output.
- `node tools/shoot.js --times 1,4,8 --out dir`: stills straight from the page.
- `node tools/pops.js out/oculAI_invoice.mp4`: flags frame-to-frame discontinuities.

Open `index.html?t=12.5` in a browser to see any frame; `window.seek(t)` paints the exact frame for any time.
`index.html?mode=dash` paints the dashboard at 2× for overlay checks against `refs/dashboard.png`.

## Change the invoice data

Everything on the invoice comes from `INVOICE` at the top of `index.html`: vendor, address, number, dates, bill-to,
line items, subtotal, VAT, the blank total, IBAN, the result (issue, risk 52 and the purple/blue bar segments).
Overdue days are computed against `refDate` (15.05.2026), which is the dashboard's own reference date.

- The other dashboard rows are in `ROWS`. Only vendors and values visible in `refs/dashboard.png` are used.
- The counters (399 → 400 and so on) are in `COUNTS`.
- Keep Swiss formatting (`1'480.00`, `DD.MM.YYYY`).
- Detection regions on the page are in `PF` if the layout of the invoice changes.

## Change the script or the voice

Edit `VOICE` (voice id, model, settings) and `LINES` (text and target start) in `voice.js`, then run the four
commands above.

- **Cache.** `voice.js` caches by a hash of model + voice + settings + text, so unchanged lines are never sent
  again. Each text is capped at 3 takes; `node voice.js --retake 3` forces a new take of line 3.
- **Sync.** `fit.js` holds the placement rules (clip start times, and beats derived from the clips) and exits
  non-zero if a rule breaks: beats more than 0.5 s from the brief, gaps under 0.3 s, or a tail under 1 s. If the new
  words differ, update the word keys in `fit.js` (`at('vo_03', 'missing')` and so on): the picture's events are
  keyed to them.
- **API key.** The key is read from `.env` (this folder or the parent) into memory only. It is never printed, logged
  or written to any file, and `.env` is in `.gitignore` (both here and in the parent folder). Do not commit `.env`.
  If the ElevenLabs call fails, `voice.js` stops with the API's error: there is no silent or placeholder fallback.

**Voice:** "River" (`SAz9YHcvj6GT2YYXdXww`), a stock ElevenLabs voice labelled calm, neutral, informative. Model
`eleven_multilingual_v2`, stability 0.62, similarity 0.75, style 0, speaker boost on, speed 0.97. Six API calls were
used in total: five lines, plus one regeneration of line 3 after it was shortened.

## Final audio check (from `node sound.js`)

```text
vo_01  0.300 - 1.889   arrive   gap 0.502 s  whole  "An invoice lands on your desk."
vo_02  2.391 - 6.491   read     gap 0.382 s  whole  "Oculai reads it: every field, every column, on your own hardware."
vo_03  6.873 - 11.841  judge    gap 0.309 s  whole  "Apertus checks it against the document. Vendor, fine. IBAN, fine. Total... missing."
vo_04  12.150 - 14.086 verdict  gap 1.214 s  whole  "Risk fifty-two. Don't pay."
vo_05  15.300 - 17.375 morph    tail 2.625 s whole  "One decision, filed where your team works."
sync "missing" vs red pulse   word 11.479  picture 11.479  |Δ| 0 ms
sync "Don't"   vs pill stamp  word 13.497  picture 13.497  |Δ| 0 ms
```

Beats: arrive 0 · read 2.30 · judge 6.70 · verdict 11.95 · morph 14.20 · dock 16.50 · end 20.0. Every beat is within
0.5 s of the brief. The bed is ducked 10 dB under each line, with an 80 ms attack and a 250 ms release.

## Critique loop

| Still | Round 1 (legibility / fidelity / continuity) | Round 2 |
|---|---|---|
| 1 s | 9 / 9 / 8 | 9 / 9 / 9 (landing reworked) |
| 4 s | 8 / 9 / 8 | 9 / 9 / 8 |
| 8 s | 9 / 9 / 8 | 9 / 9 / 8 |
| 12.5 s | 9 / 9 / 7: empty risk readout | 9 / 9 / 9 |
| 15.5 s | 7 / 7 / 8: travellers short of their columns, words colliding, heavy text shadows | 9 / 8 / 9 |
| 19 s | 9 / 9 / 9 | 9 / 9 / 9 |

**Fixed between rounds:**

1. Travellers ride the morphing shape: their targets are fractions of the strip's current width, so nothing floats
   outside the page while it becomes the row. Text-carrying springs are faster and critically damped.
2. The risk readout rises with the bar fill (at 0) and counts on "fifty-two".
3. The page collapses toward a line below its foot, so its content exits through the top edge instead of
   lingering in the strip.

**Earlier stills-gate fixes:**

- Morph springs over-damped so the strip never undershoots the row height.
- Stage label moved to the top-right.
- Arrival framing loosened.
- Leader lines meet the page edge.

**Polish passes:**

- **First 3 s.** The landing is now two phases: a heavy glide that is still travelling at touchdown (0.86 s, just
  ahead of "lands"), then a friction slide and rotational settle to rest. The paper is moving at frame 1.
- **Morph.**
  - Travellers ride the shape.
  - "Total missing" becomes "Missing total" as a deliberate crossing: "Total" leads and arcs over, "missing"
    passes underneath, and both first letters roll their case.
  - The column captions arc above the pill.
  - The page thumbnail peels off the page with the page's exact pose and detection boxes. Before, a full-size
    unrotated copy popped in at 6.9 s; `tools/pops.js` caught it.

The only remaining flagged discontinuity is at 13.52 s: the stamp impact, which is intended.

## Decisions made without asking (as instructed)

- **Brand "OculAI"** in the sidebar, as the brief and the voiceover say. The screenshot reads "Aocul AI".
- **Not reproduced from the screenshot.**
  - Browser chrome, the bookmarks bar, the status-bar URL and the dev-tools "N" badge: not product UI.
  - The "Ask Oscar" card: it carries a photograph of a real person.
  - The sidebar keeps its footer text and on-prem chip.
- **Dashboard viewport 1436 × 600** (the screenshot's is 652), so the view ends before the ninth row, whose values
  are not visible in the screenshot. In the 399 state nothing hidden in the screenshot (the second Telecom Bianchi
  row's invoice number) is ever shown.
- **Invented, fictional invoice details.** The brief fixes vendor, number, dates and the blank total; the rest is
  made up: the address, P.IVA, bill-to company (Rheinfeld Logistik AG, Basel), line items, VAT, and the vendor's
  generic logo. The IBAN is the standard documentation example, so "checksum valid" is true. The invoice currency is
  EUR, plausible for an Italian vendor; the dashboard row shows "No total".
- **Voice generated before the stills and animatic**, against the gate order, because the brief's sync rule requires
  measured audio before the picture is locked.
- **Line 3 shortened** to "Apertus checks it against the document. …" (dropped "Then"). With "Then" it ended at
  12.35 s, past the verdict even with beats shifted 0.5 s. That was the brief's last resort, and the only one that
  kept both sync points and 0.3 s gaps.
- **"Oculai"** is spelled that way in the voice script, as written in the brief, so the voice says it naturally.
- **Corner stage labels** follow the brief, which overrides the house rule against corner labels.
- **Built in `oculai-invoice/`** so the earlier project in `motion-studio/` is untouched.
- **Portrait (9:16) and square (1:1).** Scenes are written against `layout(W, H)` and render in both aspects, but
  only 16:9 is art-directed: the portrait and square framings are a first pass and need their own critique round
  before use.

## Files

| File | Role |
|---|---|
| `index.html` | The whole film: one file, no dependencies, canvas 2D, `window.seek(t)` |
| `voice.js` | ElevenLabs text-to-speech with a hash cache; writes `audio/vo_0N.mp3`, alignments and `vo_timings.json` |
| `fit.js` | Locks picture to voice; writes the TIMELINE block and `timeline.json` |
| `sound.js` | Seeded synthesized bed, ffmpeg ducking + two-pass loudnorm, the audio check |
| `render.js` | Parallel Playwright frame render + ffmpeg encode and mux |
| `tools/` | Static server, still shooter, font fitter, pop detector, contact-sheet helper |
| `fonts/` | IBM Plex Sans / Mono (SIL Open Font License) |
| `refs/` | The reference screenshots |
