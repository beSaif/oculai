<brief>

<film>
A 30-second animated workplace mockumentary, 1920x1080, 30 fps.
Logline: a receptionist tries to hand off 400 invoices that each need a
pay / don't-pay decision. The boss is "too busy". The accountant accepts,
dying inside. We zoom into his eye and land on our product, which has
already decided all 400. The joke: the dread is real, the work isn't.
</film>

<references>
- ./refs/demo.png (or demo.mp4): our real demo page. Use it as-is for the
  final shot. Do not redraw or invent UI.
- ./refs/logo.svg and product name: Oculai.
- Style: flat vector character animation, warm muted office palette,
  documentary handheld feel. Take the genre's camera grammar only:
  handheld drift, snap zooms on punchlines, glances into the lens,
  lower-third name plates. No music under dialogue scenes.
- If ./refs/style.png exists, take its palette, line weight and grain.
  Do not take its subject.
</references>

<tools_and_keys>
The ElevenLabs key is ELEVENLABS_API_KEY in .env. Never print it, log it
or write it into any file. Read the current ElevenLabs API docs before
the first call; do not guess endpoints or model names.
Budget: generate each line at most 3 times. Cache every take in
./audio/voice/ and reuse it on re-renders; never regenerate a line that
has not changed. Spend it economically.
</tools_and_keys>

<engine>
One index.html with a pure seek(t) function that paints the exact frame
for any time t. No timers, no CSS animations, no requestAnimationFrame.
render.js drives it with Playwright frame by frame and pipes JPEG frames
into ffmpeg. All motion uses closed-form springs from lib/motion.js:
snappy for snap zooms and UI, heavy for the stack landing, none on text.
Any value with more than one target uses one spring per change.
Camera is a single transform (x, y, zoom, roll) plus low-frequency
handheld noise that is a pure function of t.
</engine>

<characters>
Original designs. Do not resemble any existing show's characters or actors.
- DANA, front desk: short curly black hair, mustard sweater, deadpan.
- GREG, director: bald, ginger beard, burgundy turtleneck, mustard blazer.
  Never looks at anyone who needs something.
- MILO, accounts payable: grey hair, round glasses, green cardigan, red
  bow tie. Polite to a fault.
Identity lock: same proportions, palette and face rig in every shot.
Each face rig exposes: pupil x/y, blink per eye, brow height and angle,
mouth width / curve / open, teeth on or off. Milo's eye must hold up at
400x zoom: layered iris, pupil, highlight, a reflection of the paper stack.
</characters>

<beats>
0.0-2.0   HOOK. Tight on a wobbling paper stack with a sticky note "x400".
          Snap zoom out to reveal DANA carrying it. Stamp: MONDAY 9:04 AM.
2.0-5.5   DANA walks across the open office to a glass door marked
          DIRECTOR. Camera tracks beside her.
5.5-11.0  GREG's office. He is tossing paper balls at a mini hoop.
          DANA: "400 invoices. Each one needs a pay or don't-pay decision."
          GREG, eyes on the hoop: "Can't. I'm extremely busy."
          Snap zoom on the ball bouncing off the rim.
11.0-13.0 Whip to DANA. She turns her eyes to the lens. Slow blink. Hold.
13.0-18.5 Whip pan to MILO, already watching. Lower third: MILO, Accounts
          Payable. The stack slams onto his desk; mug jumps, camera jolts.
          MILO, clenched grin: "Of course. Happy to help."
18.5-24.0 Slow push-in on MILO. Grin stiffens, left eye twitches twice,
          eyes well up, one tear rolls. He looks into the lens.
24.0-26.0 Exponential zoom into his right pupil until the frame is black.
26.0-30.0 Iris-open reveal of ./refs/demo.png filling the frame, slight
          scale settle. Hold on the decision screen. Final 1.2s: end card
          with the main title "Oculai" and ./refs/logo.svg placed directly
          beside it, to its left, on the same baseline and matched to the
          title's cap height, as one lockup. Line beneath: "400 documents.
          Decided."
A visual payoff every 3 to 5 seconds. Nothing static for more than 1.5s.
</beats>

<text_on_screen>
Dialogue as subtitles, bottom centre, speaker name in caps. Lower thirds
bottom left. Keep the lower fifth of every composition clear for them.
No other on-screen text except props.
</text_on_screen>

<sound>
Voices: ElevenLabs text-to-speech, three clearly different stock voices.
- DANA: dry, level, unimpressed.
- GREG: breezy, distracted, slightly too loud.
- MILO: soft, polite, strained cheerfulness with a tiny crack on "help".
Lines:
  DANA  "400 invoices. Each one needs a pay or don't-pay decision."
  GREG  "Can't. I'm extremely busy."
  MILO  "Of course. Happy to help."
Do not imitate any real person's or existing character's voice.
Timing: generate the voice lines FIRST, measure each file's duration
with ffprobe, then fit the beat sheet to them. A line never runs over a
cut. Leave 0.4s of silence after each punchline.
Lip sync: extract a per-frame amplitude envelope from each line and
drive that character's mouth-open value from it inside seek(t).
Effects: synthesize in code on the same timeline: room tone, footsteps,
paper-ball taps, rim ping, heavy thump when the stack lands, a quiet
rising tone under the push-in, a riser into the eye, a soft chime on the
reveal. Duck the room tone by 6 dB under dialogue.
Keep the subtitles; many viewers watch muted.
Mux everything with ffmpeg.
</sound>

<workflow_gates>
Plan -> character rigs -> 8 stills at the busiest moments -> animatic at
quarter resolution -> full pass -> polish -> audio -> final render.
Do not skip a gate. Write STORYBOARD.md after the stills gate.
</workflow_gates>

<critique_loop>
After each gate, render stills at 1.0, 4.0, 9.5, 12.0, 14.0, 21.0, 25.0
and 27.5 seconds and look at them. Score each 1-10 on composition,
character appeal, readability of the joke, and subtitle legibility.
Write the 3 worst problems, fix them, re-render. Repeat until every
score is 8 or higher. Check specifically: no empty background visible
during whip pans, no bright shape left on screen at the end of the eye
zoom, characters identical between shots.
</critique_loop>

<gotchas>
- Total length 30.0s exactly. One encoded file per scene, then concat.
- Whip pans need horizontal motion blur and a background that extends
  well past the frame.
- Aim the eye zoom at a clear patch of pupil, away from highlights.
- Do not invent product UI. If ./refs/demo.png is missing, stop and ask.
</gotchas>

<deliverables>
final.mp4 (H.264, 1080p, AAC), poster.jpg, contact_sheet.jpg, clean
source, README with the render command.
</deliverables>

</brief>