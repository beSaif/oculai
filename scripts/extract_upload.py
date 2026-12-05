"""Read one uploaded invoice (PDF, JPG or PNG) on this machine and print what it says as JSON.

    uv run python scripts/extract_upload.py <file> --out-dir <dir>

Writes the pages as p1.png, p2.png, ... into --out-dir and prints one JSON object to stdout:
    {"ok": true, "extraction": {...}, "pages": 2, "method": "text", "model": "qwen2.5:7b"}

How the text is read, best first:
  text    the PDF's own text layer
  ocr     a scan or photo, read with the local PP-OCRv6 ONNX models (models/ppocr), when present
  vision  a scan or photo, sent as page images to the local vision model
  none    the local model is not reachable: every field is null, a person fills them in

The fields come from a local model behind an OpenAI-compatible API (Ollama by default):
EXTRACT_BASE_URL (http://localhost:11434/v1), EXTRACT_MODEL (qwen2.5:7b) and
EXTRACT_VISION_MODEL (qwen2.5vl:7b). A Swiss QR-bill on the pages, when OpenCV can decode it,
overrides the model for IBAN, reference, amount, currency and creditor.

Progress goes to stderr as lines "@stage <name>", so the caller can show where it is.
"""

from __future__ import annotations

import argparse
import base64
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

import cv2
import numpy as np
import pymupdf
from PIL import Image, ImageOps

REPO = Path(__file__).resolve().parent.parent
BASE_URL = os.environ.get("EXTRACT_BASE_URL", "http://localhost:11434/v1").rstrip("/")
TEXT_MODEL = os.environ.get("EXTRACT_MODEL", "qwen2.5:7b")
VISION_MODEL = os.environ.get("EXTRACT_VISION_MODEL", "qwen2.5vl:7b")
LLM_TIMEOUT = float(os.environ.get("EXTRACT_TIMEOUT", "150"))
# The UID of the company the invoices are addressed to (Elsinore Research AG in the challenge data),
# never the issuer's.
OWN_UID = os.environ.get("EXTRACT_OWN_UID", "CHE-030.006.295")
RENDER_DPI = 150
# Fewer characters than this on all pages together is not a usable text layer.
MIN_TEXT_CHARS = 80
COUNTRIES = {
    "CH",
    "LI",
    "DE",
    "AT",
    "FR",
    "MC",
    "BE",
    "LU",
    "NL",
    "IT",
    "SM",
    "IE",
    "ES",
    "PT",
    "FI",
    "MT",
    "GR",
}


def stage(name: str) -> None:
    print(f"@stage {name}", file=sys.stderr, flush=True)


def empty_extraction() -> dict[str, Any]:
    return {
        "number": None,
        "issued_on": None,
        "due_on": None,
        "currency": None,
        "issuer": {
            "name": None,
            "address": {
                "street": None,
                "house_number": None,
                "zip": None,
                "city": None,
                "country": None,
            },
            "uid": None,
        },
        "subtotal": None,
        "total": None,
        "payment": {"iban": None, "reference": None},
    }


# ---------- pages ----------


def kind_of(path: Path) -> str:
    head = path.read_bytes()[:8]
    if head.startswith(b"%PDF"):
        return "pdf"
    if head.startswith(b"\x89PNG"):
        return "png"
    if head.startswith(b"\xff\xd8\xff"):
        return "jpg"
    raise ValueError("Not a PDF, PNG or JPG file.")


def load_pages(path: Path, out_dir: Path) -> tuple[list[np.ndarray], list[str]]:
    """The pages as BGR images (also written to out_dir as p<n>.png) and their text layers."""
    out_dir.mkdir(parents=True, exist_ok=True)
    images: list[np.ndarray] = []
    texts: list[str] = []
    if kind_of(path) == "pdf":
        doc = pymupdf.open(str(path))
        try:
            for i, page in enumerate(doc, start=1):
                texts.append(page.get_text())
                pix = page.get_pixmap(dpi=RENDER_DPI, alpha=False)
                pix.save(str(out_dir / f"p{i}.png"))
                arr = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.h, pix.w, pix.n)
                images.append(
                    cv2.cvtColor(arr, cv2.COLOR_RGB2BGR if pix.n == 3 else cv2.COLOR_GRAY2BGR)
                )
        finally:
            doc.close()
    else:
        im = ImageOps.exif_transpose(Image.open(path)).convert("RGB")
        im.save(out_dir / "p1.png")
        images.append(cv2.cvtColor(np.asarray(im), cv2.COLOR_RGB2BGR))
        texts.append("")
    return images, texts


def usable_text(texts: list[str]) -> bool:
    joined = "".join(texts)
    return len(joined.strip()) >= MIN_TEXT_CHARS and bool(re.search(r"\d", joined))


# ---------- OCR (optional) ----------


def ocr_models_dir() -> Path | None:
    env = os.environ.get("OCR_MODELS_DIR")
    if env:
        return Path(env) if Path(env).is_dir() else None
    # The repo's models/ppocr, or the main checkout's when this runs from a git worktree inside it.
    for parent in [REPO, *REPO.parents]:
        cand = parent / "models" / "ppocr"
        if (cand / "pp-ocrv6-medium-rec-onnx" / "inference.onnx").is_file():
            return cand
    return None


def ocr_pages(images: list[np.ndarray], models: Path) -> str:
    sys.path.insert(0, str(REPO))
    from src.ppocr_onnx import PPOCRv6InvoiceEngine, layout_lines_to_text

    engine = PPOCRv6InvoiceEngine(models_root=models, verify_digests=False)
    parts = []
    for i, img in enumerate(images, start=1):
        parts.append(f"--- page {i} ---\n" + layout_lines_to_text(engine.recognize_image(img)))
    return "\n".join(parts)


# ---------- Swiss QR-bill ----------


def parse_qr_payload(raw: str) -> dict[str, Any] | None:
    """An SPC 0200 Swiss QR-bill payload as fields (creditor, IBAN, amount, currency, reference)."""
    lines = [ln.strip() for ln in raw.replace("\r\n", "\n").split("\n")]
    if len(lines) < 20 or lines[0] != "SPC":
        return None
    try:
        total = round(float(lines[18]), 2) if lines[18] else None
    except ValueError:
        total = None
    addr_type = lines[4]
    street, house, zip_, city = lines[6], lines[7], lines[8], lines[9]
    if addr_type == "K":  # combined address: "street no" and "zip city" lines
        m = re.match(r"^(.*?)\s+(\d+\w?)$", lines[6])
        street, house = (m.group(1), m.group(2)) if m else (lines[6], "")
        m = re.match(r"^(\d{4,5})\s+(.*)$", lines[7])
        zip_, city = (m.group(1), m.group(2)) if m else ("", lines[7])
    return {
        "iban": lines[3] or None,
        "name": lines[5] or None,
        "street": street or None,
        "house_number": house or None,
        "zip": zip_ or None,
        "city": city or None,
        "country": lines[10] or None,
        "total": total,
        "currency": lines[19] or None,
        "reference": (lines[28] or None) if len(lines) > 28 else None,
    }


def read_qr(images: list[np.ndarray]) -> dict[str, Any] | None:
    dets = [cv2.QRCodeDetectorAruco(), cv2.QRCodeDetector()]
    # The payment part sits at the bottom of the last page, usually. Pages are 150 dpi; scans
    # decode more often a little larger.
    for img in reversed(images):
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        for scale in (1.0, 4 / 3, 2.0):
            cand = gray if scale == 1 else cv2.resize(gray, None, fx=scale, fy=scale)
            for det in dets:
                try:
                    text, _, _ = det.detectAndDecode(cand)
                except cv2.error:
                    continue
                if text and text.startswith("SPC"):
                    parsed = parse_qr_payload(text)
                    if parsed:
                        return parsed
    return None


# ---------- the local model ----------

PROMPT = """You read a Swiss supplier invoice and return its fields as JSON.

Return exactly this JSON object, with null for anything not on the invoice:
{
  "number": "invoice number as printed",
  "issued_on": "YYYY-MM-DD",
  "due_on": "YYYY-MM-DD",
  "currency": "CHF or EUR",
  "issuer": {
    "name": "legal name of the company that issued the invoice",
    "address": {"street": "street name only", "house_number": "as written", "zip": "postal code",
                "city": "city", "country": "two-letter code, e.g. CH"},
    "uid": "company UID in the form CHE-nnn.nnn.nnn"
  },
  "subtotal": 0.0,
  "total": 0.0,
  "payment": {"iban": "IBAN to pay to", "reference": "payment reference"}
}

Rules:
- The issuer is the vendor who sends the invoice and gets paid, never the customer it is addressed to.
- subtotal is the net amount before VAT; total is the gross amount to pay, VAT included.
- Amounts are plain numbers: 1'234.50 or 1.234,50 becomes 1234.5.
- If only a payment term is given (e.g. "30 Tage netto"), compute due_on from issued_on.
- The reference is the QR reference (27 digits), an RF creditor reference, or null; never the
  invoice number.
- uid: the issuer's own Swiss CHE number, with MWST/TVA/IVA left out; null when the issuer has none
  (a foreign VAT number is not a uid). Never the UID of the customer the invoice is addressed to.
- Copy values exactly as printed; do not invent anything."""


def post_chat(model: str, content: Any) -> str:
    body = {
        "model": model,
        "temperature": 0,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": PROMPT},
            {"role": "user", "content": content},
        ],
    }
    req = urllib.request.Request(
        f"{BASE_URL}/chat/completions",
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json", "Authorization": "Bearer local"},
    )
    with urllib.request.urlopen(req, timeout=LLM_TIMEOUT) as r:
        data = json.loads(r.read())
    return data["choices"][0]["message"]["content"] or ""


def model_reachable(model: str) -> bool:
    try:
        with urllib.request.urlopen(f"{BASE_URL}/models", timeout=3) as r:
            ids = {m.get("id") for m in json.loads(r.read()).get("data", [])}
        return not ids or model in ids or f"{model}:latest" in ids
    except (urllib.error.URLError, TimeoutError, OSError, ValueError):
        return False


def parse_json(s: str) -> dict[str, Any]:
    s = s.strip()
    s = re.sub(r"^```(?:json)?\s*|\s*```$", "", s)
    try:
        v = json.loads(s)
    except json.JSONDecodeError:
        m = re.search(r"\{.*\}", s, re.DOTALL)
        if not m:
            raise
        v = json.loads(m.group(0))
    if not isinstance(v, dict):
        raise TypeError("The model did not return a JSON object.")
    return v


def image_part(img: np.ndarray, max_side: int = 1280) -> dict[str, Any]:
    h, w = img.shape[:2]
    scale = min(1.0, max_side / max(h, w))
    if scale < 1:
        img = cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
    im = Image.fromarray(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
    buf = io.BytesIO()
    im.save(buf, format="JPEG", quality=85)
    url = "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()
    return {"type": "image_url", "image_url": {"url": url}}


# ---------- normalising ----------


def s_or_none(v: Any) -> str | None:
    if v is None:
        return None
    s = str(v).strip()
    return None if not s or s.lower() in {"null", "none", "n/a", "-", "—"} else s


def norm_date(v: Any) -> str | None:
    s = s_or_none(v)
    if not s:
        return None
    m = re.search(r"(\d{4})-(\d{1,2})-(\d{1,2})", s)
    if m:
        y, mo, d = m.groups()
    else:
        m = re.search(r"(\d{1,2})[./](\d{1,2})[./](\d{2,4})", s)
        if not m:
            return None
        d, mo, y = m.groups()
        if len(y) == 2:
            y = "20" + y
    if not (1 <= int(mo) <= 12 and 1 <= int(d) <= 31):
        return None
    return f"{int(y):04d}-{int(mo):02d}-{int(d):02d}"


def norm_amount(v: Any) -> float | None:
    if v is None or isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return round(float(v), 2)
    s = re.sub(r"[^\d.,'’\-]", "", str(v)).replace("'", "").replace("’", "")
    if not s:
        return None
    if "," in s and "." in s:
        s = (
            s.replace(".", "").replace(",", ".")
            if s.rfind(",") > s.rfind(".")
            else s.replace(",", "")
        )
    elif "," in s:
        s = s.replace(",", ".") if len(s.split(",")[-1]) <= 2 else s.replace(",", "")
    try:
        return round(float(s), 2)
    except ValueError:
        return None


def norm_uid(v: Any) -> str | None:
    s = s_or_none(v)
    if not s:
        return None
    digits = re.sub(r"\D", "", s)
    if re.match(r"^\s*CHE", s, re.IGNORECASE) and len(digits) >= 9:
        d = digits[:9]
        return f"CHE-{d[:3]}.{d[3:6]}.{d[6:]}"
    # Only a Swiss UID counts; a foreign VAT number is not one (as in the challenge's answers).
    return None


def norm_iban(v: Any) -> str | None:
    s = s_or_none(v)
    if not s:
        return None
    s = re.sub(r"[^A-Za-z0-9]", "", s).upper()
    return s if re.match(r"^[A-Z]{2}\d{2}[A-Z0-9]{8,30}$", s) else None


def norm_reference(v: Any) -> str | None:
    s = s_or_none(v)
    if not s:
        return None
    s = re.sub(r"\s", "", s).upper()
    return s or None


def norm_currency(v: Any) -> str | None:
    s = (s_or_none(v) or "").upper()
    if "CHF" in s or s in {"FR", "SFR", "FR."}:
        return "CHF"
    if "EUR" in s or "€" in s:
        return "EUR"
    return None


def norm_country(v: Any) -> str | None:
    s = (s_or_none(v) or "").upper()
    names = {
        "SCHWEIZ": "CH",
        "SUISSE": "CH",
        "SVIZZERA": "CH",
        "SWITZERLAND": "CH",
        "DEUTSCHLAND": "DE",
        "GERMANY": "DE",
        "ÖSTERREICH": "AT",
        "AUSTRIA": "AT",
        "FRANCE": "FR",
        "FRANKREICH": "FR",
        "ITALIA": "IT",
        "ITALY": "IT",
        "ITALIEN": "IT",
        "LIECHTENSTEIN": "LI",
    }
    s = names.get(s, s)
    return s if s in COUNTRIES else None


def normalise(raw: dict[str, Any]) -> dict[str, Any]:
    out = empty_extraction()
    issuer = raw.get("issuer") if isinstance(raw.get("issuer"), dict) else {}
    addr = issuer.get("address") if isinstance(issuer.get("address"), dict) else {}
    pay = raw.get("payment") if isinstance(raw.get("payment"), dict) else {}
    out["number"] = s_or_none(raw.get("number"))
    out["issued_on"] = norm_date(raw.get("issued_on"))
    out["due_on"] = norm_date(raw.get("due_on"))
    out["currency"] = norm_currency(raw.get("currency"))
    out["issuer"]["name"] = s_or_none(issuer.get("name"))
    a = out["issuer"]["address"]
    a["street"] = s_or_none(addr.get("street"))
    a["house_number"] = s_or_none(addr.get("house_number"))
    a["zip"] = s_or_none(addr.get("zip"))
    a["city"] = s_or_none(addr.get("city"))
    a["country"] = norm_country(addr.get("country"))
    # "Rue du Nord 120" in street and no house number: split it.
    m = re.match(r"^(.*\D)\s+(\d+\s?[a-zA-Z]?)$", a["street"] or "")
    if m and not a["house_number"]:
        a["street"], a["house_number"] = m.group(1).strip(), m.group(2).replace(" ", "")
    elif m and m.group(2).replace(" ", "") == a["house_number"]:
        a["street"] = m.group(1).strip()
    # "1 Mill Street" (house number first, as in IE/UK/FR addresses).
    m = re.match(r"^(\d+[a-zA-Z]?),?\s+(\D.*)$", a["street"] or "")
    if m and a["house_number"] in (None, m.group(1)):
        a["house_number"], a["street"] = m.group(1), m.group(2).strip()
    out["issuer"]["uid"] = norm_uid(issuer.get("uid"))
    out["subtotal"] = norm_amount(raw.get("subtotal"))
    out["total"] = norm_amount(raw.get("total"))
    out["payment"]["iban"] = norm_iban(pay.get("iban"))
    out["payment"]["reference"] = norm_reference(pay.get("reference"))
    # A placeholder value copied from the prompt is not a value.
    if out["subtotal"] == 0 and out["total"] not in (None, 0):
        out["subtotal"] = None
    if out["total"] == 0:
        out["total"] = None
    return out


def apply_qr(ext: dict[str, Any], qr: dict[str, Any]) -> list[str]:
    """The QR-bill's values win over the model's. Returns the fields it changed."""
    changed: list[str] = []

    def put(obj: dict[str, Any], key: str, val: Any, label: str) -> None:
        if val is not None and obj.get(key) != val:
            obj[key] = val
            changed.append(label)

    put(ext["payment"], "iban", norm_iban(qr.get("iban")), "iban")
    put(ext["payment"], "reference", norm_reference(qr.get("reference")), "reference")
    put(ext, "total", qr.get("total"), "total")
    put(ext, "currency", norm_currency(qr.get("currency")), "currency")
    a = ext["issuer"]["address"]
    if not ext["issuer"]["name"]:
        put(ext["issuer"], "name", s_or_none(qr.get("name")), "name")
    for k in ("street", "house_number", "zip", "city"):
        if not a.get(k):
            put(a, k, s_or_none(qr.get(k)), k)
    if not a.get("country"):
        put(a, "country", norm_country(qr.get("country")), "country")
    return changed


# ---------- main ----------


def run(path: Path, out_dir: Path) -> dict[str, Any]:
    t0 = time.perf_counter()
    stage("read")
    images, texts = load_pages(path, out_dir)
    result: dict[str, Any] = {
        "ok": True,
        "extraction": empty_extraction(),
        "pages": len(images),
        "method": "none",
        "model": None,
    }
    qr = read_qr(images)
    result["qr"] = qr is not None

    text = ""
    method = "vision"
    if usable_text(texts):
        method = "text"
        text = "\n".join(f"--- page {i} ---\n{t.strip()}" for i, t in enumerate(texts, start=1))
    else:
        models = ocr_models_dir()
        if models:
            try:
                text = ocr_pages(images, models)
                method = "ocr" if usable_text([text]) else "vision"
            except Exception as e:  # noqa: BLE001 - OCR is optional; fall back to the vision model
                print(f"OCR failed: {e}", file=sys.stderr)

    model = VISION_MODEL if method == "vision" else TEXT_MODEL
    if not model_reachable(model):
        result["error"] = f"The local model {model} is not reachable at {BASE_URL}."
        if qr:
            result["qrFields"] = apply_qr(result["extraction"], qr)
        result["seconds"] = round(time.perf_counter() - t0, 1)
        return result

    stage("extract")
    try:
        if method == "vision":
            content: Any = [{"type": "text", "text": "The invoice pages:"}]
            content += [image_part(img) for img in images[:2]]
        else:
            content = "The invoice text:\n\n" + text[:12000]
        raw = post_chat(model, content)
        result["extraction"] = normalise(parse_json(raw))
        if result["extraction"]["issuer"]["uid"] == OWN_UID:
            # The model took the customer's (our own) UID; use the one other CHE number, if any.
            others = {norm_uid(u) for u in re.findall(r"CHE[-\s]?\d{3}\.?\d{3}\.?\d{3}", text)}
            others.discard(OWN_UID)
            result["extraction"]["issuer"]["uid"] = others.pop() if len(others) == 1 else None
        if text:
            # The currency printed on the page beats the model's guess when one clearly dominates.
            chf = len(re.findall(r"\bCHF\b|\bFr\.", text))
            eur = len(re.findall(r"\bEUR\b|€", text))
            if eur > 2 * chf:
                result["extraction"]["currency"] = "EUR"
            elif chf > 2 * eur:
                result["extraction"]["currency"] = "CHF"
        result["method"] = method
        result["model"] = model
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        result["error"] = f"The local model did not answer: {e}"
    except (ValueError, TypeError, KeyError) as e:
        result["error"] = f"The local model's answer could not be read: {e}"

    if qr:
        result["qrFields"] = apply_qr(result["extraction"], qr)
    stage("check")
    result["seconds"] = round(time.perf_counter() - t0, 1)
    return result


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("file", type=Path)
    ap.add_argument("--out-dir", type=Path, required=True)
    args = ap.parse_args()
    try:
        out = run(args.file, args.out_dir)
    except Exception as e:  # noqa: BLE001 - the caller gets a JSON answer whatever happens
        out = {
            "ok": False,
            "error": str(e),
            "extraction": empty_extraction(),
            "pages": 0,
            "method": "none",
            "model": None,
        }
    print(json.dumps(out, ensure_ascii=False))


if __name__ == "__main__":
    main()
