"""Builds ../index.html: a single-file, offline replica of the web app (new UI) plus the demo animation.

Inputs (all in this folder):
  capture/screens/*.html  the rendered <main> of each screen state, captured from the running app
  capture/shell.html      the app's full shell (for the sidebar)
  capture/app.css         the app's compiled CSS;  capture/fonts/*.woff2  IBM Plex (next/font)
  capture/order.json      every invoice id in inbox order;  capture/vendors.json  captured vendor rows
  ../../cache/web-pages/  the invoice page images (re-encoded smaller here)
  app.js tour.js tour.css the replica's runtime and the demo animation

Run:  python build.py
"""
import base64, gzip, html, io, json, os, re

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
CAP = os.path.join(HERE, "capture")
PAGES = os.path.join(HERE, "..", "..", "cache", "web-pages")
OUT = os.path.join(HERE, "..", "index.html")


def read(*p):
    with open(os.path.join(*p), encoding="utf-8") as f:
        return f.read()


# ---------- CSS ----------
parts = read(CAP, "app.css").split("\n/* inline */\n")
# Keep the app's own inline styles; drop Next's dev-overlay fonts and the in-app tour's styles.
css = parts[0] + "".join("\n" + p for p in parts[1:] if "__nextjs" not in p and ".t-launch" not in p and "#tour" not in p)
KEEP_RANGES = ("U+??", "U+100-2BA", "U+2000-2001")  # latin, latin-ext, mono punctuation


def font_face(m):
    block = m.group(0)
    url = re.search(r'url\("\.\./media/([^"]+)"\)', block)
    if not url:
        return block
    rng = re.search(r"unicode-range:\s*([^;]*)", block)
    if rng and not rng.group(1).strip().startswith(KEEP_RANGES):
        return ""
    data = base64.b64encode(open(os.path.join(CAP, "fonts", url.group(1)), "rb").read()).decode()
    return block.replace(url.group(0), f'url(data:font/woff2;base64,{data})')


css = re.sub(r"@font-face\s*\{[^}]*\}", font_face, css)
css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
css = re.sub(r"\n\s*\n+", "\n", css)
assert "../media/" not in css
# The Pay plan as it is on main (the web app running here had local edits to it).
if os.path.exists(os.path.join(CAP, "payplan-main.css")):
    css += "\n" + re.sub(r"/\*.*?\*/", "", read(CAP, "payplan-main.css"), flags=re.S)

# ---------- Shell (sidebar) ----------
shell = read(CAP, "shell.html")
# The desktop sidebar (<aside>) and the narrow-screen header that stands in for it.
start = shell.find("<aside") if "<aside" in shell else shell.find("<header")
header = shell[start: shell.find("</header>") + 9]
RAIL = (re.search(r"--rail:\s*(\d+px)", shell[:400]) or [None, "232px"])[1]
header = re.sub(r"<!--.*?-->", "", header, flags=re.S)
meta = json.loads(read(CAP, "meta.json"))
PUBLIC = os.path.join(HERE, "..", "..", "web", "public")
PUB = re.compile(r'src="(/oscar/[^"]+\.(webp|png))"')


def public_uri(path, ext):
    data = base64.b64encode(open(os.path.join(PUBLIC, path.lstrip("/")), "rb").read()).decode()
    return f"data:image/{ext};base64,{data}"


# The sidebar's own pictures (Oscar) go straight into the page.
header = PUB.sub(lambda m: f'src="{public_uri(m.group(1), m.group(2))}"', header)

# ---------- Screens ----------
IMG = re.compile(r'src="/api/docs/(doc-[0-9a-f]+)/page/(\d+)(\?v=photo)?"')
images = set()


def clean(name, s):
    s = re.sub(r"<!--.*?-->", "", s, flags=re.S)

    def img(m):
        key = f"{m.group(1)}/p{m.group(2)}{'-photo' if m.group(3) else ''}"
        images.add(key)
        return f'data-img="{key}"'

    def pub(m):
        images.add("pub:" + m.group(1))
        return f'data-img="pub:{m.group(1)}"'

    s = IMG.sub(img, s)
    s = PUB.sub(pub, s)
    s = re.sub(r'href="/api/docs/[^"]*"', 'href="#" data-pdf="1"', s)
    s = s.replace(' target="_blank"', "")
    if name.startswith("settings_"):
        # Settings has no demo section in this file.
        s = re.sub(r"<li[^>]*>(?:(?!</li>).)*?<span[^>]*>Demo mode</span>.*?</li>", "", s, flags=re.S)
    if name.startswith("payplan"):
        # The Pay plan without its weekly budgets: no week boxes, no bars, no legend for them.
        n = len(s)
        s = re.sub(r'<div class="pp-weeks">.*?</section>', "</section>", s, count=1, flags=re.S)
        assert len(s) < n and "pp-wk" not in s and "pp-legend" not in s, "payplan markup changed"
    return s


screens = {}
for f in sorted(os.listdir(os.path.join(CAP, "screens"))):
    if f.endswith(".html"):
        screens[f[:-5]] = clean(f[:-5], read(CAP, "screens", f))

for k, v in screens.items():
    assert not re.search(r"guided demo|demo tour|demo mode", v, re.I), k


def jpeg(key):
    if key.startswith("pub:"):
        return public_uri(key[4:], key.rsplit(".", 1)[1])
    doc, page = key.split("/")
    im = Image.open(os.path.join(PAGES, doc, page + ".jpg")).convert("RGB")
    if im.width > 1000:
        im = im.resize((1000, round(im.height * 1000 / im.width)), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=58, optimize=True, progressive=True)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


imgs = {k: jpeg(k) for k in sorted(images)}
data = {
    "screens": screens,
    "order": json.loads(read(CAP, "order.json")),
    "vendors": json.loads(read(CAP, "vendors.json")),
}
blob = base64.b64encode(gzip.compress(json.dumps(data, ensure_ascii=False).encode("utf-8"), 9)).decode()

# ---------- Page ----------
page = f"""<!DOCTYPE html>
<html lang="en" class="{meta['html']}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(meta.get('title') or 'Oculai')}</title>
<meta name="description" content="Accounts-payable review: read each invoice and decide whether to pay it. Offline replica of the web app.">
<style>{css}</style>
<style>{read(HERE, "tour.css")}</style>
</head>
<body>
<div style="--rail:{RAIL}" class="{meta['shellClass']}" id="shell">{header}<main id="boot" class="mx-auto box-border max-w-[1520px] px-8 pt-6 pb-12"><p class="text-muted">Loading…</p></main></div>
<script id="snapshots" type="application/octet-stream">{blob}</script>
<script id="images" type="application/json">{json.dumps(imgs)}</script>
<script>{read(HERE, "app.js")}</script>
<script>{read(HERE, "tour.js")}</script>
</body>
</html>
"""
with open(OUT, "w", encoding="utf-8", newline="\n") as f:
    f.write(page)
print(f"{len(screens)} screens, {len(imgs)} images, {len(blob)//1024} KB data, {len(page)//1024} KB page -> {os.path.normpath(OUT)}")
