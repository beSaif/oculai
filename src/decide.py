"""Decide pay / not_pay with Apertus 70B from the invoice arithmetic prompt.

The prompt lives in `prompts/invoice_decision_prompt.md`. Its SYSTEM PROMPT is filled with
the OCR text of the example invoices (train OCR) and the verified pay examples of
`prompts/pay_examples.json`; the USER TURN carries the invoice's pages as images (the
Keera gateway takes images, not PDF files) followed by its OCR text.

    # decisions for the test split -> submission CSV
    uv run python -m src.decide --split test --workers 6 \
        --ocr ocr_outputs/test/ocr_test_ppocrv6-medium-onnx_det1280_v001_2026-12-04.csv \
        --extractions results/submission.csv --out ocr_outputs/test/submission_v2.csv

Raw responses are cached in `cache/decide/<model>/<prompt_version>/<id>.json`, so a rerun
only calls the model for invoices it has not answered yet.
"""

from __future__ import annotations

import argparse
import base64
import csv
import hashlib
import json
import logging
import re
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any

import openai
import pymupdf

from src.llm import REPO_ROOT, LLMConfig, get_client

logger = logging.getLogger(__name__)

PROMPT_PATH = REPO_ROOT / "prompts" / "invoice_decision_prompt.md"
PAY_EXAMPLES_PATH = REPO_ROOT / "prompts" / "pay_examples.json"
TRAIN_OCR_PATH = REPO_ROOT / "ocr_outputs" / "train" / "ocr_all.jsonl"
CACHE_DIR = REPO_ROOT / "cache" / "decide"
PAGE_DPI = 110

# --------------------------------------------------------------------------- inputs


def ocr_text(pages_text: list[str]) -> str:
    """The OCR text of an invoice as the prompt shows it, one header per page."""
    return "\n\n".join(f"--- page {i} ---\n{t}" for i, t in enumerate(pages_text, start=1))


def load_train_ocr() -> dict[str, list[str]]:
    out = {}
    for line in TRAIN_OCR_PATH.read_text(encoding="utf-8").splitlines():
        if line.strip():
            rec = json.loads(line)
            if rec["split"] == "train":
                out[rec["id"]] = rec["pages_text"]
    return out


def load_ocr_csv(path: Path) -> dict[str, list[str]]:
    """Read an `ocr_outputs/...csv` (columns id, ..., ocr_json) into id -> pages_text."""
    with path.open(encoding="utf-8") as f:
        return {r["id"]: json.loads(r["ocr_json"])["pages_text"] for r in csv.DictReader(f)}


def page_images(pdf_path: Path) -> list[str]:
    """Each page of the PDF as a base64 JPEG data URL."""
    urls = []
    with pymupdf.open(pdf_path) as doc:
        for page in doc:
            jpg = page.get_pixmap(dpi=PAGE_DPI).tobytes("jpg", jpg_quality=80)
            urls.append("data:image/jpeg;base64," + base64.b64encode(jpg).decode())
    return urls


# --------------------------------------------------------------------------- prompt


def _section(template: str, title: str) -> str:
    """The text under a `=====\\nTITLE\\n=====` header, up to the next header."""
    parts = re.split(r"^=+\n(.+?)\n=+\n", template, flags=re.MULTILINE)
    for name, body in zip(parts[1::2], parts[2::2], strict=True):
        if name.strip().startswith(title):
            return body.strip()
    raise ValueError(f"section {title!r} not found in {PROMPT_PATH}")


def _example(doc_id: str, ocr: str, output: dict[str, Any]) -> str:
    return (
        f"<example>\n<ocr_text>\n{ocr}\n</ocr_text>\n<output>\n"
        f"{json.dumps(output, ensure_ascii=False)}\n</output>\n</example>"
    )


def build_system_prompt(train_ocr: dict[str, list[str]], with_pay_examples: bool = True) -> str:
    system = _section(PROMPT_PATH.read_text(encoding="utf-8"), "SYSTEM PROMPT")

    def fill(match: re.Match) -> str:
        return ocr_text(train_ocr[match.group(1)])

    system = re.sub(r"\{\{OCR_TEXT (doc-[0-9a-f]+)\}\}", fill, system)

    head, rest = system.split("<examples>", 1)
    body, tail = rest.split("</examples>", 1)
    body = re.sub(r"\{\{PAY_EXAMPLES:.*?\}\}", "", body, flags=re.DOTALL)
    not_pay = re.findall(r"<example>.*?</example>", body, flags=re.DOTALL)
    pay = []
    if with_pay_examples and PAY_EXAMPLES_PATH.is_file():
        for ex in json.loads(PAY_EXAMPLES_PATH.read_text(encoding="utf-8")):
            pay.append(_example(ex["id"], ocr_text(train_ocr[ex["id"]]), ex["output"]))
    # Mix pay examples in between the not_pay ones, as the template asks.
    mixed: list[str] = []
    step = max(1, round(len(not_pay) / max(1, len(pay))))
    pay_iter = iter(pay)
    for i, ex in enumerate(not_pay):
        mixed.append(ex)
        if (i + 1) % step == 0:
            nxt = next(pay_iter, None)
            if nxt:
                mixed.append(nxt)
    mixed.extend(pay_iter)
    return f"{head}<examples>\n\n" + "\n\n".join(mixed) + f"\n\n</examples>{tail}"


def build_messages(system: str, pages_text: list[str], images: list[str]) -> list[dict[str, Any]]:
    content: list[dict[str, Any]] = [{"type": "image_url", "image_url": {"url": u}} for u in images]
    content.append({
        "type": "text",
        "text": f"<ocr_text>\n{ocr_text(pages_text)}\n</ocr_text>\n\nCheck this invoice and reply with the JSON object.",
    })  # fmt: skip
    return [{"role": "system", "content": system}, {"role": "user", "content": content}]


def prompt_version(system: str) -> str:
    key = system + "json_object" + f"dpi={PAGE_DPI}"
    return hashlib.sha256(key.encode()).hexdigest()[:10]


# --------------------------------------------------------------------------- calling


def parse_output(raw: str | None) -> dict[str, Any] | None:
    """The JSON object of a reply; None unless it holds a pay / not_pay decision."""
    if not raw:
        return None
    match = re.search(r"\{.*\}", raw, flags=re.DOTALL)
    try:
        parsed = json.loads(match.group(0)) if match else None
    except json.JSONDecodeError:
        return None
    if not isinstance(parsed, dict) or parsed.get("decision") not in ("pay", "not_pay"):
        return None
    return parsed


def decide_one(
    doc_id: str, pdf: Path, pages_text: list[str], system: str, config: LLMConfig, cache_dir: Path
) -> dict[str, Any]:
    path = cache_dir / f"{doc_id}.json"
    if path.is_file():
        return json.loads(path.read_text(encoding="utf-8"))
    client = get_client(config.base_url, config.api_key)
    started = time.monotonic()
    response = client.chat.completions.create(
        model=config.model,
        messages=build_messages(system, pages_text, page_images(pdf)),
        temperature=0,
        seed=0,
        max_tokens=1500,
        # Plain JSON mode: a json_schema here makes the gateway emit keys alphabetically, which
        # puts "decision" before the arithmetic the prompt asks to work out first.
        response_format={"type": "json_object"},
    )
    raw = response.choices[0].message.content
    parsed = parse_output(raw)
    rec = {
        "id": doc_id,
        "model": config.model,
        "content": raw,
        "output": parsed,
        "decision": parsed.get("decision") if isinstance(parsed, dict) else None,
        "finish_reason": response.choices[0].finish_reason,
        "usage": response.usage.model_dump() if response.usage else None,
        "latency_s": round(time.monotonic() - started, 2),
    }
    path.write_text(json.dumps(rec, ensure_ascii=False), encoding="utf-8")
    return rec


def decide_many(
    ids: list[str],
    pdf_dir: Path,
    ocr: dict[str, list[str]],
    system: str,
    config: LLMConfig,
    workers: int,
) -> list[dict[str, Any]]:
    cache_dir = CACHE_DIR / config.model / prompt_version(system)
    cache_dir.mkdir(parents=True, exist_ok=True)
    logger.info("prompt version %s, cache %s", prompt_version(system), cache_dir)
    results: dict[str, dict[str, Any]] = {}
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures = {
            pool.submit(decide_one, i, pdf_dir / f"{i}.pdf", ocr[i], system, config, cache_dir): i
            for i in ids
        }
        for n, fut in enumerate(as_completed(futures), start=1):
            doc_id = futures[fut]
            try:
                results[doc_id] = fut.result()
            except (openai.OpenAIError, OSError, ValueError) as error:  # a rerun retries only these
                logger.error("%s failed: %s", doc_id, error)
                results[doc_id] = {"id": doc_id, "decision": None, "error": str(error)}
            if n % 10 == 0 or n == len(ids):
                logger.info("%d/%d decided", n, len(ids))
    return [results[i] for i in ids]


# --------------------------------------------------------------------------- main


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--split", choices=["train", "test"], default="test")
    parser.add_argument(
        "--ocr",
        type=Path,
        help="OCR csv for the split (default for train: ocr_outputs/train/ocr_all.jsonl)",
    )
    parser.add_argument(
        "--extractions",
        type=Path,
        default=REPO_ROOT / "results" / "submission.csv",
        help="CSV whose extraction column goes into the submission",
    )
    parser.add_argument(
        "--out", type=Path, default=REPO_ROOT / "ocr_outputs" / "test" / "submission_v2.csv"
    )
    parser.add_argument("--ids", nargs="*", help="only these invoice ids")
    parser.add_argument("--limit", type=int)
    parser.add_argument("--workers", type=int, default=6)
    parser.add_argument(
        "--no-pay-examples", action="store_true", help="leave out prompts/pay_examples.json"
    )
    args = parser.parse_args()

    config = LLMConfig.from_env()
    train_ocr = load_train_ocr()
    system = build_system_prompt(train_ocr, with_pay_examples=not args.no_pay_examples)
    ocr = load_ocr_csv(args.ocr) if args.ocr else train_ocr
    ids = args.ids or sorted(ocr)
    if args.limit:
        ids = ids[: args.limit]

    records = decide_many(ids, REPO_ROOT / "data" / args.split, ocr, system, config, args.workers)

    version = prompt_version(system)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    raw_path = args.out.with_name(f"{args.out.stem}_decisions_{version}.jsonl")
    with raw_path.open("w", encoding="utf-8") as f:
        for rec in records:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")

    with args.extractions.open(encoding="utf-8") as f:
        extraction = {r["id"]: r["extraction"] for r in csv.DictReader(f)}
    with args.out.open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(["id", "extraction", "disposition"])
        for rec in records:
            writer.writerow([rec["id"], extraction.get(rec["id"], ""), rec.get("decision") or ""])

    missing = [r["id"] for r in records if r.get("decision") not in ("pay", "not_pay")]
    counts = {d: sum(r.get("decision") == d for r in records) for d in ("pay", "not_pay")}
    print(
        json.dumps(
            {
                "out": str(args.out),
                "raw": str(raw_path),
                "prompt_version": version,
                "rows": len(records),
                **counts,
                "no_decision": missing,
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
