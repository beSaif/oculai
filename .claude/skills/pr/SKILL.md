---
name: pr
description: "Use when writing or opening a PR: a short body with Summary, Evidence (screenshots for UI changes) and Merge Danger."
---

Write the PR body a reviewer can take in at a glance: a few plain sentences, then proof. Talk like a teammate in chat ("The delay was a bit much, so I added…"); jargon only where the reviewer uses it.

## Template

```markdown
## Summary

<1–3 sentences: what changed and why, in user-facing terms>

<the one visual that makes it clear: screenshot, before/after table, tree or diff>

## Evidence

<before → after: screenshot, timing, test run, or command output>

## Merge Danger

**Door:** <one-way or two-way>

<optional: one line on why>

**Blast Radius:** <one word: none / menu / every install / …>

<optional: bullets on what a user might notice>
```

Add `## What changed in the code` (a short annotated `diff` file tree plus 2–3 bullets) only when the PR spans several files a reviewer needs a map for. The whole body fits on one screen for a small PR and two for a large one.

## Summary visuals

Pick the smallest view that makes the point:

- **UI change**: a screenshot. Several states → a two-column table, one row per screen:

  ```markdown
  | Default | Key in use |
  |---|---|
  | ![Settings, default](URL) | ![Settings, key in use](URL) |
  ```
- **Docs or file layout**: a `text` tree with `# comments`.
- **Change to an existing shape**: a `diff` block of the tree, call tree or pseudocode, with `+`/`-` on the changed lines only.
- **Data or control flow**: a Mermaid `sequenceDiagram`.

## Evidence

Show it working, before and after. Screenshots and GIFs are the best evidence for anything visible; for the rest use numbers or output in a `text` block:

```text
upload after letting go:   1.7s
streaming while talking:   0.5–0.8s   (6 runs)
```

Name what you did not test ("I didn't time Codex on the same clip"). An honest gap beats implied coverage.

## Screenshots

Every PR that changes something visible carries a highlighted before/after pair.

1. **Capture** the real app in the state that shows the change: on macOS `screencapture -l <windowID> out.png` for one window (find the ID with a short Swift/`osascript` snippet or `GetWindowID`), `screencapture -R x,y,w,h` for a region; for web apps use Playwright/the browser's screenshot. Capture each state worth comparing (default, error, empty, dark mode).
   For a UI change, always capture **before and after**: the same screen, same data and window size, once on `main` (or before the edit) and once with the change.
2. **Highlight** what changed on both images, so a reviewer sees it without hunting. Draw boxes over the elements in question, plus one short label each, with Pillow:
   - **Red** on the before image: what is removed, wrong or redundant.
   - **Green** on the after image: what is new or fixed.
   - **Blue** (optional, either image): unchanged context the change relies on.

   ```python
   from PIL import Image, ImageDraw, ImageFont
   im = Image.open("before.png").convert("RGBA"); ov = Image.new("RGBA", im.size); d = ImageDraw.Draw(ov)
   red = (220, 38, 38)
   for box in [(294, 336, 450, 360)]:  # x0, y0, x1, y1 of each element
       d.rounded_rectangle(box, radius=4, fill=red + (45,), outline=red + (255,), width=2)
   out = Image.alpha_composite(im, ov); dd = ImageDraw.Draw(out)
   f = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 15)
   b = dd.textbbox((470, 395), "Repeats the group header", font=f)
   dd.rounded_rectangle((b[0] - 6, b[1] - 4, b[2] + 6, b[3] + 4), radius=4, fill=red)
   dd.text((470, 395), "Repeats the group header", fill="white", font=f)
   out.convert("RGB").save("before-highlighted.png")
   ```
   Open the result and check that the boxes sit on the right elements and labels cover nothing important. Put the pair in the Summary as a `| Before | After |` table.
3. **Hand them over** for upload. GitHub has no API for attaching images to a PR body, and this repo is private, so links to files in the repo (raw.githubusercontent.com) do not render for reviewers. Never commit screenshots to any branch.
   - Save the highlighted images to `~/Desktop/pr-screenshots/<branch>/` with names that say what they show (`inbox-before.png`, `inbox-after.png`).
   - Open the PR with `IMAGE: <filename>` placeholders where each image goes, e.g. `| ![Inbox, before](IMAGE: inbox-before.png) | ![Inbox, after](IMAGE: inbox-after.png) |`.
   - Tell the user the folder path and ask them to edit the PR on github.com and drag each image onto its placeholder. GitHub uploads it and inserts a `user-attachments` link that works in a private repo.
4. **Size** with HTML when a full-width image is too big: `<img src="URL" width="420" alt="Settings with the new Updates card" />`. Write alt text that says what the image proves.

## Merge Danger

- **Door**: two-way when reverting the merge fully undoes it; one-way when it ships something users keep (auto-updates, migrations, deleted data, a public API).
- **Blast Radius**: who or what can be hurt if it is wrong. Follow with bullets for anything a user will notice (a moved menu, a new permission prompt, a cost).

## Credits

Template and Summary visuals adapted from Matt Pocock's `pr` skill (github.com/mattpocock/skills), which builds on Dex Horthy's `show-me` (github.com/humanlayer/skills).
