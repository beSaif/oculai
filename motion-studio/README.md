# Oculai: "400 invoices" (30 s animated mockumentary)

A receptionist tries to hand off 400 invoices that each need a pay / don't-pay decision. The director is "too busy".
Accounts payable accepts, dying inside. We zoom into his eye and land on the product, which has already decided all 400.

**Deliverables:** `final.mp4` (H.264 High, 1920×1080, 30 fps, yuv420p BT.709, CRF 16 · AAC 48 kHz stereo, −14 LUFS,
−1.5 dBTP · exactly 30.000 s / 900 frames) · `poster.jpg` · `contact_sheet.jpg` · `STORYBOARD.md`.

## Render

```sh
npm install && npx playwright install chromium   # once
node render.mjs                                  # -> final.mp4 (≈2 min on 8 cores)
```

Full rebuild, in order. Every step is cached and idempotent:

```sh
node scripts/tts.mjs        # ElevenLabs voice lines: cached in audio/voice/, never regenerated unless lines.json changes
node scripts/envelope.mjs   # trim takes, per-frame lip-sync envelopes -> audio/env/voices.json
node scripts/fit.mjs        # fit the beat sheet to the measured lines -> timeline.json
node scripts/audio.mjs      # synthesise all SFX, place voices, duck room tone, loudnorm -> audio/mix.wav
node render.mjs             # picture, one encode per scene, concat, mux -> final.mp4
node stills.mjs             # critique stills + contact sheet -> critique/latest/
```

Useful flags: `node render.mjs --scale 0.25 --out build/animatic.mp4` (quarter-res animatic) ·
`--scenes s5_milo,s6_pushin` (re-encode only those scenes, then re-concat) · `node scripts/motion-check.mjs final.mp4`
(flags any stretch longer than 1.5 s where nothing changes).

`ELEVENLABS_API_KEY` is read from `.env` into memory only. It is never printed, logged or written to disk. The key needs
*Text to Speech* and *Voices: Read*.

## How it works

- **`index.html`**: one canvas. `window.seek(t)` paints the exact frame for time `t`. There are no timers, CSS
  animations or `requestAnimationFrame`, and no state is carried between frames. Seeded noise only (mulberry32).
- **`lib/motion.js`**: closed-form damped-spring step responses (`snappy` for snap zooms, whips and UI; `heavy` for the
  stack landing; `soft` for drifts; `none` = hard cut, used on all text). `track()` gives one spring per change of
  target. Smooth value noise for the handheld camera.
- **`lib/rigs.js`**: identity-locked character rigs (Dana, Greg, Milo). Face rig per character: pupil x/y, blink per
  eye, brow height/angle (+ per-brow offset), mouth width/curve/open, teeth, lower-lid, tear film, tear. Milo's eye is
  layered (sclera, ~300 iris fibres, crypts, collarette, limbal ring, pupil, window highlight, paper-stack reflection)
  and holds up to 640×.
- **`lib/set.js`**: one continuous side-on office strip, so whip pans always have background.
- **`lib/film.js`**: the whole film as pure functions of `t`: poses, ball physics, the single camera transform
  (x, y, zoom, roll + handheld noise in screen space), overlays. Whips and snaps get true motion blur: the picture is
  rendered at up to 40 sub-frame times across a 180° shutter and averaged. Text is never blurred.
- **`render.mjs`**: Playwright drives `seek(t)` frame by frame and pipes JPEG frames into ffmpeg, one file per scene,
  then concat and mux.
- **Voices**: ElevenLabs `eleven_multilingual_v2`, stock voices Matilda (Dana), Roger (Greg), George (Milo). Takes used:
  Dana take 2 of 2, Greg take 1, Milo take 1 (4 TTS calls in total). Mouths are driven by each line's per-frame
  amplitude envelope.
- **Sound**: all effects are synthesised in `scripts/audio.mjs` on the same timeline (room tone ducked 6 dB under
  dialogue, footsteps from the walk cycle, paper taps, net swishes, backboard knock, rim ping, the slam thump, mug clink,
  sheet flutter, quiet rising tone under the push-in, riser into the eye, chime on the reveal). There is no music.

## Reference handling

`refs/demo.png` is used as-is: only cropped and scaled, nothing redrawn. As agreed with the client, every crop window
stays right of the sidebar (x ≥ 452 px, which shows an older product name) and above y = 990 px (the screenshot has a
photo cut-out of a person in its bottom-right corner). `refs/logo.svg` is drawn unmodified on the end card.

## Layout

```
index.html  render.mjs  stills.mjs  rigsheet.html (rig gate sheet)
lib/        motion.js rigs.js set.js film.js
scripts/    eleven.mjs tts.mjs list-voices.mjs envelope.mjs fit.mjs audio.mjs serve.mjs shoot.mjs motion-check.mjs
lines.json  timeline.json  audio/{voice,env,stems}/  critique/ (every gate's stills)  build/ (intermediates)
```
