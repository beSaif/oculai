"""Generate the animated SVGs shown at the top of README.md.

    python docs/readme/build_readme_svgs.py

Writes docs/readme/hero.svg (terminal boot + streamed title) and
docs/readme/pipeline.svg (live pipeline overview). GitHub renders an SVG
embedded with <img> as an image: no JavaScript, but CSS animations play, so
every effect here is a CSS keyframe on a shared loop.
"""

from __future__ import annotations

from pathlib import Path

OUT = Path(__file__).resolve().parent

FONT = ("'JetBrains Mono','SF Mono',SFMono-Regular,ui-monospace,Menlo,Consolas,"
        "'DejaVu Sans Mono','Liberation Mono',monospace")

BG = "#070b09"
PANEL = "#0b120e"
BOX = "#0e1913"
GRID = "#12201a"
WIRE = "#1d3527"
EDGE = "#2c5640"
DIM = "#4d6e5a"
TEXT = "#b9d9c4"
GREEN = "#8ef0b0"
AMBER = "#f0b45e"


def esc(s: str) -> str:
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


class Timeline:
    """One loop of length T seconds; each element gets keyframes in absolute time."""

    def __init__(self, period: float, fade_out_at: float):
        self.T = period
        self.F = fade_out_at
        self.css: list[str] = []
        self.n = 0

    def pct(self, t: float) -> str:
        return f"{max(0.0, min(100.0, t / self.T * 100)):.3f}%"

    def _name(self) -> str:
        self.n += 1
        return f"k{self.n}"

    def appear(self, t: float, dur: float = 0.12, rise: float = 0.0) -> str:
        """Hidden until t, visible until the loop's fade-out. Returns a style attr."""
        k = self._name()
        y0 = f" transform:translateY({rise}px);" if rise else ""
        y1 = " transform:translateY(0);" if rise else ""
        self.css.append(
            f"@keyframes {k}{{0%,{self.pct(t)}{{opacity:0;{y0}}}"
            f"{self.pct(t + dur)},{self.pct(self.F)}{{opacity:1;{y1}}}"
            f"{self.pct(self.F + 0.45)},100%{{opacity:0;{y1}}}}}"
        )
        return f'style="animation:{k} {self.T}s linear infinite"'

    def type_cover(self, t0: float, t1: float, width: float, steps: int) -> str:
        """A background-coloured cover that slides right in steps: a typing effect."""
        k = self._name()
        self.css.append(
            f"@keyframes {k}{{0%,{self.pct(t0)}{{transform:translateX(0);"
            f"animation-timing-function:steps({steps},end)}}"
            f"{self.pct(t1)},100%{{transform:translateX({width:.1f}px)}}}}"
        )
        return f'class="cover" style="animation:{k} {self.T}s linear infinite"'

    def sweep(self, t0: float, t1: float, x0: float, x1: float) -> str:
        """Visible only while moving from x0 to x1 between t0 and t1."""
        k = self._name()
        self.css.append(
            f"@keyframes {k}{{0%,{self.pct(t0)}{{opacity:0;transform:translateX({x0}px)}}"
            f"{self.pct(t0 + 0.01)}{{opacity:1;transform:translateX({x0}px)}}"
            f"{self.pct(t1)}{{opacity:1;transform:translateX({x1}px)}}"
            f"{self.pct(t1 + 0.01)},100%{{opacity:0;transform:translateX({x1}px)}}}}"
        )
        return f'style="animation:{k} {self.T}s linear infinite"'


# --------------------------------------------------------------------- hero

# 5x7 pixel glyphs, '#' = lit.
GLYPHS = {
    "A": [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
    "R": ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
    "T": ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
    "I": ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "#####"],
    "F": ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
    "C": [".####", "#....", "#....", "#....", "#....", "#....", ".####"],
    "L": ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
    "Y": ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
}


def hero() -> str:
    W, H = 1000, 450
    tl = Timeline(period=13.0, fade_out_at=12.2)
    cw = 8.4  # advance of one 14px monospace char
    x0, y = 46, 92
    out: list[str] = []

    # window
    out.append(f'<rect x="12" y="12" width="{W-24}" height="{H-24}" rx="12" fill="{BG}" stroke="{EDGE}"/>')
    out.append(f'<path d="M12 24a12 12 0 0 1 12-12h{W-48}a12 12 0 0 1 12 12v22H12z" fill="#0d1711"/>')
    out.append(f'<line x1="12" y1="46" x2="{W-12}" y2="46" stroke="{WIRE}"/>')
    for i, c in enumerate(("#ff5f57", "#febc2e", "#28c840")):
        out.append(f'<circle cx="{34+i*20}" cy="29" r="6" fill="{c}" opacity=".85"/>')
    out.append(f'<text x="{W/2}" y="34" text-anchor="middle" class="t dim" font-size="12">'
               f'artificialy — bash — 120×32</text>')
    out.append(f'<text x="{W-34}" y="34" text-anchor="end" class="t g blink" font-size="11">● LIVE</text>')

    # typed command
    cmd = "python -m src.pipeline --adapter apertus-artificialy-invoice-classification"
    out.append(f'<text x="{x0}" y="{y}" class="t" font-size="14"><tspan class="g">❯</tspan> '
               f'<tspan class="w">{esc(cmd)}</tspan></text>')
    tx = x0 + 2 * cw
    out.append(f'<rect x="{tx-1}" y="{y-14}" width="{len(cmd)*cw+30}" height="19" fill="{BG}" '
               f'{tl.type_cover(0.4, 2.1, len(cmd)*cw + 12, len(cmd))}/>')

    # streamed boot log
    logs = [
        ("swiss-ai/Apertus-v1.5-8B", "bf16 weights loaded (18.46 GB)"),
        ("Artificialy LoRA", "r=16 · 6 proj targets · 152.1 MiB"),
        ("PP-OCRv6 ONNX", "det + orient + rec · sha256 verified"),
        ("zxing-cpp", "Swiss QR-bill decoder · SPC 0200"),
        ("ElsinoreDB", "140 vendors · 20 blacklisted · 632 paid"),
        ("policy engine", "23 deterministic checks armed"),
    ]
    t = 2.45
    for i, (k, v) in enumerate(logs):
        ly = y + 26 + i * 22
        out.append(f'<g {tl.appear(t, 0.08, rise=4)}><text x="{x0}" y="{ly}" class="t" font-size="13">'
                   f'<tspan class="g">[ OK ]</tspan> <tspan class="w">{esc(k):<26}</tspan>'
                   f'<tspan class="dim"> {esc(v)}</tspan></text></g>')
        t += 0.28

    # big pixel title, printed column by column with a scan head
    title = "ARTIFICIALY"
    px, gap = 10, 2
    adv = 6 * (px + gap)
    tw = len(title) * adv - gap - (px + gap)
    bx = (W - tw - 2 * (px + gap)) / 2  # leave room for the cursor block
    by = 268
    t_title = t + 0.25
    cols = len(title) * 6
    col_dt = 0.028
    shadow, lit = [], []
    for ci, ch in enumerate(title):
        g = GLYPHS[ch]
        for c in range(5):
            gx = bx + ci * adv + c * (px + gap)
            rects_s, rects_l = [], []
            for r in range(7):
                if g[r][c] == "#":
                    gy = by + r * (px + gap)
                    rects_s.append(f'<rect x="{gx+4:.1f}" y="{gy+4}" width="{px}" height="{px}"/>')
                    rects_l.append(f'<rect x="{gx:.1f}" y="{gy}" width="{px}" height="{px}"/>')
            if rects_l:
                ta = t_title + (ci * 6 + c) * col_dt
                st = tl.appear(ta, 0.05)
                shadow.append(f'<g {st}>{"".join(rects_s)}</g>')
                lit.append(f'<g {st}>{"".join(rects_l)}</g>')
    t_end_title = t_title + cols * col_dt
    out.append(f'<g fill="#173a26">{"".join(shadow)}</g>')
    out.append(f'<g fill="{GREEN}" filter="url(#glow)">{"".join(lit)}</g>')
    # cursor block after the title
    cx = bx + len(title) * adv
    out.append(f'<g {tl.appear(t_end_title, 0.05)}><rect class="blink" x="{cx:.1f}" '
               f'y="{by + 6*(px+gap)}" width="{px*2}" height="{px}" fill="{GREEN}"/></g>')
    # scan head
    out.append(f'<rect x="0" y="{by-14}" width="3" height="{7*(px+gap)+24}" fill="{GREEN}" '
               f'opacity=".9" filter="url(#glow)" {tl.sweep(t_title, t_end_title, bx - 6, cx + 4)}/>')

    # subtitle + tagline
    sub = "INVOICE INTELLIGENCE  //  DECISION ENGINE  //  BUILT ON APERTUS"
    sy = by + 7 * (px + gap) + 46
    sw = len(sub) * 8.4
    sx = (W - sw) / 2
    out.append(f'<text x="{sx:.1f}" y="{sy}" class="t dim" font-size="14" letter-spacing="0">{esc(sub)}</text>')
    t_sub = t_end_title + 0.3
    out.append(f'<rect x="{sx-2:.1f}" y="{sy-15}" width="{sw+12:.1f}" height="21" fill="{BG}" '
               f'{tl.type_cover(t_sub, t_sub + 1.2, sw + 14, len(sub))}/>')

    tag_y = sy + 34
    t_tag = t_sub + 1.4
    out.append(f'<g {tl.appear(t_tag, 0.2)}><text x="{W/2}" y="{tag_y}" text-anchor="middle" class="t" '
               f'font-size="15"><tspan class="g">❯</tspan> <tspan class="w">to pay, or not to pay</tspan>'
               f'<tspan class="g"> → </tspan><tspan class="g b">pay</tspan><tspan class="dim"> | </tspan>'
               f'<tspan class="a b">not_pay</tspan></text></g>')

    # faint scanlines over the whole window
    out.append(f'<rect x="12" y="47" width="{W-24}" height="{H-59}" fill="url(#scan)" pointer-events="none"/>')

    out = ['<g clip-path="url(#win)">'] + out + ['</g>']
    defs = f"""<defs>
  <clipPath id="win"><rect x="12" y="12" width="{W-24}" height="{H-24}" rx="12"/></clipPath>
  <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
    <feGaussianBlur stdDeviation="3" result="b"/>
    <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter>
  <pattern id="scan" width="4" height="4" patternUnits="userSpaceOnUse">
    <rect width="4" height="1" fill="#000" opacity=".22"/>
  </pattern>
</defs>"""
    return svg(W, H, defs, tl, out, "Artificialy — terminal boot sequence that prints the project title")


# ----------------------------------------------------------------- pipeline

def pipeline() -> str:
    W, H = 1000, 792
    tl = Timeline(period=12.0, fade_out_at=11.3)
    out: list[str] = []

    out.append(f'<rect x="1" y="1" width="{W-2}" height="{H-2}" rx="10" fill="{BG}" stroke="{WIRE}"/>')
    out.append('<text x="30" y="34" class="t dim" font-size="11" letter-spacing="1.5">ARTIFICIALY / SYSTEM_01</text>')
    out.append(f'<text x="{W-30}" y="34" text-anchor="end" class="t g blink" font-size="11" '
               f'letter-spacing="1.5">■ ENGINE ONLINE</text>')
    out.append('<text x="30" y="70" class="t w b" font-size="24">PIPELINE_OVERVIEW<tspan class="g blink">_</tspan></text>')
    out.append('<text x="30" y="92" class="t dim" font-size="11" letter-spacing="2">'
               'RAW INVOICE  →  STRUCTURED FIELDS  →  PAY / NOT_PAY   ·   DE · FR · IT · EN</text>')

    # diagram panel
    px0, py0, pw, ph = 30, 112, W - 60, 380
    out.append(f'<rect x="{px0}" y="{py0}" width="{pw}" height="{ph}" fill="url(#grid)" stroke="{WIRE}"/>')

    cols = [
        ("01 / INGEST", 50), ("02 / READ", 222), ("03 / EXTRACT", 400),
        ("04 / VALIDATE", 598), ("05 / DECIDE", 790),
    ]
    for label, x in cols:
        out.append(f'<text x="{x}" y="{py0+28}" class="t dim" font-size="11" letter-spacing="1">{label}</text>')

    # boxes: id -> (x, y_center, w, h, title, sub, kind)
    B = {
        "pdf":   (50, 192, 120, 54, "INV_0417", "[ PDF · DE ]", "doc"),
        "scan":  (50, 292, 120, 54, "INV_0522", "[ SCAN · FR ]", "doc"),
        "photo": (50, 392, 120, 54, "INV_0583", "[ PHOTO · IT ]", "doc"),
        "qr":    (222, 192, 138, 50, "SWISS QR", "zxing · SPC 0200", "n"),
        "ocr":   (222, 292, 138, 50, "PP-OCRv6", "ONNX · CPU · offline", "n"),
        "vlm":   (222, 392, 138, 50, "VLM CROPS", "Qwen2.5-VL · opt-in", "n"),
        "lora":  (400, 232, 158, 62, "APERTUS-8B", "+ LoRA r=16 · 15 fields", "llm"),
        "base":  (400, 352, 158, 62, "APERTUS-8B", "base · VAT pass", "llm"),
        "guard": (598, 192, 148, 50, "OCR GUARDS", "snap · VAT math", "n"),
        "ref":   (598, 292, 148, 50, "IBAN · UID · QR", "mod-97 · mod-11 · ref", "n"),
        "db":    (598, 392, 148, 50, "ELSINORE DB", "140v · 23 checks", "n"),
        "pay":   (790, 222, 160, 74, "[ PAY ]", "VERIFIED", "pay"),
        "no":    (790, 362, 160, 74, "[ NOT_PAY ]", "REASON LOGGED", "no"),
    }

    def right(k):
        x, yc, w, _h, *_ = B[k]
        return x + w, yc

    def left(k):
        x, yc, _w, _h, *_ = B[k]
        return x, yc

    edges = [
        ("pdf", "qr", 0), ("pdf", "ocr", 1), ("scan", "ocr", 2), ("scan", "qr", 3),
        ("photo", "ocr", 4), ("photo", "vlm", 5),
        ("qr", "lora", 0), ("ocr", "lora", 1), ("ocr", "base", 2), ("vlm", "lora", 3), ("vlm", "base", 4),
        ("lora", "guard", 0), ("base", "guard", 1), ("base", "db", 2),
        ("db", "pay", 0), ("db", "no", 1),
    ]
    wires, pulses = [], []
    for i, (a, b, lane) in enumerate(edges):
        (ax, ay), (bx, by) = right(a), left(b)
        mx = ax + 12 + lane * 6
        d = f"M{ax} {ay}H{mx}V{by}H{bx}"
        wires.append(f'<path d="{d}"/>')
        length = (mx - ax) + abs(by - ay) + (bx - mx)
        col = AMBER if b == "no" else GREEN
        dur = 1.6 + (i % 4) * 0.35
        delay = -((i * 0.53) % dur)
        pulses.append(
            f'<path d="{d}" stroke="{col}" stroke-dasharray="10 {length:.0f}" '
            f'style="--len:{length+10:.0f}px;animation:flow {dur:.2f}s linear {delay:.2f}s infinite"/>'
        )
    # vertical cascade inside VALIDATE: OCR guards -> IBAN/UID -> ElsinoreDB (no bypass)
    for a, b in (("guard", "ref"), ("ref", "db")):
        x, ya, w, h, *_ = B[a]
        _, yb, _, hb, *_ = B[b]
        cx = x + w / 2
        d = f"M{cx} {ya + h/2}V{yb - hb/2}"
        L = (yb - hb / 2) - (ya + h / 2)
        wires.append(f'<path d="{d}"/>')
        pulses.append(f'<path d="{d}" stroke="{GREEN}" stroke-dasharray="8 {L:.0f}" '
                      f'style="--len:{L+8:.0f}px;animation:flow 1.1s linear infinite"/>')
    # junction dots
    out.append(f'<g fill="none" stroke="{WIRE}" stroke-width="1.5">{"".join(wires)}</g>')
    out.append(f'<g fill="none" stroke-width="2.2" stroke-linecap="round" filter="url(#glow)">{"".join(pulses)}</g>')

    for (x, yc, w, h, title, sub, kind) in B.values():
        y = yc - h / 2
        if kind == "pay":
            out.append(f'<g class="lit-pay"><rect x="{x}" y="{y}" width="{w}" height="{h}" fill="#10291b" '
                       f'stroke="{GREEN}" stroke-width="1.5"/>'
                       f'<text x="{x+w/2}" y="{y+33}" text-anchor="middle" class="t g b" font-size="20">{title}</text>'
                       f'<text x="{x+w/2}" y="{y+55}" text-anchor="middle" class="t g" font-size="10" '
                       f'letter-spacing="1.5" opacity=".8">{sub}</text></g>')
        elif kind == "no":
            out.append(f'<g class="lit-no"><rect x="{x}" y="{y}" width="{w}" height="{h}" fill="#241a0e" '
                       f'stroke="{AMBER}" stroke-width="1.5"/>'
                       f'<text x="{x+w/2}" y="{y+33}" text-anchor="middle" class="t a b" font-size="20">{title}</text>'
                       f'<text x="{x+w/2}" y="{y+55}" text-anchor="middle" class="t a" font-size="10" '
                       f'letter-spacing="1.5" opacity=".8">{sub}</text></g>')
        else:
            stroke = "#3f7a58" if kind == "llm" else EDGE
            fill = "#0f2117" if kind == "llm" else BOX
            out.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{fill}" stroke="{stroke}"/>')
            if kind == "llm":
                out.append(f'<rect x="{x}" y="{y}" width="3" height="{h}" fill="{GREEN}" class="beat"/>')
            out.append(f'<text x="{x+w/2}" y="{yc-3}" text-anchor="middle" class="t w" font-size="12" '
                       f'letter-spacing=".5">{esc(title)}</text>')
            out.append(f'<text x="{x+w/2}" y="{yc+14}" text-anchor="middle" class="t dim" font-size="10">'
                       f'{esc(sub)}</text>')

    out.append(f'<text x="{px0+20}" y="{py0+ph-14}" class="t dim" font-size="10" letter-spacing="1.5">'
               f'SIGNAL ROUTING ACTIVE</text>')
    out.append(f'<text x="{px0+pw-20}" y="{py0+ph-14}" text-anchor="end" class="t dim" font-size="10" '
               f'letter-spacing="1.5">STATUS: <tspan class="g">NOMINAL</tspan></text>')

    # streaming log
    logs = [
        ("01", "Invoice ingested · digital text or desk-photo perspective warp"),
        ("02", "Swiss QR-bill decoded · PP-OCRv6 boxes → tilt-aware layout_v3"),
        ("03", "Pass 1: Apertus-8B + LoRA → 15-field InvoiceExtraction JSON"),
        ("04", "Pass 2: base Apertus-8B, adapter off → printed VAT lines"),
        ("05", "Guards: IBAN mod-97 · UID mod-11 · totals grounded in OCR"),
        ("06", "ElsinoreDB: 23 checks · no reason → pay, any reason → not_pay"),
    ]
    ly0 = py0 + ph + 34
    t = 0.4
    for i, (n, msg) in enumerate(logs):
        yy = ly0 + i * 20
        out.append(f'<g {tl.appear(t, 0.1, rise=4)}><text x="30" y="{yy}" class="t" font-size="12">'
                   f'<tspan class="dim">[{n}]</tspan> <tspan class="g">›</tspan> '
                   f'<tspan class="w">{esc(msg)}</tspan></text></g>')
        t += 0.9
    yy = ly0 + len(logs) * 20
    out.append(f'<g {tl.appear(t, 0.1)}><text x="30" y="{yy}" class="t g b" font-size="12">'
               f'› Awaiting next document <tspan class="blink">█</tspan></text></g>')

    # stat cards
    sy = yy + 22
    stats = [("SOURCE LANGUAGES", "04", "DE · FR · IT · EN"), ("FIELDS EXTRACTED", "15", "InvoiceExtraction"),
             ("POLICY CHECKS", "23", "vs ElsinoreDB"), ("LLM BACKBONE", "8B", "Apertus v1.5 + LoRA")]
    cw_, gap = (W - 60 - 3 * 12) / 4, 12
    for i, (lab, val, sub) in enumerate(stats):
        x = 30 + i * (cw_ + gap)
        out.append(f'<rect x="{x:.1f}" y="{sy}" width="{cw_:.1f}" height="70" fill="{PANEL}" stroke="{WIRE}"/>')
        out.append(f'<text x="{x+14:.1f}" y="{sy+20}" class="t dim" font-size="10" letter-spacing="1.2">{lab}</text>')
        cls = "a" if i == 2 else "g"
        out.append(f'<text x="{x+14:.1f}" y="{sy+50}" class="t {cls} b" font-size="26">{val}</text>')
        out.append(f'<text x="{x+cw_-14:.1f}" y="{sy+50}" text-anchor="end" class="t dim" font-size="10">'
                   f'{esc(sub)}</text>')

    # progress rail
    ry = sy + 90
    out.append(f'<line x1="30" y1="{ry}" x2="{W-30}" y2="{ry}" stroke="{WIRE}" stroke-width="2"/>')
    out.append(f'<line x1="30" y1="{ry}" x2="190" y2="{ry}" stroke="{GREEN}" stroke-width="2" class="rail"/>')
    out.append(f'<text x="30" y="{ry+18}" class="t dim" font-size="9" letter-spacing="1.5">'
               f'RAW DATA → STRUCTURED INTELLIGENCE</text>')
    out.append(f'<text x="{W-30}" y="{ry+18}" text-anchor="end" class="t dim" font-size="9" '
               f'letter-spacing="1.5">SYS_READY</text>')

    extra = f"""
@keyframes flow{{from{{stroke-dashoffset:var(--len)}}to{{stroke-dashoffset:0}}}}
@keyframes rail{{from{{transform:translateX(-170px)}}to{{transform:translateX({W-60}px)}}}}
.rail{{animation:rail 3.2s cubic-bezier(.6,0,.4,1) infinite}}
@keyframes litp{{0%,100%{{opacity:.55}}12%,40%{{opacity:1}}}}
@keyframes litn{{0%,100%{{opacity:.55}}55%,85%{{opacity:1}}}}
.lit-pay{{animation:litp 3s ease-in-out infinite}}
.lit-no{{animation:litn 3s ease-in-out infinite}}
@keyframes beat{{0%,100%{{opacity:.25}}50%{{opacity:1}}}}
.beat{{animation:beat 1.4s ease-in-out infinite}}
@media (prefers-reduced-motion:reduce){{.rail,.lit-pay,.lit-no,.beat{{animation:none}}}}"""
    defs = f"""<defs>
  <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
    <rect width="20" height="20" fill="{PANEL}"/>
    <path d="M20 0H0V20" fill="none" stroke="{GRID}" stroke-width="1"/>
  </pattern>
  <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
    <feGaussianBlur stdDeviation="2" result="b"/>
    <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter>
</defs>"""
    return svg(W, H, defs, tl, out, "Artificialy pipeline overview: ingest, read, extract with Apertus, "
               "validate, decide pay or not_pay", extra)


def svg(W, H, defs, tl: Timeline, body, title, extra_css="") -> str:
    css = f"""
.t{{font-family:{FONT};white-space:pre}}
.w{{fill:{TEXT}}} .dim{{fill:{DIM}}} .g{{fill:{GREEN}}} .a{{fill:{AMBER}}} .b{{font-weight:700}}
@keyframes blink{{0%,49%{{opacity:1}}50%,100%{{opacity:0}}}}
.blink{{animation:blink 1.05s steps(1) infinite}}
{"".join(tl.css)}{extra_css}
@media (prefers-reduced-motion:reduce){{*{{animation:none!important}} .cover{{display:none}}}}
"""
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" '
            f'role="img" aria-label="{esc(title)}">\n<title>{esc(title)}</title>\n'
            f"<style>{css}</style>\n{defs}\n" + "\n".join(body) + "\n</svg>\n")


if __name__ == "__main__":
    (OUT / "hero.svg").write_text(hero(), encoding="utf-8")
    (OUT / "pipeline.svg").write_text(pipeline(), encoding="utf-8")
    print("wrote", OUT / "hero.svg", "and", OUT / "pipeline.svg")
