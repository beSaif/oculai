"""Deterministic offline Swiss QR-bill payload extractor using zxing-cpp and PyMuPDF."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import cv2
import numpy as np
import pandas as pd
import pymupdf
import zxingcpp


def parse_swiss_qr_payload(raw_text: str) -> dict[str, Any] | None:
    """Parse an SPC 0200 Swiss QR-bill payload into structured invoice fields."""
    if not raw_text or not raw_text.startswith("SPC"):
        return None
    lines = [ln.strip() for ln in raw_text.replace("\r\n", "\n").split("\n")]
    if len(lines) < 20 or lines[0] != "SPC":
        return None

    raw_amt = lines[18] if len(lines) > 18 else ""
    try:
        total = round(float(raw_amt), 2) if raw_amt else None
    except ValueError:
        total = None

    return {
        "iban": lines[3] or None,
        "issuer_name": lines[5] or None,
        "street": lines[6] or None,
        "house_number": lines[7] or None,
        "zip": lines[8] or None,
        "city": lines[9] or None,
        "country": lines[10] or None,
        "total": total,
        "currency": lines[19] or None,
        "reference_type": lines[27] if len(lines) > 27 else None,
        "reference": (lines[28] or None) if len(lines) > 28 else None,
    }


def extract_swiss_qr_from_pdf(pdf_path: Path) -> tuple[str | None, dict[str, Any] | None]:
    """Scan all pages of a PDF at 200/300 DPI with multi-thresholding for a Swiss QR-bill."""
    doc = pymupdf.open(str(pdf_path))
    try:
        for page in doc:
            for dpi in (200, 300):
                pix = page.get_pixmap(dpi=dpi)
                arr = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.h, pix.w, pix.n)
                gray = (
                    arr[:, :, 0]
                    if pix.n == 1
                    else cv2.cvtColor(
                        arr, cv2.COLOR_RGBA2GRAY if pix.n == 4 else cv2.COLOR_RGB2GRAY
                    )
                )
                roi = gray[gray.shape[0] // 2 :, :]
                cands = [gray, roi]
                if dpi == 300:
                    cands.extend(
                        [
                            cv2.threshold(roi, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[1],
                            cv2.adaptiveThreshold(
                                roi, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 41, 10
                            ),
                            cv2.GaussianBlur(roi, (0, 0), 1.0),
                        ]
                    )
                for img in cands:
                    for b in zxingcpp.read_barcodes(img):
                        parsed = parse_swiss_qr_payload(b.text)
                        if parsed is not None:
                            return b.text, parsed
    finally:
        doc.close()
    return None, None


def format_qr_evidence_block(qr: dict[str, Any]) -> str:
    """Format parsed QR-bill fields cleanly as OCR supplement text for Apertus."""
    lines = [
        "[SWISS_QR_BILL_DECODED]",
        f"issuer.name: {qr.get('issuer_name')}",
        f"issuer.address.street: {qr.get('street')}",
        f"issuer.address.house_number: {qr.get('house_number')}",
        f"issuer.address.zip: {qr.get('zip')}",
        f"issuer.address.city: {qr.get('city')}",
        f"issuer.address.country: {qr.get('country')}",
        f"currency: {qr.get('currency')}",
        f"total: {qr.get('total')}",
        f"payment.iban: {qr.get('iban')}",
        f"payment.reference: {qr.get('reference')}",
    ]
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Extract Swiss QR-bill payloads for all train & test PDFs."
    )
    parser.add_argument("--data-dir", type=Path, default=Path("data"))
    parser.add_argument("--out-file", type=Path, default=Path("cache/qr_all.jsonl"))
    args = parser.parse_args()

    manifest = [
        json.loads(l)
        for l in Path("cache/manifest.jsonl").read_text(encoding="utf-8").splitlines()
        if l.strip()
    ]
    train_df = pd.read_csv(args.data_dir / "train.csv", dtype=str, keep_default_na=False)
    gold_map = {r["id"]: json.loads(r["extraction"]) for _, r in train_df.iterrows()}

    counts: dict[str, int] = {"train": 0, "test": 0}
    train_checks, train_diffs = 0, 0
    args.out_file.parent.mkdir(parents=True, exist_ok=True)

    with args.out_file.open("w", encoding="utf-8") as f:
        for rec in manifest:
            did, split = rec["id"], rec["split"]
            pdf_path = args.data_dir / split / f"{did}.pdf"
            raw_qr, parsed = extract_swiss_qr_from_pdf(pdf_path)
            if parsed is not None:
                counts[split] = counts.get(split, 0) + 1
                if did in gold_map:
                    g = gold_map[did]
                    ga = g["issuer"]["address"]
                    pairs = [
                        (parsed["iban"], g["payment"]["iban"]),
                        (parsed["issuer_name"], g["issuer"]["name"]),
                        (parsed["street"], ga["street"]),
                        (parsed["house_number"], ga["house_number"]),
                        (parsed["zip"], ga["zip"]),
                        (parsed["city"], ga["city"]),
                        (parsed["country"], ga["country"]),
                        (parsed["currency"], g["currency"]),
                        (parsed["total"], g["total"]),
                        (parsed["reference"], g["payment"]["reference"]),
                    ]
                    for qv, gv in pairs:
                        train_checks += 1
                        if qv != gv:
                            train_diffs += 1
            f.write(
                json.dumps(
                    {
                        "id": did,
                        "split": split,
                        "has_qr": parsed is not None,
                        "qr": parsed,
                        "raw_qr": raw_qr,
                    },
                    ensure_ascii=False,
                )
                + "\n"
            )

    print(
        json.dumps(
            {"counts": counts, "train_checks": train_checks, "train_diffs": train_diffs}, indent=2
        )
    )


if __name__ == "__main__":
    main()
