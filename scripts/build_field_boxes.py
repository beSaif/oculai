"""Find where each extracted value is printed, so the web app can point at it on the page.

    uv run python scripts/build_field_boxes.py     (or: make web-layout, after build_doc_layout.py)

Reads   cache/layout/<id>.json                    text lines with boxes (scripts/build_doc_layout.py)
        web/src/data/generated/{train,test}.json  the values shown: the answer on train, the model's on test
Writes  web/src/data/generated/boxes.json         per invoice: page shapes, and one box per value found

A value is looked for in the text the OCR read, in the forms it can be printed in (dates in several
formats and languages, amounts with ' or space as thousands separator, IBAN in groups of four ...).
When it is printed more than once, the words around it decide (\"Total\" next to the total, ...).
A value that is not found gets no box; the app then shows no highlight for it.
"""

from __future__ import annotations

import json
import re
import unicodedata
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LAYOUT = ROOT / "cache" / "layout"
GEN = ROOT / "web" / "src" / "data" / "generated"

Box = tuple[float, float, float, float]


def fold(s: str) -> str:
    """Lower case without accents, so 'Échéance' and 'echeance' match."""
    return "".join(
        c for c in unicodedata.normalize("NFKD", s.lower()) if not unicodedata.combining(c)
    )


# ---------- where a span of a line sits on the page ----------


def span_box(line: dict, s: int, e: int) -> Box:
    """The box of characters s..e of a line: from the word boxes when there are, else in proportion."""
    words = [w for w in line.get("w", []) if w[0] < e and w[1] > s]
    if words:
        return (
            min(w[2] for w in words),
            min(w[3] for w in words),
            max(w[4] for w in words),
            max(w[5] for w in words),
        )
    x1, y1, x2, y2 = line["b"]
    n = max(len(line["t"]), 1)
    return (x1 + (x2 - x1) * s / n, y1, x1 + (x2 - x1) * e / n, y2)


class Hit:
    def __init__(self, page: int, li: int, line: dict, s: int, e: int):
        self.page, self.li, self.line, self.s, self.e = page, li, line, s, e
        self.box = span_box(line, s, e)
        self.score = 0.0

    def key(self) -> tuple:
        # Best score first, then the earliest on the paper.
        return (-self.score, self.page, round(self.box[1], 3), self.box[0])


def compact(text: str) -> tuple[str, list[int]]:
    """Upper-case letters and digits only, with where each came from in the text."""
    out, idx = [], []
    for i, ch in enumerate(text):
        if ch.isalnum():
            out.append(ch.upper())
            idx.append(i)
    return "".join(out), idx


def near_eq(a: str, b: str, errors: int) -> bool:
    return len(a) == len(b) and sum(x != y for x, y in zip(a, b)) <= errors


def find_compact(
    pages: list[dict], needle: str, errors: int = 0, bounded: bool = True
) -> list[Hit]:
    """Occurrences of an alphanumeric value, whatever spaces, dots or dashes are printed inside it."""
    needle = re.sub(r"[^0-9A-Z]", "", needle.upper())
    if not needle:
        return []
    hits = []
    for p, page in enumerate(pages):
        for li, line in enumerate(page["lines"]):
            text = line["t"]
            c, idx = compact(text)
            n = len(needle)
            for i in range(len(c) - n + 1):
                if not (
                    c[i : i + n] == needle or (errors and near_eq(c[i : i + n], needle, errors))
                ):
                    continue
                s, e = idx[i], idx[i + n - 1] + 1
                if bounded and (
                    (s > 0 and text[s - 1].isalnum()) or (e < len(text) and text[e].isalnum())
                ):
                    continue
                hits.append(Hit(p, li, line, s, e))
    return hits


def find_text(pages: list[dict], needle: str) -> list[Hit]:
    """Occurrences of a word or phrase, ignoring case, accents and the spacing between words."""
    words = fold(needle).split()
    if not words:
        return []
    rx = re.compile(r"(?<![0-9a-z])" + r"\s*".join(re.escape(w) for w in words) + r"(?![0-9a-z])")
    hits = []
    for p, page in enumerate(pages):
        for li, line in enumerate(page["lines"]):
            # fold() keeps the length for the scripts on these invoices; if not, skip the line.
            f = fold(line["t"])
            if len(f) != len(line["t"]):
                continue
            hits += [Hit(p, li, line, m.start(), m.end()) for m in rx.finditer(f)]
    return hits


def find_tokens(pages: list[dict], rx: re.Pattern, parse, want) -> list[Hit]:
    hits = []
    for p, page in enumerate(pages):
        for li, line in enumerate(page["lines"]):
            for m in rx.finditer(line["t"]):
                if parse(m) == want:
                    hits.append(Hit(p, li, line, m.start(), m.end()))
    return hits


# ---------- amounts and dates in their printed forms ----------

AMOUNT = re.compile(
    r"(?<![\d.,'’])\d{1,3}(?:(?:['’   ]|[.,](?=\d{3}(?!\d)))\d{3})*(?:[.,]\d{1,2}|\.[-–]{1,2})?(?![\d'’])|(?<![\d.,'’])\d+(?:[.,]\d{1,2})?(?![\d'’])"
)


def parse_amount(m: re.Match) -> float | None:
    s = re.sub(r"['’   ]", "", m.group(0))
    s = re.sub(r"\.[-–]+$", "", s)
    dec = re.search(r"[.,](\d{1,2})$", s)
    if dec:
        whole = re.sub(r"[.,]", "", s[: dec.start()])
        s = f"{whole}.{dec.group(1)}"
    else:
        s = re.sub(r"[.,]", "", s)
    try:
        return round(float(s), 2)
    except ValueError:
        return None


MONTHS = {
    1: "janvier january januar jan gennaio genn jänner janv",
    2: "fevrier february februar feb febbraio fev fevr",
    3: "mars march marz mar marzo",
    4: "avril april apr aprile avr",
    5: "mai may maggio",
    6: "juin june juni jun giugno",
    7: "juillet july juli jul luglio juil",
    8: "aout august aug agosto",
    9: "septembre september sept sep settembre",
    10: "octobre october oktober oct okt ottobre",
    11: "novembre november nov",
    12: "decembre december dezember dec dez dicembre",
}
MONTH = {w: n for n, ws in MONTHS.items() for w in ws.split()}
MW = "|".join(sorted(MONTH, key=len, reverse=True))
DATE = re.compile(
    rf"(?<!\d)(\d{{4}})-(\d{{1,2}})-(\d{{1,2}})(?!\d)"
    rf"|(?<!\d)(\d{{1,2}})\s?[./-]\s?(\d{{1,2}})\s?[./-]\s?(\d{{4}}|\d{{2}})(?!\d)"
    rf"|(?<!\d)(\d{{1,2}})(?:\.|er)?\s*({MW})\.?\s*(\d{{4}})(?!\d)"
    rf"|(?<![a-z])({MW})\.?\s*(\d{{1,2}}),?\s*(\d{{4}})(?!\d)"
)


def parse_date(m: re.Match) -> str | None:
    g = m.groups()
    try:
        if g[0]:
            y, mo, d = int(g[0]), int(g[1]), int(g[2])
        elif g[3]:
            d, mo, y = int(g[3]), int(g[4]), int(g[5])
            y += 2000 if y < 100 else 0
        elif g[6]:
            d, mo, y = int(g[6]), MONTH[g[7]], int(g[8])
        else:
            mo, d, y = MONTH[g[9]], int(g[10]), int(g[11])
        return date(y, mo, d).isoformat()
    except (ValueError, KeyError):
        return None


def find_date(pages: list[dict], iso: str) -> list[Hit]:
    # Month names are matched on folded text, which keeps the length (see find_text).
    hits = []
    for p, page in enumerate(pages):
        for li, line in enumerate(page["lines"]):
            f = fold(line["t"])
            if len(f) != len(line["t"]):
                f = line["t"].lower()
            hits += [
                Hit(p, li, line, m.start(), m.end())
                for m in DATE.finditer(f)
                if parse_date(m) == iso
            ]
    return hits


# ---------- the words around a value ----------


def context(pages: list[dict], h: Hit) -> tuple[str, str]:
    """The text on the same row as the value, and the text just above it (table headers)."""
    x1, y1, x2, y2 = h.box
    ht = max(y2 - y1, 0.004)
    cy = (y1 + y2) / 2
    row, above = [], []
    for ln in pages[h.page]["lines"]:
        bx1, by1, bx2, by2 = ln["b"]
        if by1 <= cy <= by2 or y1 <= (by1 + by2) / 2 <= y2:
            row.append((bx1, ln["t"]))
        elif by2 <= y1 and y1 - by2 < 2.5 * ht and bx1 < x2 + 0.05 and bx2 > x1 - 0.05:
            above.append((bx1, ln["t"]))
    return fold(" ".join(t for _, t in sorted(row))), fold(" ".join(t for _, t in sorted(above)))


# Matched on the folded text with spaces removed: OCR often drops them ("TOTALHT", "N°FACTURE").
# Per field: words that name it surely, and words that only hint at it.
KEYWORDS: dict[str, tuple[str, str]] = {
    "total": (
        r"total|gesamt|apayer|zuzahlen|zahlbetrag|amountdue|importo|endbetrag",
        r"montant|betrag|summe",
    ),
    "subtotal": (
        r"soustotal|subtotal|zwischensumme|netto|totalht|montantht|horstaxe|horstva|imponibile|totaleparziale|ohnemwst|excl|net(?:amount|total)",
        r"base",
    ),
    "number": (r"facture|rechnung|invoice|fattura|n°|nr\.?|numero|nummer", r"no\.?|num"),
    "issued_on": (
        r"datedefacturation|datefacture|rechnungsdatum|datafattura|invoicedate|issued|emise|emission",
        r"date|datum|data|vom|del",
    ),
    "due_on": (
        r"echeance|fallig|zahlbar|due|scadenza|payable|payeravant|zahlungsfrist|entro",
        r"delai|termine|bis",
    ),
}
VAT_WORDS = r"tva|mwst|vat|iva|taxe|steuer"
# The payment slip at the bottom repeats most values; the invoice itself is the better place to point at.
SLIP = r"recepisse|sectionpaiement|empfangsschein|zahlteil|ricevuta|sezionepagamento|receipt|paymentpart"


def squash(s: str) -> str:
    return re.sub(r"[\s'’-]", "", s)


def slip_top(page: dict) -> float:
    ys = [ln["b"][1] for ln in page["lines"] if re.search(SLIP, squash(fold(ln["t"])))]
    return min(ys) if ys else 2.0


def kw_score(field: str, text: str) -> float:
    strong, weak = KEYWORDS[field]
    return 2.0 if re.search(strong, text) else 1.0 if re.search(weak, text) else 0.0


def rank(pages: list[dict], hits: list[Hit], field: str) -> Hit | None:
    if not hits:
        return None
    for h in hits:
        if field not in ("iban", "reference") and h.box[1] >= slip_top(pages[h.page]):
            h.score -= 1
        if field not in KEYWORDS:
            continue
        row, above = (squash(t) for t in context(pages, h))
        h.score += max(kw_score(field, row), 0.75 * kw_score(field, above))
        if field == "total":
            if re.search(KEYWORDS["subtotal"][0], row) or re.search(VAT_WORDS, row):
                h.score -= 1.5
            h.score += min((h.box[3] - h.box[1]) * 60, 1)  # the total is often printed larger
        if field in ("issued_on", "due_on"):
            other = "due_on" if field == "issued_on" else "issued_on"
            if kw_score(other, row) > kw_score(field, row):
                h.score -= 1
    return min(hits, key=Hit.key)


def nearest(hits: list[Hit], to: Hit | None) -> Hit | None:
    """The occurrence closest to another value, for the parts of an address."""
    if not hits:
        return None
    if to is None:
        return min(hits, key=Hit.key)
    same = [h for h in hits if h.page == to.page] or hits

    def dist(h: Hit) -> float:
        dy = h.box[1] - to.box[1]
        # Below the anchor is where the rest of an address goes.
        return (
            abs(dy)
            + (0.5 if dy < -0.002 else 0)
            + abs(h.box[0] - to.box[0]) * 0.3
            + (5 if h.page != to.page else 0)
        )

    return min(same, key=dist)


COUNTRY = {
    "CH": "Suisse|Schweiz|Svizzera|Switzerland",
    "DE": "Deutschland|Allemagne|Germania|Germany",
    "FR": "France|Frankreich|Francia",
    "IT": "Italia|Italie|Italien|Italy",
    "AT": "Osterreich|Autriche|Austria",
    "LI": "Liechtenstein",
    "BE": "Belgique|Belgien|Belgio|Belgium",
    "NL": "Pays-Bas|Niederlande|Paesi Bassi|Netherlands",
    "ES": "Espagne|Spanien|Spagna|Spain|Espana",
    "GB": "Royaume-Uni|United Kingdom|UK",
    "US": "USA|United States|Etats-Unis",
}


def locate(pages: list[dict], v: dict) -> dict[str, Hit]:
    """Where each value of one invoice is printed."""
    out: dict[str, Hit] = {}
    iss = v["issuer"]
    addr = iss["address"]

    def put(k: str, h: Hit | None):
        if h:
            out[k] = h

    if iss["name"]:
        hits = find_text(pages, iss["name"])
        for h in hits:
            # The name alone on its line is the letterhead.
            h.score += 1 if len(h.line["t"].strip()) <= len(iss["name"]) + 4 else 0
        put("name", rank(pages, hits, "name"))
    if iss["uid"]:
        put("uid", rank(pages, find_compact(pages, iss["uid"], errors=1), "uid"))
    name = out.get("name")
    if addr["street"]:
        put("street", nearest(find_text(pages, addr["street"]), name))
    st = out.get("street")
    if addr["house_number"]:
        hits = find_text(pages, addr["house_number"])
        if st:
            hits = [h for h in hits if h.page == st.page and h.li == st.li and h.s >= st.e] or hits
        put("house_number", nearest(hits, st))
    if addr["zip"]:
        put("zip", nearest(find_compact(pages, addr["zip"]), st or name))
    zp = out.get("zip")
    if addr["city"]:
        hits = find_text(pages, addr["city"])
        if zp:
            hits = [h for h in hits if h.page == zp.page and h.li == zp.li] or hits
        put("city", nearest(hits, zp or st or name))
    if addr["country"]:
        names = COUNTRY.get(addr["country"], "")
        hits = [h for n in names.split("|") if n for h in find_text(pages, n)]
        put("country", nearest(hits, out.get("city") or zp))

    if v["number"]:
        put("number", rank(pages, find_compact(pages, v["number"]), "number"))
    for k in ("issued_on", "due_on"):
        if v[k]:
            put(k, rank(pages, find_date(pages, v[k]), k))
    for k in ("subtotal", "total"):
        if v[k] is not None:
            want = round(float(v[k]), 2)
            put(k, rank(pages, find_tokens(pages, AMOUNT, parse_amount, want), k))
    if v["currency"]:
        words = ["CHF", "Fr", "SFr"] if v["currency"] == "CHF" else ["EUR", "€"]
        hits = [
            h
            for w in words
            for h in (
                find_text(pages, w)
                if w != "€"
                else find_tokens(pages, re.compile("€"), lambda m: 1, 1)
            )
        ]
        put("currency", nearest(hits, out.get("total")))
    pay = v["payment"]
    if pay["iban"]:
        put("iban", rank(pages, find_compact(pages, pay["iban"], errors=2), "iban"))
    if pay["reference"]:
        put("reference", rank(pages, find_compact(pages, pay["reference"], errors=2), "reference"))
    return out


# ---------- the web app's file ----------

FLAT = {
    "name": ("issuer", "name"),
    "uid": ("issuer", "uid"),
    "street": ("issuer", "address", "street"),
    "house_number": ("issuer", "address", "house_number"),
    "zip": ("issuer", "address", "zip"),
    "city": ("issuer", "address", "city"),
    "country": ("issuer", "address", "country"),
    "number": ("number",),
    "issued_on": ("issued_on",),
    "due_on": ("due_on",),
    "currency": ("currency",),
    "subtotal": ("subtotal",),
    "total": ("total",),
    "iban": ("payment", "iban"),
    "reference": ("payment", "reference"),
}


def get(v: dict, path: tuple) -> object:
    for p in path:
        v = v[p]
    return v


def r3(x: float) -> float:
    return round(x, 3)


def main() -> None:
    recs = []
    for split in ("train", "test"):
        recs += json.loads((GEN / f"{split}.json").read_text(encoding="utf-8"))
    out: dict[str, dict] = {}
    found: dict[str, list[int]] = {k: [0, 0] for k in FLAT}
    missing_layout = 0
    for rec in recs:
        path = LAYOUT / f"{rec['id']}.json"
        if not path.exists():
            missing_layout += 1
            continue
        lay = json.loads(path.read_text(encoding="utf-8"))
        pages = lay["pages"]
        v = rec.get("truth") or rec["model"]
        hits = locate(pages, v)
        for k, p in FLAT.items():
            if get(v, p) is not None:
                found[k][1] += 1
                found[k][0] += k in hits
        pg = []
        for page in pages:
            d: dict = {"a": round(page["h"] / page["w"], 4)}
            if "photo" in page:
                d["photo"] = {
                    "a": round(page["photo"]["h"] / page["photo"]["w"], 4),
                    "H": page["photo"]["H"],
                }
            pg.append(d)
        out[rec["id"]] = {
            "pg": pg,
            "f": {
                k: [h.page, r3(h.box[0]), r3(h.box[1]), r3(h.box[2]), r3(h.box[3])]
                for k, h in hits.items()
            },
        }
    path = GEN / "boxes.json"
    path.write_text(json.dumps(out, separators=(",", ":")) + "\n", encoding="utf-8")
    print(
        f"{path.relative_to(ROOT)}  {path.stat().st_size / 1024:.0f} KB  · {len(out)} invoices, {missing_layout} without layout yet"
    )
    for k, (a, n) in found.items():
        print(f"  {k:<13} {a:>4}/{n:<4} {100 * a / max(n, 1):5.1f}%")


if __name__ == "__main__":
    main()
