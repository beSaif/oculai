# Pipelines for Polished 3D Animated Mascots in a 24–48h Hackathon (for "Oscar", the accountant mascot)

Research date: 2026-12-05. Scope: AI image-to-3D, rigging/animation, avatar platforms, web rendering, lip-sync, 2D alternatives, hackathon examples.

## What is the fastest pipeline from a reference image/design to a rigged, animated, textured GLB that runs in a web page?

### Takeaway
The fastest pipeline that a script can run end to end today is: a character sheet image in a T-pose, then Meshy Image-to-3D with `pose_mode: "t-pose"` and remesh, then Meshy Rigging with the `mixamo` skeleton, then Meshy Animation (or Mixamo clips), then load the GLB in three.js / React Three Fiber. Tripo has the same flow (image-to-3D, then Auto Rig) through its API. The main gap is the face: auto-rigged AI meshes get a body skeleton but no facial blendshapes, so real viseme lip-sync needs extra work (see Q3).

### Cited Findings
- Meshy documents the exact "generate and rig" chain. Create an Image-to-3D task with `pose_mode: "t-pose"`, `should_remesh: true` and `target_polycount: 30000`, then send its `id` as `input_task_id` to `POST /openapi/v2/rigging` — [Meshy Rigging API](https://docs.meshy.ai/en/api/v2/rigging)
- Meshy Rigging supports biped (humanoid) and quadruped characters. Every rig task also returns Walking and Running animations as GLB/FBX. The skeleton templates are `mixamo` (the default), `meshyrig`, `ue5_mannequin`, `unity_humanoid`, `blender_rigify_basic_human`, `cc5_hd_neutral_base`, `daz_genesis9`, `max_biped` and `maya_human_ik`. `include_fingers` is optional. — [Meshy Rigging API](https://docs.meshy.ai/en/api/v2/rigging)
- Meshy rigging limits: at most 380,000 triangles. The character must face +Z and works best as a single humanoid in a T-pose or A-pose. Stylized or mitten hands may get fewer finger bones. A free-plan account gets `402` on this endpoint. Output URLs expire, so animation tasks must be created before `expires_at`. — [Meshy Rigging API](https://docs.meshy.ai/en/api/v2/rigging)
- The docs' sample rig task took about 11 seconds (`started_at` 1795120416657 → `finished_at` 1795120428053) and used 5 credits — [Meshy Rigging API](https://docs.meshy.ai/en/api/v2/rigging)
- Meshy Animation applies library actions to a rig (`rig_task_id`, up to 10 actions per request). Meshy also lists Text-to-Motion and Video-to-Motion endpoints. — [Meshy API pricing](https://docs.meshy.ai/en/api/pricing)
- Tripo has an Auto Rig task (`animate_rig`) that returns a rigged GLB (`model_url` …/rigged.glb) — [Tripo Auto Rig docs](https://developers.tripo3d.ai/en/docs/animations-rig)
- A third-party comparison says Tripo rigs bipeds, quadrupeds, six- and eight-legged creatures, birds, snakes and sea creatures — [afk.ai auto-rigging API pricing](https://afk.ai/auto-rigging-api-pricing) (secondary source)
- Hyper3D Rodin Gen-2 offers quad topology ("easier to edit and rig than triangles") — [layer.ai Rodin Gen-2](https://layer.ai/models/hyper3d-rodin-gen-2). Hyper3D also sells a rigging API, from about $1.03 per model through a reseller — [cut.pro Hyper3D Rigging](https://cut.pro/en/models/hyper3d-rigging) (reseller pricing)
- Hunyuan3D (Tencent) is an open-source image/text-to-3D system with code and weights on GitHub/HF — [Hunyuan3D-2.1 platform repo](https://github.com/ModelTC/Hunyuan3D-2.1-platform). It ships under the "Tencent Hunyuan 3D 2.0 Community License", not OSI open source — [Tencent-Hunyuan license file](https://github.com/Tencent-Hunyuan/bpt/blob/main/License). Hosted APIs exist, e.g. Hunyuan3D 2 Turbo at $0.19–$0.57 per call — [tryleap.ai](https://www.tryleap.ai/models/tencent/hunyuan3d-2-turbo/api)
- TalkingHead's README recommends compressing the final avatar for the web with `gltf-transform optimize avatar.glb avatar-compressed.glb --compress meshopt --texture-compress webp` — [met4citizen/TalkingHead](https://github.com/met4citizen/talkinghead)
- The common R3F pattern: run `npx gltfjsx` on the GLB to generate a React component, then load it with `useGLTF` and Mixamo FBX clips with `useFBX` + `useAnimations` from `@react-three/drei` — [wass08/r3f-lipsync-tutorial Avatar.jsx](https://github.com/wass08/r3f-lipsync-tutorial/blob/main/src/components/Avatar.jsx)

### Inferences
- Recommended "Oscar" pipeline, about 2–4 hours of wall time with retries:
  1. Make a clean front-view (or front/side/back) T-pose character sheet of Oscar: lavender shirt, striped tie, simple mittened or clearly separated hands, plain background. Any image model works for this.
  2. Run Meshy Multi-Image-to-3D or Image-to-3D (`meshy-7.5`/`latest`, `pose_mode: t-pose`, `should_remesh: true`, about 30k faces). Generate 3–4 variants and pick the best. Tripo or Rodin are fallbacks if the tie or face geometry comes out poorly.
  3. Rig through the Meshy Rigging API with `skeleton_template: mixamo`, so Mixamo's free clip library and TalkingHead's Mixamo-based animation code apply directly.
  4. Add idle, wave, talk-gesture and thinking clips with the Meshy Animation API or Mixamo FBX downloads.
  5. Optimize with gltf-transform (meshopt + webp) and load in R3F (`useGLTF`/`useAnimations`) or with TalkingHead.
- Everything except the optional Blender facial step and the Mixamo website step runs through REST, so an agent can drive it.
- A stylized, chunky cartoon design (big head, simple hands, solid colors) survives AI 3D generation and auto-rigging much better than realistic proportions, and hides texture artifacts. Thin details like the tie's stripes may need retexturing or a Blender texture fix.

### Gaps
- No independent benchmark of end-to-end time (image → rigged GLB) across Meshy, Tripo and Rodin for the same input was found. Meshy's 11 s rig figure is from its own docs sample.
- AccuRIG (Reallusion) and Blender Rigify / Auto-Rig Pro were not researched in this pass. No sourced time or quality data for them.
- Hunyuan3D's current rigging support and whether its community license covers the user's territory (the license historically excluded EU/UK/South Korea) were not verified in this pass. Check the license text before use in Switzerland/EU.

## Which tools have APIs usable from scripts (Meshy API, Tripo API, etc.), and pricing?

### Takeaway
Meshy (REST, credit-based, cheap rigging/animation, webhooks and SSE streaming), Tripo (REST, pay-as-you-go credits at about 1¢ each) and Rodin (API only on the $120/mo Business plan) all have scriptable APIs. Meshy is the most complete single-vendor API for generate → rig → animate. Mixamo has no official public API. Ready Player Me shut down on Jan 31, 2026.

### Cited Findings
- **Meshy API credits:** Image-to-3D mesh-only costs 20 credits on `meshy-7.5`/`meshy-7.1`/`meshy-6` and 5 on `meshy-6-lite`/`t2`/`t2.5`. Texturing with `meshy-n1` 2K costs 30 credits. Animation costs 3 credits per action, up to 10 actions per request — [Meshy API pricing](https://docs.meshy.ai/en/api/pricing). The rig task sample consumed 5 credits — [Meshy Rigging API](https://docs.meshy.ai/en/api/v2/rigging)
- Meshy web app: rigging costs 0 credits per model, and Image-to-3D costs 20 credits (25 for Ultra 2K/4K) — [Meshy webapp pricing](https://docs.meshy.ai/en/webapp/pricing)
- Meshy model deprecation: `meshy-7` for 3D generation retires Dec 31, 2026 — [Meshy Rigging API banner](https://docs.meshy.ai/en/api/v2/rigging)
- Meshy through resellers: rigging adds about $0.20 and animation about $0.12, from [sandbase.ai](https://www.sandbase.ai/models/meshy-3d). WaveSpeed lists rigging at $0.20, animation at $0.32 and v7.1 image-to-3D at $1.20 — [wavespeed.ai Meshy API](https://wavespeed.ai/meshy-api)
- **Meshy licensing:** free-plan outputs are CC BY 4.0 (commercial use allowed with credit to Meshy). Paid plans give broader rights — [Meshy pricing FAQ](https://www.meshy.ai/pricing); [Meshy help: commercial use](https://help.meshy.ai/en/articles/16102098-can-i-use-meshy-assets-commercially). The rigging API itself returns `402` on the free plan — [Meshy Rigging API](https://docs.meshy.ai/en/api/v2/rigging)
- **Tripo API:** Auto Rig costs 25 credits (¥1.75 on the CN price list). Texture (Standard) costs 10 credits. Image-to-3D also has no-texture and standard-texture tiers — [Tripo Developers pricing](https://developers.tripo3d.com/en/pricing). A sample rig response shows `credits_consumed: 25.00` — [Tripo Auto Rig docs](https://developers.tripo3d.ai/en/docs/animations-rig)
- A third-party table gives Tripo at 25¢ per rig and 10¢ per animation, $1.25 for a humanoid plus 10 animations, pay as you go at 1¢ per credit, top-up from $1 — [afk.ai](https://afk.ai/auto-rigging-api-pricing) (secondary source)
- Tripo Pro is about $35/mo for 400 credits and includes API access, per a competitor comparison page — [3daistudio comparison](https://www.3daistudio.com/ai-3d-generator-comparison/tripo) (competitor source; treat with caution)
- **Hyper3D Rodin:** the Free plan has direct credits at $1.50 each. Creator is $30/mo (about 60 models, no API). Business is $120/mo (about 416 models) and includes full API access at 120–240 RPM and a ChatAvatar commercial license. Generation is pay-by-result, with a preview before you confirm spend — [Hyper3D pricing](https://hyper3d.ai/pricing). Rodin Gen-2 through resellers costs about $0.40 per request, plus $0.80 for HighPack (4K textures/high-poly) — [sandbase.ai](https://www.sandbase.ai/models/hyper3d/rodin/v2); $0.80 per request on [empiriolabs](https://empiriolabs.ai/models/hyper3d-gen2)
- **Hunyuan3D:** self-hostable weights plus hosted APIs at about $0.19–$0.57 per call — [tryleap.ai](https://www.tryleap.ai/models/tencent/hunyuan3d-2-turbo/api)
- **Mixamo:** still online and free with an Adobe account in 2026. Its animations can ship royalty-free in commercial projects — [Instagram post on free auto-riggers, 2026](https://www.instagram.com/p/Dc_R7xNEXh9/); [School of Motion](https://schoolofmotion.com/blog/why-mixamo-is-still-one-of-the-best-animation-resources); [MoCap Online "Mixamo alternatives 2026"](https://mocaponline.com/blogs/mocap-news/mixamo-alternatives); Adobe's FAQ thread confirms its licensing FAQ is "still actual" — [Adobe community](https://community.adobe.com/questions-696/mixamo-faq-licensing-royalties-ownership-eula-and-tos-589400)
- **Ready Player Me is discontinued.** Netflix acquired it (announced Dec 19, 2025), and the public platform shut down on Jan 31, 2026: the avatar creator, PlayerZero and the developer APIs — [TechCrunch](https://techcrunch.com/2025/12/19/netflix-acquires-gaming-avatar-maker-ready-player-me/); [Variety](https://variety.com/2025/digital/news/netflix-acquires-ready-player-me-games-avatar-creation-1236612915/); [Avatar SDK migration post](https://avatarsdk.com/blog/2026/01/15/switch-from-ready-player-me-to-avatar-sdk-fast-familiar-production-ready/)
- **ElevenLabs:** has a Forced Alignment endpoint that returns character-level and word-level timestamps for audio plus a transcript, usable to drive mouth shapes — [WaveSpeed docs on ElevenLabs Forced Alignment](https://wavespeed.ai/docs/docs-api/elevenlabs/elevenlabs-forced-alignment) (reseller docs)

### Inferences
- Budget for Oscar: about 10 Meshy generations at 50 credits each (mesh + texture), 3 rigs and 30 animation actions comes to well under 1,000 credits. A single month of a Meshy paid plan covers it. Tripo pay-as-you-go would cost single-digit dollars. Rodin costs more for API use ($120/mo minimum) but may give cleaner topology.
- For a public product, use a paid Meshy/Tripo plan to avoid CC BY attribution and to unlock Meshy rigging over the API.
- Old tutorials (including wass08's) use Ready Player Me avatars (`Wolf3D_Head` meshes). Those avatar URLs and creation flows no longer work for new avatars. Use the code patterns, not the avatar source.

### Gaps
- Exact USD prices for Meshy subscription tiers (Pro/Studio) were not captured. The pricing page excerpt did not include dollar figures.
- Tripo's USD API price list was only seen through secondary sources. The official page excerpt showed CNY.
- Whether ElevenLabs' TTS `with-timestamps` endpoint (as opposed to forced alignment) is still the standard way to get alignment was not verified from first-party docs in this pass.

## How do teams add idle animations, gestures and lip-sync to a talking web avatar?

### Takeaway
There are two dominant open patterns. (1) TalkingHead.js (MIT, three.js): load a GLB with a Mixamo rig plus ARKit and Oculus viseme blendshapes and get lip-sync, eye contact, head movement, gestures, moods and Mixamo FBX animations built in. (2) The custom React Three Fiber recipe popularized by Wawa Sensei: LLM text → ElevenLabs audio → Rhubarb mouth-cue JSON → map cues to `viseme_*` morph targets in `useFrame`, with Mixamo Idle/Greeting/gesture FBX clips through `useAnimations`. Both need a face with viseme morph targets. Without them, fall back to jaw-bone or amplitude-driven mouth motion.

### Cited Findings
- TalkingHead (met4citizen) is a JavaScript class for real-time lip-sync on full-body 3D GLB avatars with Mixamo animations. It uses three.js/WebGL and has built-in lip-sync modules for English, German, French, Brazilian Portuguese, Finnish, Lithuanian and Bengali — [met4citizen/TalkingHead](https://github.com/met4citizen/talkinghead)
- TalkingHead requires a Mixamo-compatible rig and ARKit plus Oculus viseme blend shapes. It uses Google Cloud TTS by default. A lip-sync language module isn't needed if your TTS outputs viseme IDs or blend shape data directly — [Open-LLM-VTuber issue #352 quoting TalkingHead](https://github.com/Open-LLM-VTuber/Open-LLM-VTuber/issues/352)
- Companion projects: HeadAudio is an audio-worklet for audio-driven, real-time viseme detection, and HeadTTS is a free in-browser JS TTS with phoneme timestamps and Oculus visemes — [Open-LLM-VTuber issue #352](https://github.com/Open-LLM-VTuber/Open-LLM-VTuber/issues/352)
- TalkingHead features: full-body lip sync, eye contact, head movement, 7 hand gestures, 8 moods, Mixamo FBX animations and dynamic bones. It needs 52 ARKit plus 15 Oculus viseme blend shapes. TalkingHead and HeadAudio are MIT-licensed, but the sample `brunette.glb` is CC BY-NC 4.0. TalkingHead was version 1.8.2 on npm as of Oct 30, 2026 — [talking-avatar.dev comparison](https://talking-avatar.dev/compare/talkinghead) (competitor site; feature claims match the README)
- The alternative "Talking Avatar Open Source" (v0.2.0) animates only a face close-up from audio (MediaStream or clip). It works on any GLB with the 15 Oculus viseme morph targets, or custom names mapped — [talking-avatar.dev](https://talking-avatar.dev/compare/talkinghead)
- `talking-head-studio` (npm) wraps TalkingHead as a React / React Native component. It exposes `scheduleVisemes`, `sendAmplitude(0..1)` (jaw fallback when there is no viseme schedule), `setMood`, `playGesture('thumbup')`, `playAnimation('/animations/wave.glb')` and `lookAt`, and accepts "any .glb, rigged or not" — [talking-head-studio on yarn](https://classic.yarnpkg.com/en/package/talking-head-studio)
- TalkingHead supports dynamic bones (spring physics) configured per bone, e.g. for a ponytail. A tie could plausibly get the same treatment — [met4citizen/TalkingHead](https://github.com/met4citizen/talkinghead)
- Wawa Sensei's (wass08) "virtual girlfriend" reference uses an OpenAI + ElevenLabs backend and the Rhubarb Lip Sync binary at `bin/rhubarb` to generate mouth cues — [r3f-virtual-girlfriend-backend](https://github.com/wass08/r3f-virtual-girlfriend-backend); frontend at [r3f-virtual-girlfriend-frontend](https://github.com/wass08/r3f-virtual-girlfriend-frontend)
- In the R3F lip-sync tutorial, Rhubarb cues A–H and X map to `viseme_PP`, `viseme_kk`, `viseme_I`, `viseme_AA`, `viseme_O`, `viseme_U`, `viseme_FF` and `viseme_TH`. Morph target influences are lerped each frame against `audio.currentTime`, and the avatar returns to the "Idle" Mixamo clip when audio stops. Greeting and Angry Gesture FBX clips play during speech — [r3f-lipsync-tutorial Avatar.jsx](https://github.com/wass08/r3f-lipsync-tutorial/blob/main/src/components/Avatar.jsx)
- ElevenLabs forced alignment returns character- and word-level timestamps for given audio and text — [WaveSpeed ElevenLabs Forced Alignment](https://wavespeed.ai/docs/docs-api/elevenlabs/elevenlabs-forced-alignment)

### Inferences
- **Critical gap for AI-generated mascots:** Meshy and Tripo rigging outputs list skeletons and body animations only (Meshy's output has no facial blendshape fields), so an AI-generated Oscar will not ship with ARKit or Oculus viseme morph targets. Options, from fastest to best:
  - (a) Amplitude-driven mouth: rotate a jaw or head bone, or scale a mouth mesh, from Web Audio volume (`sendAmplitude`-style). This takes 1–2 h and reads fine on a cartoon.
  - (b) Use a 2D textured or decal mouth on the 3D head and swap mouth sprites from Rhubarb cues. This gives a Pixar/Animal-Crossing feel and takes 2–4 h.
  - (c) Sculpt 5–15 viseme shape keys in Blender, scripted with `bpy` shape keys and basic jaw-open/mouth-shapes, then export GLB with morph targets. This takes 4–8 h and needs Blender skill.
  - (d) Model Oscar's head on an avatar base that already has ARKit blendshapes and swap only the body or clothing.
- For "reactive" behavior beyond talking: drive an idle loop, eye blinks (a timer on a blink morph or eyelid bones), `lookAt` toward the cursor, and short gesture clips on events, e.g. "thinking" while the LLM is pending, "thumbs up" on a successful payment, "concerned" on an overdue invoice. The Mixamo or Meshy animation library supplies these clips.
- Do the lip-sync analysis on the server (Rhubarb binary, or ElevenLabs timestamps → simple grapheme-to-viseme mapping) and send audio and cue JSON together to the client.

### Gaps
- No first-party ElevenLabs page was retrieved confirming a native "viseme" output. ElevenLabs gives timestamps, not visemes, as far as the sources found show.
- Rhubarb's current release and maintenance status (2025–2026) were not verified.
- HeyGen / D-ID / Simli-style streaming video avatars (photoreal 2D video, per-minute pricing) were not researched in this pass. They are a different category (video stream, not a GLB).
- VRoid / VRM (three-vrm) pipelines were not researched. VRM avatars ship with standard expression blendshapes, which would solve the face problem but impose an anime style.

## Notable examples of hackathon-winning projects with 3D animated characters, and what they used

### Takeaway
I could not retrieve specific, verifiable Devpost winner pages featuring 3D talking mascots in this pass: Devpost searches returned only generic gallery pages. The most-copied reference stack in the hackathon and indie scene is Wawa Sensei's open-source R3F virtual-assistant template (Ready Player Me avatar + Mixamo + OpenAI + ElevenLabs + Rhubarb), but no source tied it to a specific winning team.

### Cited Findings
- The wass08 `r3f-virtual-girlfriend-frontend` repo is pinned on the author's GitHub, shown with 153 stars and 112 forks in the search excerpt — [wass08 GitHub profile](https://github.com/wass08)
- Its stack: React Three Fiber frontend, Node backend with OpenAI + ElevenLabs API keys, and the Rhubarb binary for lip-sync — [r3f-virtual-girlfriend-backend](https://github.com/wass08/r3f-virtual-girlfriend-backend)
- TalkingHead is reused as the base of other open projects, e.g. the requested 3D support for Open-LLM-VTuber — [Open-LLM-VTuber #352](https://github.com/Open-LLM-VTuber/Open-LLM-VTuber/issues/352) — and the talking-head-studio React wrapper — [talking-head-studio](https://classic.yarnpkg.com/en/package/talking-head-studio)
- Duolingo uses Rive's State Machine for its animated character library. This is the best-known production example of a reactive mascot, though not a hackathon project — [rive.app](https://rive.app/)

### Inferences
- "Wow" judging quality usually comes from reactivity and polish (smooth idle, blinks, eye contact, gestures tied to app events, good lighting and soft shadows, `drei` `<Environment>` / `<ContactShadows>`) more than mesh fidelity. A stylized, consistent character with responsive behavior beats a high-poly but stiff one.

### Gaps
- No verified, cited list of 2025–2026 hackathon winners (any city) with 3D talking characters and their stacks. A follow-up should browse Devpost project pages directly (e.g. search "avatar" plus "three.js" within specific hackathon galleries such as TreeHacks, HackMIT, ETH/HackZurich and LauzHack) or the ElevenLabs/a16z hackathon recaps.

## Supplementary: 2D-ish alternatives (Rive, Spline) and web viewers

### Cited Findings
- Rive describes itself as an "agent-native 2D and 3D engine for games, apps, and UI". Its State Machine runs interactive characters, and Duolingo uses it for its mascot library — [rive.app](https://rive.app/); [Rive State Machine guide](https://rive.app/blog/how-state-machines-work-in-rive)
- Rive mascots use multiple state-machine layers (body, facial expressions, clothing), with mouth shapes switched in real time through inputs. The web runtime loads a `.riv` with `stateMachines: 'MainState'` — [dev.to: Engineering interactive mascots with Rive](https://dev.to/uianimation/engineering-interactive-mascots-with-rives-state-machine-and-runtime-architecture-4e2h)

### Inferences
- Rive gives the most polished "talking mascot" feel per hour if the team has a 2D illustrator. Lip-sync is simply Rhubarb or ElevenLabs cues → a number input on the state machine. But it is not 3D, and authoring happens in Rive's editor, which an agent cannot easily drive.
- Spline is fast for a static or lightly animated 3D hero, but has weak skeletal rigging and lip-sync. It is not suited to a talking character.

### Gaps
- Rive and Spline pricing, Spline's character-animation capabilities and `<model-viewer>` animation and morph support were not verified with sources in this pass.
