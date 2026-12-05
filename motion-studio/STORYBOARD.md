# Oculai: "400 invoices" storyboard

30.0 s · 1920×1080 · 30 fps · flat vector mockumentary. Timings are fitted to the measured voice takes
(`scripts/fit.mjs` → `timeline.json`). Stills: `critique/gate_stills/` (contact sheet: `critique/gate_stills_contact.jpg`).

| # | Time | Shot | Camera | Sound | Payoff |
|---|------|------|--------|-------|--------|
| 1 | 0.00–2.00 | **HOOK.** Tight on the wobbling stack, sticky note "x400". Dana walks. | 4.1× on the stack, **snap zoom out** at 0.72 s to a medium of Dana (snappy spring). | room tone, footsteps, paper rustle, stamp thunk | the reveal + stamp **MONDAY 9:04 AM** (0.72 s); Dana's deadpan glance at the lens (1.1–1.8 s) |
| 2 | 2.00–4.50 | Dana crosses the open office, past Milo (who looks up and watches her), to the frosted **DIRECTOR** door. | Tracking beside her; she decelerates into her stop. | footsteps | Milo's head-turn as she passes (≈3.3 s); the DIRECTOR door lands in frame |
| 3 | 4.50–11.00 | Greg's office. Dana in the doorway, Greg leaning back, throwing paper balls at a mini hoop. **DANA** (4.75–8.84) · **GREG** (9.04–10.58), eyes on the hoop throughout. | Two-shot drifting in → punch to Greg for his line → **snap zoom on the rim** at 10.54. | paper taps, net swish, rim **ping** | swish (4.9 s); second swish mid-line (6.4 s); the ball clangs out on "busy" (10.54 s) |
| 4 | 11.00–13.00 | Dana in the doorway. Her eyes turn to the lens. Slow blink. Hold. | **Whip pan** (motion blurred) from the hoop to her close-up, slow creep in. | whoosh, room tone only | the look (11.45 s), slow blink (12.15 s) |
| 5 | 13.00–18.50 | Milo, already watching. Lower third **MILO, Accounts Payable.** Dana walks in behind his desk and **slams** the stack down; the mug jumps; camera jolts. **MILO** (14.55–16.60), clenched grin. He squares the stack. | **Whip pan** across the office to Milo; jolt on the slam. | whoosh, footsteps, heavy **thump**, mug clatter, tap | the slam (13.75 s); grin (14.25 s); the tidy (17.25 s) |
| 6 | 18.50–24.00 | Milo alone. Grin stiffens, left eye twitches twice, eyes well up, one tear rolls; he looks into the lens. | Slow push-in, 2.1× → 5.3× (one long, near-critically-damped spring). | quiet rising tone | twitch (19.55, 20.05 s); welling (20.6 s); tear (21.7 s); lens (22.35 s) |
| 7 | 24.00–26.00 | Into his right pupil. | Exponential zoom to 640×, aimed at a clear patch of pupil, below-left of centre, away from the window highlight and the reflected stack. Frame is pure black at the end. | riser, cut to silence | the plunge; the paper stack reflected in his eye |
| 8 | 26.00–30.00 | **Iris-open** (ringed in Milo's iris colours) onto the real demo (`refs/demo.png`, cropped only). Header ("400 invoices", Pay 168 / Don't pay 232) → push to the Decision column. **28.8 s:** end card: logo, **Oculai**, "400 documents. Decided." | iris spring, slight scale settle, snappy push to decisions, hold. | soft chime on the reveal | the decisions already made; the logo stamps down |

## Demo crop (no UI invented)
`demo.png` is used pixel-for-pixel, only cropped and scaled. Every crop window stays inside x ≥ 452 px (right of the
sidebar that carries a different product name) and y ≤ 990 px (above a photo cut-out of a person in the screenshot's
bottom-right corner). Both were excluded at the client's request.

## Stills gate scores (composition / appeal / joke / subtitles)
| t | C | A | J | S |
|---|---|---|---|---|
| 1.0 | 8 | 8 | 8 | – |
| 4.0 | 8.5 | 8 | 8 | – |
| 9.5 | 8 | 8 | 8 | 9 |
| 12.0 | 8.5 | 8 | 9 | – |
| 14.0 | 8 | 8 | 8.5 | 9 |
| 21.0 | 8 | 9 | 8.5 | – |
| 25.0 | 8.5 | 8.5 | 8 | – |
| 27.5 | 8.5 | – | 8 | – |

Fixed during this gate: both sides of the DIRECTOR door visible in one shot (Greg's office moved 780 units further along
the set); characters too small (all framings tightened); demo crop cutting words; Dana hiding the stack at the slam
(she now stands behind the desk); Greg's eyeline unreadable (more pupil travel); sticky note and stamp overflowing;
motion-blur ghosting (denser sub-frame sampling).
