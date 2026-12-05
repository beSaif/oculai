# Pitch script — "To Pay, or Not to Pay"

Runs about 5 minutes. Phase 1 ≈ 60s · Phase 2 ≈ 30s · Phase 3 (demo) ≈ 2m · Phase 4 (numbers) ≈ 75s.

---

## Phase 1 — Intro video: "The Office (Basel Branch)" (~60s)

Shot like a mockumentary: handheld camera, quick zooms, and talking-head interviews in front of a filing cabinet. Text cards use a typewriter font, like the deck.

**[COLD OPEN. Office. A desk buried in paper. LUKAS, first day, lanyard still on, holds one invoice.]**

> **TITLE CARD:** *Elsinore Research AG — Accounts Payable. Day 1.*

**LUKAS** *(to camera, talking head)*: So the guy who did this job left on Friday. His handover note is one Post-it. *(holds it up)* It says: "Don't pay the bad ones."

**[Smash cut: LUKAS opens his inbox. 600 unread. The scroll bar shrinks to a dot.]**

**LUKAS** *(holds up three invoices one after another)*: German. French. Italian. *(fourth one is a phone photo of an invoice lying on a pizza box)* ...Pizza.

**[MR. BRENNER, Regional Manager, walks in holding a "World's Best Boss" mug.]**

**BRENNER**: Lukas! How's the paperwork? Remember, we're a *paper-free* office now. *(gestures at the mountain of paper)* That's all PDFs, basically.

**BRENNER** *(talking head)*: I'm not just a boss. I'm a boss who pays his vendors. Promptly. Every single one of them. *(beat)* Accounting tells me that's "the problem."

**[Montage, fast cuts:]**
- LUKAS squints at an IBAN with a magnifying glass. It's different from last month's.
- LUKAS finds the same invoice number twice. Looks at the camera.
- A vendor called "Auttomatisme Perret SA". LUKAS: "Is that a typo or a crime?"
- Subtotal + VAT ≠ total. LUKAS adds it up on a calculator and gets three different answers.

**[A colleague, HANS, leans over the partition. He's "Assistant to the Head of Accounts Payable".]**

**HANS**: Fact: the previous guy never paid a fraudulent invoice. Not once. He could smell a fake IBAN from across the room.

**LUKAS**: Who *was* he?

**HANS** *(solemn)*: ...Oscar.

**[LUKAS slowly turns and looks straight down the camera. Hold that look a beat longer than is comfortable.]**

**LUKAS** *(talking head, exhausted)*: I don't need a raise. I don't need a better chair. *(beat)* I need an Oscar.

> **TITLE CARD:** *To pay, or not to pay.*

**[Cut to black.]**

---

## Phase 2 — Introducing the solution (~30s) · *Teammate 2*

*(Walks on as the video cuts to black. The cover slide is up.)*

> Every company has an Oscar: the one person who knows which invoices *not* to pay. And one day, Oscar leaves.
>
> Elsinore gets hundreds of invoices a month, in four languages, as clean PDFs, scans and phone photos. Some have mistakes. Some are fraud. The training data tells you which ones were refused, but never why.
>
> So we built a new Oscar.
>
> **Oscar reads every invoice, checks it against what the company already knows, and tells you: pay or don't pay, and exactly why.** It runs entirely on Apertus, on the company's own machines. No invoice leaves the building.
>
> Saif will show you Oscar at work.

---

## Phase 3 — Live demo (~2 min) · *Saif*

*(Follows the order of the in-app guided tour. Each **bold** line is the click, and the text after it is what you say.)*

1. **Inbox.** "This is Lukas's inbox from the video, the same 600 invoices. They're grouped by vendor and sorted by due date, and every row already has a verdict."
2. **Open a phone-photo invoice → The original.** "Here's a real one from the dataset: a photo taken on a desk, at an angle."
3. **Standardized.** "Oscar straightens it, reads it and lays it out as one standard invoice, whatever language or format it came in."
4. **Fields.** "These are the fields a payment needs. Click any value and the box on the page shows exactly where Oscar read it. Nothing is guessed. If a field isn't on the page, Oscar leaves it blank."
5. **Checks.** "This is the part Oscar used to keep in his head. Four questions:
   - Is the vendor on the blacklist?
   - Is this the IBAN we have on file for them?
   - Have we already paid this invoice?
   - Do the numbers add up?
   One red check means don't pay, and you can see which one it was." *(Use an invoice that fails on a changed IBAN: it's the strongest moment.)*
6. **Vendors.** "Every vendor, their known IBAN and their history."
7. **Pay plan.** "Everything that's safe to pay, laid out by due date."
8. **⌘K → ask Oscar** *(e.g. "Why did we block this one?")*. "And when Lukas has a question, he just asks Oscar."
9. **Audit log.** "Every decision is recorded, so an auditor can see who decided what and why."

> "So Lukas gets to go home on time. And here's how we know Oscar is right."

*(Hand over to the back-end teammate.)*

---

## Phase 4 — The numbers (~75s) · *Back-end teammate*

*(Switch to the deck's "Apertus reads. Code decides." and "What we measured." slides.)*

**How it works, in one breath**
> "Apertus reads, and code decides. First, OCR turns every page into text, including the photos and scans. Then a fine-tuned Apertus 8B pulls out the fields. Finally, plain rules check those fields against the company database: 20 blacklist entries, 140 known vendors and their IBANs, and 632 invoices already paid. The model never decides alone whether money moves. Code does, and code can explain itself."

**Reading**
> "OCR across all 600 invoices, 1,219 pages: **99.8 %** of the fields come out word for word. That includes typos printed on the invoice, which we keep, because a typo in a vendor name can be a fraud signal."
>
> "Speed and cost: all 600 invoices in **under 6 minutes, for 54 cents of CPU**. No GPU needed for that step."

**Deciding**
> "Our first attempt scored **0.41**. On 82 invoices the model never saw during training, we now score **0.997**."
>
> "On the Kaggle public leaderboard we score **0.949**, which is **#1**." *(Check the rank right before going on stage.)*

**Why Apertus, why on-prem**
> "Invoices hold bank details and supplier contracts. Everything here runs on Apertus, on the company's own infrastructure. Nothing goes to an outside API."

**Close**
> "Oscar left Elsinore. We brought him back. And this one doesn't quit."

*(Last slide: "Thank you." Optional final title card from the video: LUKAS at an empty desk, feet up, inbox at 0, looking at the camera.)*

---

### Notes
- Characters, names and lines are all original. Only the mockumentary style (talking heads, looks to camera, the boss mug) is a nod to the show, so you're not reusing anything from it.
- The deck's `CONFIG.scores` in `index.html` is still `null`. Fill it in from the numbers above so the "What we measured" slide matches the script.
- The assistant's system prompt in `web/` names the company "Basler Werkstoffe AG", but the challenge and this script use "Elsinore Research AG". Pick one before the demo.
