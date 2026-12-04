"""Extract the invoice fields from the OCR text with Apertus.

Reads `cache/ocr_all.jsonl`, asks the model for one JSON object per invoice (guided by a
JSON schema), checks and normalises it with plain code, and writes:

- `cache/extract/<model>/<id>.json`: the raw response per invoice (reused on reruns);
- `<out>` (default `cache/extractions_<split>.jsonl`): one validated extraction per line.

    uv run python -m src.extract --split train --limit 10
    uv run python -m src.extract --split all --workers 8
"""

from __future__ import annotations

import argparse
import hashlib
import json
import logging
import re
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, timedelta
from pathlib import Path
from typing import Any

from src.llm import REPO_ROOT, LLMConfig, get_client
from utils.models import InvoiceExtraction

logger = logging.getLogger(__name__)

OCR_PATH = REPO_ROOT / "cache" / "ocr_all.jsonl"
CACHE_DIR = REPO_ROOT / "cache" / "extract"

SYSTEM_PROMPT = """\
You read supplier invoices received by Elsinore Research AG (Basel), the CUSTOMER, and \
return the fields a payment needs as one JSON object. The invoice text comes from OCR and \
is in German, French, Italian or English.

Rules:
1. issuer = the VENDOR who issued the invoice. Never Elsinore Research AG (the customer).
2. Copy names, streets, cities and numbers EXACTLY as printed, including typos, accents and \
odd spellings (e.g. "Auttomatisme" stays "Auttomatisme"). Never correct or translate them.
3. number = the invoice number (Rechnung Nr., N° facture, Fattura n., Invoice no.). Not an \
order, customer, delivery note or reference number. Keep leading zeros and separators.
4. Dates as YYYY-MM-DD. Printed dates are day-first (19.07.24 = 2024-07-19). issued_on = \
invoice date.
5. due_on = the due date if one is printed. If only payment terms are printed (e.g. "zahlbar \
innert 30 Tagen", "à 30 jours", "entro 60 giorni", "net 30"), set due_on to null and put the \
number of days in payment_terms_days.
6. currency: "CHF" (also Fr., SFr.) or "EUR" (also €).
7. subtotal = net amount before VAT. total = gross amount to pay, VAT included. Write them \
as plain JSON numbers: 5'450.00 -> 5450.00, 1.234,50 -> 1234.50, 189.- -> 189.
8. payment.iban = the IBAN to pay to, as printed. payment.reference = the payment reference \
printed with the payment details: a 27-digit QR reference or an RF creditor reference \
(RF + digits). It is not the invoice number. null if none is printed.
9. issuer.uid = the vendor's company identifier as printed, e.g. "CHE-476.628.204".
10. issuer.address = the vendor's address: street WITHOUT house number, house_number, zip, \
city as printed (keep suffixes like "Altdorf UR"), country as ISO code (CH, DE, IT, FR, ...).
11. A value that is missing, crossed out, scribbled over or unreadable is null. Never guess \
or invent a value that is not in the text.
Return only the JSON object."""

USER_TEMPLATE = "Invoice {id} ({num_pages} page(s)), OCR text:\n\n{pages}"


def _nullable(schema: dict[str, Any]) -> dict[str, Any]:
    return {"anyOf": [schema, {"type": "null"}]}


_STR = _nullable({"type": "string"})
_NUM = _nullable({"type": "number"})
RESPONSE_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "number": _STR,
        "issued_on": _STR,
        "due_on": _STR,
        "payment_terms_days": _nullable({"type": "integer"}),
        "currency": _nullable({"enum": ["CHF", "EUR"]}),
        "issuer": {
            "type": "object",
            "properties": {
                "name": _STR,
                "address": {
                    "type": "object",
                    "properties": {k: _STR for k in ("street", "house_number", "zip", "city")}
                    | {"country": _STR},
                    "required": ["street", "house_number", "zip", "city", "country"],
                },
                "uid": _STR,
            },
            "required": ["name", "address", "uid"],
        },
        "subtotal": _NUM,
        "total": _NUM,
        "payment": {
            "type": "object",
            "properties": {"iban": _STR, "reference": _STR},
            "required": ["iban", "reference"],
        },
    },
    "required": [
        "number", "issued_on", "due_on", "payment_terms_days", "currency",
        "issuer", "subtotal", "total", "payment",
    ],
}  # fmt: skip

PROMPT_VERSION = hashlib.sha256(
    (SYSTEM_PROMPT + USER_TEMPLATE + json.dumps(RESPONSE_SCHEMA, sort_keys=True)).encode()
).hexdigest()[:10]


# --------------------------------------------------------------------------- prompting


def build_messages(doc: dict[str, Any]) -> list[dict[str, str]]:
    pages = "\n\n".join(
        f"--- page {i} ---\n{text}" for i, text in enumerate(doc["pages_text"], start=1)
    )
    user = USER_TEMPLATE.format(id=doc["id"], num_pages=doc["num_pages"], pages=pages)
    return [{"role": "system", "content": SYSTEM_PROMPT}, {"role": "user", "content": user}]


def call_model(doc: dict[str, Any], config: LLMConfig) -> dict[str, Any]:
    """Ask the model for one invoice; return the raw text and usage."""
    client = get_client(config.base_url, config.api_key)
    started = time.monotonic()
    response = client.chat.completions.create(
        model=config.model,
        messages=build_messages(doc),
        temperature=0,
        seed=0,
        max_tokens=1024,
        response_format={
            "type": "json_schema",
            "json_schema": {"name": "invoice", "schema": RESPONSE_SCHEMA},
        },
    )
    return {
        "id": doc["id"],
        "model": config.model,
        "prompt_version": PROMPT_VERSION,
        "content": response.choices[0].message.content,
        "finish_reason": response.choices[0].finish_reason,
        "usage": response.usage.model_dump() if response.usage else None,
        "latency_s": round(time.monotonic() - started, 2),
    }


# --------------------------------------------------------------------------- post-processing

_DATE_FORMATS = [
    re.compile(r"(?P<y>\d{4})-(?P<m>\d{1,2})-(?P<d>\d{1,2})"),
    re.compile(r"(?P<d>\d{1,2})[./-](?P<m>\d{1,2})[./-](?P<y>\d{2,4})"),
]


def normalize_date(value: Any) -> str | None:
    """A date as YYYY-MM-DD, or None if it cannot be read as one."""
    if not isinstance(value, str):
        return None
    for pattern in _DATE_FORMATS:
        match = pattern.fullmatch(value.strip())
        if match:
            year = int(match["y"])
            year += 2000 if year < 100 else 0
            try:
                return date(year, int(match["m"]), int(match["d"])).isoformat()
            except ValueError:
                return None
    return None


def normalize_amount(value: Any) -> float | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, int | float):
        return float(value)
    if isinstance(value, str):
        cleaned = re.sub(r"[^\d.,-]", "", value.replace("'", "").replace("’", ""))
        if "," in cleaned and "." in cleaned:
            cleaned = cleaned.replace(".", "").replace(",", ".") if cleaned.rfind(",") > cleaned.rfind(".") else cleaned.replace(",", "")  # fmt: skip
        elif "," in cleaned:
            cleaned = cleaned.replace(",", ".")
        try:
            return float(cleaned.rstrip(".-") or "x")
        except ValueError:
            return None
    return None


def _clean_str(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    value = " ".join(value.split())
    return value or None


def postprocess(raw: dict[str, Any]) -> dict[str, Any]:
    """Turn the model's object into a valid `InvoiceExtraction` dict."""
    issuer = raw.get("issuer") or {}
    address = issuer.get("address") or {}
    payment = raw.get("payment") or {}

    issued_on = normalize_date(raw.get("issued_on"))
    due_on = normalize_date(raw.get("due_on"))
    terms = raw.get("payment_terms_days")
    if due_on is None and issued_on and isinstance(terms, int) and 0 < terms <= 365:
        due_on = (date.fromisoformat(issued_on) + timedelta(days=terms)).isoformat()

    country = _clean_str(address.get("country"))
    currency = _clean_str(raw.get("currency"))
    fields = {
        "number": _clean_str(raw.get("number")),
        "issued_on": issued_on,
        "due_on": due_on,
        "currency": currency.upper() if currency else None,
        "issuer": {
            "name": _clean_str(issuer.get("name")),
            "address": {
                "street": _clean_str(address.get("street")),
                "house_number": _clean_str(address.get("house_number")),
                "zip": _clean_str(address.get("zip")),
                "city": _clean_str(address.get("city")),
                "country": country.upper() if country else None,
            },
            "uid": _clean_str(issuer.get("uid")),
        },
        "subtotal": normalize_amount(raw.get("subtotal")),
        "total": normalize_amount(raw.get("total")),
        "payment": {
            "iban": _clean_str(payment.get("iban")),
            "reference": _clean_str(payment.get("reference")),
        },
    }
    # Drop what the scoring model refuses (e.g. a country outside its list).
    if fields["issuer"]["address"]["country"] not in {c.value for c in _countries()}:
        fields["issuer"]["address"]["country"] = None
    if fields["currency"] not in {"CHF", "EUR"}:
        fields["currency"] = None
    return InvoiceExtraction.model_validate(fields).model_dump(mode="json")


def _countries():
    from utils.constants import Country

    return Country


# --------------------------------------------------------------------------- pipeline


def load_ocr(split: str) -> list[dict[str, Any]]:
    docs = [json.loads(line) for line in OCR_PATH.read_text().splitlines() if line.strip()]
    return [d for d in docs if split == "all" or d["split"] == split]


def extract_one(doc: dict[str, Any], config: LLMConfig, refresh: bool) -> dict[str, Any]:
    cache_path = CACHE_DIR / config.model / PROMPT_VERSION / f"{doc['id']}.json"
    if cache_path.is_file() and not refresh:
        response = json.loads(cache_path.read_text())
    else:
        response = call_model(doc, config)
        cache_path.parent.mkdir(parents=True, exist_ok=True)
        cache_path.write_text(json.dumps(response, ensure_ascii=False, indent=1))

    error = None
    try:
        extraction = postprocess(json.loads(response["content"]))
    except (json.JSONDecodeError, TypeError, ValueError) as exc:
        error = f"{type(exc).__name__}: {exc}"
        extraction = InvoiceExtraction().model_dump(mode="json")
    return {
        "id": doc["id"],
        "split": doc["split"],
        "extraction": extraction,
        "error": error,
        "latency_s": response.get("latency_s"),
    }


def run(split: str, limit: int | None, workers: int, refresh: bool, out: Path) -> list[dict]:
    config = LLMConfig.from_env()
    docs = load_ocr(split)[:limit]
    logger.info(
        "Extracting %d docs with %s (prompt %s), %d workers",
        len(docs), config.model, PROMPT_VERSION, workers,
    )  # fmt: skip
    results: dict[str, dict] = {}
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures = {pool.submit(extract_one, doc, config, refresh): doc["id"] for doc in docs}
        for n, future in enumerate(as_completed(futures), start=1):
            doc_id = futures[future]
            try:
                results[doc_id] = future.result()
            except Exception as exc:  # noqa: BLE001 - one failed call must not stop the run
                logger.error("%s failed: %s", doc_id, exc)
                continue
            if n % 25 == 0 or n == len(docs):
                logger.info("%d/%d done", n, len(docs))

    ordered = [results[d["id"]] for d in docs if d["id"] in results]
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in ordered))
    errors = sum(r["error"] is not None for r in ordered)
    logger.info("Wrote %d extractions to %s (%d unparsable)", len(ordered), out, errors)
    return ordered


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--split", choices=["train", "test", "all"], default="train")
    parser.add_argument("--limit", type=int, default=None)
    parser.add_argument("--workers", type=int, default=8)
    parser.add_argument("--refresh", action="store_true", help="ignore cached responses")
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    out = args.out or REPO_ROOT / "cache" / f"extractions_{args.split}.jsonl"
    run(args.split, args.limit, args.workers, args.refresh, out)


if __name__ == "__main__":
    main()
