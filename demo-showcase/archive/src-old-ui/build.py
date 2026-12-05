"""Builds ../index.html: a single-file HTML replica of the web app plus the demo animation.

Inputs (all in this folder):
  snapshots/*.html  rendered <main> of each screen state, captured from the running app
  snapshots/shell.html  the full <body> (for the sidebar)
  css/*.css         the app's compiled Tailwind CSS and CSS modules
  fonts/*.woff2     IBM Plex (self-hosted by next/font)
  app.js tour.js tour.css   the replica's runtime and the guided demo

Run:  python build.py
"""
import base64, gzip, json, os, re

HERE = os.path.dirname(os.path.abspath(__file__))
SNAP = os.path.join(HERE, "snapshots")
OUT = os.path.join(HERE, "..", "index.html")


def read(p):
    with open(p, encoding="utf-8") as f:
        return f.read()


# ---------- CSS ----------
css = read(os.path.join(HERE, "css", "app.css"))
KEEP_RANGES = ("U+??", "U+100-2BA", "U+2000-2001")  # latin, latin-ext, mono punctuation


def font_face(m):
    block = m.group(0)
    url = re.search(r'url\("\.\./media/([^"]+)"\)', block)
    if not url:
        return block  # the metric fallbacks (local fonts)
    rng = re.search(r"unicode-range:\s*([^;]*)", block)
    if rng and not rng.group(1).strip().startswith(KEEP_RANGES):
        return ""
    data = base64.b64encode(open(os.path.join(HERE, "fonts", url.group(1)), "rb").read()).decode()
    return block.replace(url.group(0), f'url(data:font/woff2;base64,{data})')


css = re.sub(r"@font-face\s*\{[^}]*\}", font_face, css)
for f in sorted(os.listdir(os.path.join(HERE, "css"))):
    if f != "app.css":
        css += "\n" + read(os.path.join(HERE, "css", f))
css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
css = re.sub(r"\n\s*\n+", "\n", css)

# ---------- Shell (sidebar) ----------
shell = read(os.path.join(SNAP, "shell.html"))
header = shell[shell.find("<header"): shell.find("</header>") + 9]
# Upload is merged into the inbox: drop it from the navigation.
header = re.sub(r'<a [^>]*href="/upload"[^>]*>.*?</a>', "", header, flags=re.S)
# The demo has no visible entry point (D starts it): drop the sidebar link.
header = re.sub(r'<a [^>]*href="/demo"[^>]*>.*?</a>', "", header, flags=re.S)
assert "Demo tour" not in header
# New page (only in this file): Pay plan, right after Payment run.
PLAN_LINK = (
    '<a class="flex min-h-[38px] items-center gap-2.5 rounded-lg px-3 text-sm no-underline hover:bg-hover hover:text-ink text-muted" href="/pay-plan">'
    '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" '
    'stroke-linecap="round" stroke-linejoin="round" class="flex-none"><rect x="3" y="5" width="18" height="16" rx="2"></rect>'
    '<path d="M3 10h18"></path><path d="M8 3v4"></path><path d="M16 3v4"></path><path d="M8 15h3"></path><path d="M14 15h2"></path></svg>'
    '<span>Pay plan</span></a>'
)
header = re.sub(r'(<a [^>]*href="/payment-run"[^>]*>.*?</a>)', lambda m: m.group(1) + PLAN_LINK, header, count=1, flags=re.S)
assert 'href="/pay-plan"' in header
wrap_cls = re.search(r'<div class="(min-h-screen[^"]*)"', shell).group(1)
html_cls = "ibm_plex_sans_5c0eebb4-module__5snccq__variable ibm_plex_mono_b8c3c420-module__vGkobG__variable"

# ---------- Snapshots ----------
UPLOAD_BTN = (
    '<button type="button" data-upload="1" class="btn-s box-border inline-flex items-center rounded-lg font-medium" '
    'style="gap:6px;min-height:36px;padding:0 12px;font-size:13px;border:1px solid #d4d4d4;background:#fff;color:#262626">'
    '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" '
    'stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4"></path><path d="m7 9 5-5 5 5"></path>'
    '<path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"></path></svg>Upload</button>'
)

SKIP = {"shell.html", "inbox_all2.html", "inv_checks_iban.html", "upload_8.html", "ven_flagged_1_ov.html", "settings_models.html"}
RENAME = {
    "inv_checks.html": "invd_inv-002",
    "inv_checks_file.html": "invd_inv-002_file",
    "inv_fields.html": "invd_inv-002_fields",
    "inv_json.html": "invd_inv-002_json",
    "settings.html": "settings_models",
}


def clean(name, s):
    s = re.sub(r"<!--.*?-->", "", s, flags=re.S)
    # Wording: "Block" becomes "Reject" (decision button, outcome, stamp, audit).
    s = s.replace("Block &amp; flag", "Reject").replace("Block instead", "Reject instead")
    s = s.replace(">Blocked<", ">Rejected<").replace("Stamp: Blocked", "Stamp: Rejected")
    s = s.replace(" blocked 22871", " rejected 22871").replace("Blocked &amp; flagged", "Rejected")
    if name.startswith("inbox_"):
        s = re.sub(r'<a class="btn-p[^"]*"[^>]*href="/upload">.*?</a>', UPLOAD_BTN, s, flags=re.S)
    return s


snaps = {}
for f in sorted(os.listdir(SNAP)):
    if not f.endswith(".html") or f in SKIP:
        continue
    key = RENAME.get(f, f[:-5])
    snaps[key] = clean(key, read(os.path.join(SNAP, f)))

blob = base64.b64encode(gzip.compress(json.dumps(snaps, ensure_ascii=False).encode("utf-8"), 9)).decode()

# ---------- Page ----------
page = f"""<!DOCTYPE html>
<html lang="en" class="{html_cls}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>To Pay, or Not to Pay</title>
<meta name="description" content="Accounts-payable review: read each invoice and decide whether to pay it. Offline replica of the web app.">
<style>{css}</style>
<style>{read(os.path.join(HERE, "plan.css"))}</style>
<style>{read(os.path.join(HERE, "tour.css"))}</style>
</head>
<body>
<div class="{wrap_cls}" id="shell">{header}<main id="boot" class="mx-auto box-border max-w-[1520px] px-8 pt-6 pb-12"><p class="text-muted">Loading…</p></main><div role="status" aria-live="polite" id="toast" class="pointer-events-none fixed right-4 bottom-6 left-4 z-50 flex justify-center"></div></div>
<script id="snapshots" type="application/octet-stream">{blob}</script>
<script>{read(os.path.join(HERE, "app.js"))}</script>
<script>{read(os.path.join(HERE, "plan.js"))}</script>
<script>{read(os.path.join(HERE, "tour.js"))}</script>
</body>
</html>
"""
with open(OUT, "w", encoding="utf-8", newline="\n") as f:
    f.write(page)
print(f"{len(snaps)} snapshots, {len(blob)//1024} KB data, {len(page)//1024} KB page -> {os.path.normpath(OUT)}")
