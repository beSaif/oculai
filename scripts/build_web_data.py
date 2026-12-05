"""Turn the challenge data into the JSON files the web app reads.

    uv run python scripts/build_web_data.py     (or: make web-data)

Reads   data/train.csv                          ground truth for the 400 train invoices
        results/train-finetunedgenerated.csv    the model's answers for the same 400
        results/submission.csv                  the model's answers for the 200 test invoices
        results/val_pathb_82.csv                which train invoices the model never saw in fine-tuning
        data/elsinore.sqlite                    the company database
        cache/ocr_all.jsonl                     page counts
Writes  web/src/data/generated/{train,test,db,heldout}.json

The checks themselves (vendor, blacklist, IBAN, duplicate ...) are not computed here.
They run in the browser (web/src/lib/dataset.ts) so they can re-run when a value is corrected.
"""

import csv
import json
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "src" / "data" / "generated"


def read_csv(path: Path) -> dict[str, tuple[dict, str]]:
    with path.open(newline="", encoding="utf-8") as f:
        return {r["id"]: (json.loads(r["extraction"]), r["disposition"]) for r in csv.DictReader(f)}


def page_counts() -> dict[str, int]:
    pages: dict[str, int] = {}
    cache = ROOT / "cache" / "ocr_all.jsonl"
    if cache.exists():
        with cache.open(encoding="utf-8") as f:
            for line in f:
                rec = json.loads(line)
                pages[rec["id"]] = rec["num_pages"]
    return pages


def write(name: str, data: object) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / name
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{path.relative_to(ROOT)}  {path.stat().st_size / 1024:.0f} KB")


def main() -> None:
    pages = page_counts()
    truth = read_csv(ROOT / "data" / "train.csv")
    train_model = read_csv(ROOT / "results" / "train-finetunedgenerated.csv")
    test_model = read_csv(ROOT / "results" / "submission.csv")

    missing = sorted(set(truth) - set(train_model))
    if missing:
        raise SystemExit(f"{len(missing)} train invoices have no model answer, e.g. {missing[:3]}")

    train = [
        {
            "id": doc,
            "pages": pages.get(doc, 1),
            "truth": truth[doc][0],
            "truthDisp": truth[doc][1],
            "model": train_model[doc][0],
            "modelDisp": train_model[doc][1],
        }
        for doc in sorted(truth)
    ]
    test = [
        {"id": doc, "pages": pages.get(doc, 1), "model": test_model[doc][0], "modelDisp": test_model[doc][1]}
        for doc in sorted(test_model)
    ]

    db = sqlite3.connect(ROOT / "data" / "elsinore.sqlite")
    db.row_factory = sqlite3.Row
    vendors = [dict(r) for r in db.execute("SELECT * FROM vendors ORDER BY vendor_key")]
    blacklist = [dict(r) for r in db.execute("SELECT * FROM blacklist ORDER BY uid, iban")]
    paid = [
        dict(r)
        for r in db.execute(
            "SELECT vendor_key, invoice_number, issued_on, total, currency, paid_on "
            "FROM paid_invoices ORDER BY vendor_key, invoice_number"
        )
    ]

    # The 82 train invoices kept out of fine-tuning: the honest part of any score on train.
    with (ROOT / "results" / "val_pathb_82.csv").open(newline="", encoding="utf-8") as f:
        heldout = sorted(r["id"] for r in csv.DictReader(f))

    write("train.json", train)
    write("heldout.json", heldout)
    write("test.json", test)
    write("db.json", {"vendors": vendors, "blacklist": blacklist, "paid": paid})
    print(f"train {len(train)} · test {len(test)} · vendors {len(vendors)} · blacklist {len(blacklist)} · paid {len(paid)}")


if __name__ == "__main__":
    main()
