<role>
You are a senior motion designer and creative coder. Build a 20-second product film
with voiceover for OculAI, an on-prem invoice-checking tool. Go all out on craft.
</role>

<references>
./refs/dashboard.png  - the real Invoices dashboard. Match it exactly: layout, type,
                        colors, column order (Vendor, Due date, Amount, Issue, Decision, Risk).
./refs/row.png        - the finished row panel the invoice must become.
Before writing code, study both and write style_guide.md: palette (sampled hex),
font (looks like IBM Plex Sans + Plex Mono for invoice numbers), spacing, pill and
risk-bar styling. Take the UI look from these. Do not invent a new brand.
</references>

<concept>
One shape, never cut. A single invoice page is the hero element from first frame to
last. It lands on a desk, is scanned, is judged, then morphs (size, radius, color,
content) into one table row and slots into the dashboard. No hard cuts; the camera
and the shape do all the transitions.
</concept>

<invoice_data>
Vendor: Telecom Bianchi S.p.A.   Invoice no: 00001
Due date: 29.04.2024 (Overdue 746d, ref date 15.05.2026)
Line items: 3-4 plausible telecom lines with amounts, but the TOTAL field is blank.
Result: Issue "Missing total" · Decision "Don't pay" · Risk 52
</invoice_data>

<beats>
0.0-2.5s   ARRIVE. Top-down view of a clean, light desk. A PDF invoice slides in from
           off-screen, rotates slightly, settles with a heavy spring and soft shadow.
           Hook in the first 2 seconds: the paper must already be moving at frame 1.
2.5-6.5s   STAGE 1 - READ. Label: "OCR + fine-tuned Apertus 8B". A scan line sweeps
           down the page. Behind it, bounding boxes snap onto text blocks and the
           line-item table splits into detected columns (thin column guides draw in).
           Extracted fields fly out to a side list as key: value chips
           (vendor, invoice no, due date, IBAN, line items, total: empty).
6.5-11.5s  STAGE 2 - JUDGE. Label: "Apertus 8B · document + extracted text". The
           chips and a thumbnail of the page both feed into one model node. A checklist
           resolves one by one, each pointing back at the region of the invoice it
           refers to:
             ✓ Vendor recognised
             ✓ IBAN present, checksum valid
             ! Due date 29.04.2024 - overdue 746d
             ✗ Total missing  (the blank total field pulses red on the page)
           Passing checks are neutral grey-green, failing ones the dashboard's red.
11.5-14s   VERDICT. A risk bar fills and the number counts up to 52 (same bar style
           as row.png: grey track, purple + blue segments). Then the decision pill
           stamps in: "⊘ Don't pay", red outline, tiny overshoot.
14-17s     MORPH. The invoice page compresses into the row panel from row.png: the
           page flattens to a wide white strip, vendor name and number slide to the
           left, due date + "Overdue 746d", "No total", "Missing total", the pill and
           the risk bar + 52 each travel from where they appeared to their final
           column. Nothing fades out and back in; every element moves continuously.
17-20s     DOCK. Camera pulls back; the desk becomes the dashboard from
           dashboard.png. The row slides into the top of the "Overdue" list, the rows
           below shift down one slot, the Invoices counter ticks 399 → 400.
           Hold the final frame for 1 second.
</beats>

<voiceover>
Generate the narration with ElevenLabs. The key is ELEVENLABS_API_KEY in .env.
Voice: calm, confident, unhurried, neutral English; pick a fitting stock voice from
the account's voice list and record the voice id in the README.

Script (one audio file per line, target start time in brackets):
  [0.3s]  An invoice lands on your desk.
  [2.8s]  Oculai reads it: every field, every column, on your own hardware.
  [6.8s]  Then Apertus checks it against the document. Vendor, fine. IBAN, fine.
          Total... missing.
  [11.8s] Risk fifty-two. Don't pay.
  [15.0s] One decision, filed where your team works.

Sync rules:
- Generate audio first, measure each clip with ffprobe, then lock picture to voice:
  "Total... missing" must land on the red pulse, "Don't pay" on the pill stamp.
- If a line overruns its beat, first shift beat boundaries by up to 0.5s; only if
  that fails, shorten the line. Total runtime may stretch to 22s at most.
- Leave at least 0.3s of silence between lines and 1s of clean tail at the end.
</voiceover>

<build_rules>
- One index.html, zero dependencies, canvas or DOM. Expose window.seek(t) that paints
  the exact frame for any t in seconds. No timers, no CSS animations, no Math.random
  without a fixed seed.
- render.js: Playwright calls seek(t) frame by frame at 1920x1080, 60 fps, pipes
  frames to ffmpeg, outputs out/oculAI_invoice.mp4.
- All motion uses closed-form springs (pure functions of time). Heavy spring for the
  paper landing and the morph, snappy for chips, pills and checkmarks, no overshoot
  on text. Any value with more than one target sums one spring per target change.
- Write scenes against a layout function so 9:16 and 1:1 can be rendered later.
- voice.js: reads the key from .env, calls the ElevenLabs text-to-speech API (check
  the current API docs for endpoint and model), saves audio/vo_01.mp3 ... vo_05.mp3
  and a vo_timings.json with measured durations. Cache by script hash: never
  regenerate a line whose text and voice are unchanged. Spend credits economically.
- Never print, log, hard-code or commit the API key. Add .env to .gitignore.
- Synthesize a subtle sound bed in code on the same timeline: paper slide, scan
  hum, soft ticks per check, a low thud on the "Don't pay" stamp, a click on dock.
- Mix with ffmpeg: voice on top, sound bed ducked about 10 dB under every spoken
  line, overall loudness normalised, then mux into the MP4.
</build_rules>

<gotchas>
- No centered-text-on-gradient, no everything-fades-in. Elements move, they don't fade.
- All text must be real and legible at 1080p; no lorem ipsum, no garbled glyphs.
- Swiss number formatting as in the dashboard (CHF 1'485.29, dates DD.MM.YYYY).
- Other dashboard rows use the vendors and values visible in dashboard.png.
- Stage labels stay small and in a corner; the invoice is always the largest thing
  on screen until the dock.
- The voice says what the picture shows at that moment, never ahead of it or behind.
- If the ElevenLabs call fails, stop and report the error; do not ship a silent or
  placeholder voice track.
</gotchas>

<critique_loop>
After the first render, extract stills at 1, 4, 8, 12.5, 15.5 and 19s with ffmpeg and
look at them. Score each 1-10 for legibility, fidelity to the reference screenshots,
and motion continuity. Write the 3 worst problems, fix, re-render. Repeat until every
still scores 8+. Compare the 19s still side by side with dashboard.png before stopping.
Also check audio: print the final timeline of voice clips against beat times, confirm
no two clips overlap, no clip is cut off, and both sync points are within 100 ms.
</critique_loop>

<deliverables>
out/aocul_invoice.mp4 (with voice and sound bed), the separate voice clips, a poster
frame, a contact sheet of the 6 stills, style_guide.md, and a short README on how to
re-render, change the invoice data, or change the script or voice.
</deliverables>