# spam2 (SPAM²) vampire hackathon project: Vampère and its mascot Wattson

Summary: "spam2" is team **SPAM²**, four Italian builders. They won both sprintd hackathons in 2026. **sprintd Zurich** (9–11 Oct 2026) was won with **BanTender**, which has no vampire. The vampire project is **Vampère**, which won **sprintd Basel · GreenTech Edition** (20–22 Nov 2026). The user's guess of "Sprint Zurich" mixes the two events. The vampire mascot is called **Wattson**. He was modelled and animated in **Blender**. In the web app he is a set of pre-rendered transparent PNG poses that swap with app state and play a CSS "pop" animation. He is not a real-time rigged 3D model or a lip-synced talking head. The 3D office "digital twin" in the same app is real-time: **three.js r187 + React Three Fiber 9 + drei**, with procedurally built Blender GLB assets.

## Who/what is "spam2"?

### Takeaway
SPAM² is a hackathon team: Pietro Saveri, Ashley Andrea Squarcio, Matteo Salami and Sebastiano Pietrasanta. It is not a GitHub user. The GitHub account `spam2` is unrelated: it was created in 2016 and has 0 repos. The team uses "SPAM2" as a label, for example in the YouTube title "SPAM2 - Vampere".

### Cited Findings
- Team members, from Pietro Saveri's LinkedIn post of 2026-11-25: "Team SPAM²! (Ashley Andrea Squarcio, Matteo Salami, Sebastiano Pietrasanta)". The post says they won "1st place in our track" and "1st place overall" at both sprintd Zurich and sprintd Basel — [LinkedIn, Pietro Saveri](https://www.linkedin.com/posts/pietrosaveri_two-hackathons-two-cities-two-long-trips-activity-7531348406624092162-2dZR)
- Where the name came from: at sprintd Basel, when asked "One word for your team?", the team answered "Spam?". "Two days later, SPAM² won." — [Instagram reel, @joinsprintd, 2026-12-01](https://www.instagram.com/reel/DgaXC5kFDlu/)
- sprintd named SPAM² "Builder of the Month" as "winners of sprintd Zurich and sprintd Basel" — [Instagram, @joinsprintd, 2026-12-03](https://www.instagram.com/p/Dge-N8xDZcM/)
- There is a team page on the sprintd platform, with a search snippet reading "SPAM² 53 pts" — [app.sprintd.org/teams](https://app.sprintd.org/teams)
- The team's GitHub accounts are the contributors to the Vampère repo: `pietrosaveri` (25 commits), `ashley-andrea` (22), `sebapsan` (Sebastiano Pietrasanta, 17) and `M4tteoo` (Matteo, 14) — [GitHub M4tteoo/vampere](https://github.com/M4tteoo/vampere)
- Pietro Saveri's YouTube channel hosts the demo — [@PietroSaveri](https://www.youtube.com/@PietroSaveri)
- A TikTok "Sprint Diary Part 2: Pietro and team SPAM² at sprintd Zurich" covers the Zurich event — [TikTok @joinsprintd](https://www.tiktok.com/@joinsprintd/video/7708731336864877846)

### Inferences
- The team is probably Italian. The repo has Italian file names (`Pose_PNG/01_Saluta.png`, `02_Si_copre_con_il_mantello.png`, `Animazioni/Caduta_Cartello.mov`), the GitHub bio "Buonasera a te visitatore" appears, and a LinkedIn comment reads "Grandi raga!". Pietro's post also mentions "two long trips to Switzerland", so they are not Swiss-based.

### Gaps
- No X/Twitter handle "@spam2" for the team was found.
- LinkedIn profiles for the other three members were not looked up.

## What was the vampire project, did it win, and at which hackathon?

### Takeaway
The vampire project is **Vampère**: "Hunting the energy vampires in your cloud". It is a GreenOps tool for SMEs. It took **1st overall and the ALTYCA case** at **sprintd Basel · GreenTech Edition, 20–22 Nov 2026, FHNW Campus Dreispitz, Basel**. The team's Zurich win, BanTender (9–11 Oct 2026, Bluelion Zurich), has nothing to do with vampires.

### Cited Findings
- sprintd Basel results: 1st Vampère (SPAM²), 2nd Digital Heat (FAU), 3rd ImpactHue. Vampère was also "Case winner" for the ALTYCA case "Electricity is the new currency, and hardly anyone keeps the books". There were 55 builders and 17 teams, and the page says "It is their second win in a row after Zurich." The prize pool was CHF 5,000. The event was sponsored by BaselTech, Basel Circular and Basel 2037 — [sprintd Basel event page](https://app.sprintd.org/events/sprintd-basel-greentech)
- sprintd Zurich (9–11 Oct 2026, Bluelion): 1st BanTender (SPAM²), "Tender to offer", for the Equans case. 2nd was Sherlock Phones and 3rd was Favon. There were 42 builders, 15 teams and CHF 2,000 in prizes — [sprintd Zurich event page](https://app.sprintd.org/events/sprintd-zurich)
- BanTender "turns a public tender PDF into a priced offer, written back into the document's own form" — [GitHub ashley-andrea/bantender](https://github.com/ashley-andrea/bantender); live at [bantender.duckdns.org](https://bantender.duckdns.org); demo video [youtu.be/7SnK-QCKJdk](https://youtu.be/7SnK-QCKJdk)
- What Vampère does: it reads a company's cost and usage exports (28 files, about 224,000 rows), cleans them and converts them to CHF. It builds a 3D twin of the office from an uploaded floor plan, where "every department is a room and every digital tool is an object you can click". It finds idle servers, unused licences and oversized AI models (the "energy vampires"). It then optimises a package of measures within budget (−40 % CO₂, −25 % cost, max CHF 16,500), using Monte Carlo safety checks over 10,000 scenarios — [Vampère README](https://github.com/M4tteoo/vampere) and [demo video transcript](https://youtu.be/eR0a_OGrYlY)
- Pietro's own description: "a tool that hunts down the energy vampires in your cloud infrastructure" — [LinkedIn](https://www.linkedin.com/posts/pietrosaveri_two-hackathons-two-cities-two-long-trips-activity-7531348406624092162-2dZR)

### Inferences
- The "vampire" theme is a pun. "Energy vampire" means standby or idle power draw. "Vampère" combines vampire with ampère, and the mascot "Wattson" combines watt with Watson. In the ASR transcript the name is spelled "Watson", but the app UI and the README say "Wattson".

### Gaps
- No Devpost page exists. sprintd uses its own platform (app.sprintd.org).

## What did the vampire look like and what did it do?

### Takeaway
Wattson is a stylized, Pixar-like 3D cartoon Dracula. He has slicked black hair with a widow's peak, pale skin, small fangs, a tall-collared black cape with a red lining, a black vest and tailcoat, a white shirt and a red bow tie. He sits in a pill-shaped badge in the corner of every screen and is the face of an LLM chat assistant. His pose changes with the app state: rest, hello, think, search, talk, scared, hide. When the pose changes he "pops" up with a springy CSS animation. There is no lip-sync, no voice and no real-time 3D for the character.

### Cited Findings
- README: "Wattson lives in the corner of every screen. Ask him anything about costs, CO₂ or a measure… every number he gives is checked by code… The character was modelled and animated in Blender. He waves, searches, thinks, talks, gets scared and hides behind his cape, depending on what is happening in the app." — [Vampère README](https://github.com/M4tteoo/vampere)
- The app UI labels him "Wattson — Hunter of energy vampires · every number checked by code", with suggested questions such as "Can we switch off dp-prod at night?" — production JS bundle at [vampere.pages.dev](https://vampere.pages.dev)
- The pose images served by the app are 390×426 transparent PNGs (`/vampire/pop.png`, `pose-hello.png`, `pose-think.png`, `pose-search.png`, `pose-talk.png`, `pose-scared.png`, `pose-hide.png`) plus a 256×256 `avatar.png`. In the code these map to the states `['rest','hello','think','search','talk','scared','hide']` — [vampere.pages.dev](https://vampere.pages.dev) bundle `/assets/index-BbuSyNr0.js`
- The pop animation from the site CSS is `@keyframes vamp-pop{0%{opacity:0;transform:translateY(14%) scale(.92)}55%{opacity:1;transform:translateY(-4%) scale(1.03)}to{transform:none}}`, applied at 0.42 s with `cubic-bezier(.3,1.4,.5,1)` and `transform-origin: 50% 100%`, so he springs up from the bottom of the pill. A reduced-motion rule disables it — [vampere.pages.dev CSS](https://vampere.pages.dev/assets/index-BJwGnxzL.css)
- The pill badge has the colour token `--color-vampire: #beb7ad` (warm grey). The character image is masked so his head breaks out above the circle — same CSS and bundle.
- The repo holds full-resolution Blender renders (`Pose_PNG/01_Saluta.png` … `07_Cartello_Vampere.png`, about 1.1–1.3 MB each) and a 66 MB animation render `Animazioni/Caduta_Cartello.mov` ("falling sign"). In the hero image `docs/images/vampire-sign.png`, Wattson holds a "Vampère" sign. All of these were committed by `pietrosaveri` on 2026-11-22 ("vampere works and blender"; "video + chatbot ui + fix") — [GitHub M4tteoo/vampere](https://github.com/M4tteoo/vampere)
- sprintd also used the sign pose (`07_Cartello_Vampere.png`) as the winner thumbnail — [sprintd Basel event page](https://app.sprintd.org/events/sprintd-basel-greentech)
- Visual description: I viewed `pose-hello.png` (waving with his right hand, smirking) and `pose-scared.png` (both hands up, mouth open showing fangs, wide eyes). The look is a smooth stylized 3D-cartoon render with soft studio lighting, about three-quarter body, on a transparent background. Source: the files themselves at `https://vampere.pages.dev/vampire/pose-hello.png` and `/pose-scared.png`.

### Inferences
- The chat is text-only. The bundle has no references to ElevenLabs, speechSynthesis, visemes or lipsync. "Talking" is a static talk pose shown while he answers.
- The `Caduta_Cartello.mov` animation is probably the sign drop used in the pitch video or on the landing page. That was not confirmed.

### Gaps
- It is not documented whether Wattson was built from scratch in Blender or started from a base or AI-generated mesh. The README only says "modelled and animated in Blender", and no `.blend` file for the character is in the repo. Only the office and asset generator scripts are there.
- Which team member made the character is not stated. Pietro committed the assets.

## How was the 3D built and animated (exact tech)?

### Takeaway
There are two separate 3D pipelines:
1. **The character (Wattson):** modelled and animated in Blender, then rendered offline to PNG stills and a .mov. In the browser he is 2D images plus a CSS animation.
2. **The office digital twin:** real-time WebGL in React. It uses three.js 0.187, @react-three/fiber 9.8, @react-three/drei 10.7, zustand, Vite 8, Tailwind 4 and TypeScript, and is deployed to Cloudflare Pages. Its models are GLB files generated *procedurally by Python scripts run headless in Blender* (`blender -b -P design/blender/build.py`).

Wattson's chat brain is an OpenAI model (`gpt-5.4-mini` via the Responses API) behind a Python server.

### Cited Findings
- `web/package.json` dependencies: `three ^0.187.0`, `@react-three/fiber ^9.8.2`, `@react-three/drei ^10.7.9`, `react ^19.3.1`, `zustand ^5.1.0`. Dev dependencies include `vite ^8.3.6`, `@tailwindcss/vite ^4.3.5`, `typescript ~7.0.2` and `playwright-core` (with a `demo:video` script that records the demo) — [package.json](https://github.com/M4tteoo/vampere/blob/main/web/package.json)
- The live bundle reports three.js `REVISION 187` and uses GLTFLoader to preload `/models/env_office_v1.glb` and `/models/env_islands_v1.glb`, plus about 50 `kit_*_v1.glb` props (server racks, GPU server, CO₂ cloud, desks, plants, an "agent robot" and others) — [vampere.pages.dev](https://vampere.pages.dev)
- `design/blender/build.py`: "Run with Blender -b -P design/blender/build.py". For each `kit/*.py` it builds the asset with `bpy`, then exports `kit_<name>_v1.glb` with triangle budgets and renders previews. The `env/office.py`, `env/islands.py` and `env/layout.py` scripts build the office and the data-centre "islands" (Zurich and Frankfurt grids). These were committed by `ashley-andrea` — [GitHub design/blender](https://github.com/M4tteoo/vampere/tree/main/design/blender)
- Assistant: `assistant/config.yaml` sets `chat_model: gpt-5.4-mini # answers + tool use (Responses API)` with `reasoning_effort: low`, `max_tool_rounds: 8` and `verify_retries: 1` ("re-asks when the answer contains numbers no tool returned"). The server runs on port 8787 and the frontend calls `/api/chat` — [config.yaml](https://github.com/M4tteoo/vampere/blob/main/assistant/config.yaml)
- The analysis pipeline uses an LLM ticket reader (`gpt-5.4`), 4 parallel area agents (`gpt-5.4-mini`), a code optimiser, Monte Carlo checks and DuckDB, and logs about 2.9 Wh per analysis — [docs/technical.md](https://github.com/M4tteoo/vampere/blob/main/docs/technical.md)
- Hosted at `vampere.pages.dev`, a Cloudflare Pages domain — [vampere.pages.dev](https://vampere.pages.dev)

### Inferences
- If you want to recreate this cheaply, the approach is to render a few expressive poses of a stylized character in Blender, export transparent PNGs, swap them by UI state with a short spring-scale CSS keyframe, and mask them into a circular badge so the head breaks the frame. This gives a "living mascot" feel without a rigged runtime model, lip-sync or a 3D runtime for the character.

### Gaps
- No Mixamo, Ready Player Me, VRM, Rive, Spline, Meshy/Tripo/Rodin or ElevenLabs/TalkingHead traces were found in the bundle or the repo tree. Character rigging details beyond "Blender" are unknown.

## All links collected
- Vampère repo: https://github.com/M4tteoo/vampere
- Vampère live demo: https://vampere.pages.dev
- Vampère demo video (unlisted, 3:00, uploaded 2026-11-22 by Pietro Saveri): https://youtu.be/eR0a_OGrYlY
- sprintd Basel GreenTech results: https://app.sprintd.org/events/sprintd-basel-greentech
- sprintd Zurich results: https://app.sprintd.org/events/sprintd-zurich
- BanTender repo / live / video: https://github.com/ashley-andrea/bantender · https://bantender.duckdns.org · https://youtu.be/7SnK-QCKJdk
- Pietro Saveri LinkedIn post: https://www.linkedin.com/posts/pietrosaveri_two-hackathons-two-cities-two-long-trips-activity-7531348406624092162-2dZR
- sprintd Instagram: https://www.instagram.com/joinsprintd/ · Zurich win reel https://www.instagram.com/reel/Dfm3JSIBNzI/ · Basel "Spam?" reel https://www.instagram.com/reel/DgaXC5kFDlu/ · Builder of the Month https://www.instagram.com/p/Dge-N8xDZcM/
- TikTok Sprint Diary (Zurich): https://www.tiktok.com/@joinsprintd/video/7708731336864877846
- Pose images: https://vampere.pages.dev/vampire/pose-hello.png (also pop, pose-think, pose-search, pose-talk, pose-scared, pose-hide, avatar)
- Full-resolution Wattson render: https://raw.githubusercontent.com/M4tteoo/vampere/main/Vampire.png

Search path that found it: GitHub and generic web searches for "spam2 vampire" and "Sprint Zurich" turned up nothing. The search `"sprint" zurich hackathon "spam"` surfaced the @joinsprintd Instagram posts about "team SPAM² at sprintd Zurich". From there I followed sprintd's event pages, the LinkedIn post, and the repo found with `gh search repos vampere`.
