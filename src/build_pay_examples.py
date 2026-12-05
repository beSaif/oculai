"""Pick verified pay examples for the decision prompt from a run on train pay invoices.

An output is kept only if its arithmetic holds (within 0.05), its stated subtotal and total
equal the ground truth of data/train.csv, and it decides pay with no failed check.

    uv run python -m src.decide --split train --no-pay-examples --ids <pay ids> --out <dir>/boot.csv --extractions data/train.csv
    uv run python -m src.build_pay_examples <dir>/boot_decisions_<version>.jsonl --n 10
"""

import argparse
import csv
import json

from src.llm import REPO_ROOT

TOL = 0.05


def verify(out: dict, gt: dict) -> list[str]:
    problems = []
    close = lambda a, b: a is not None and b is not None and abs(float(a) - float(b)) <= TOL
    if out.get("decision") != "pay" or out.get("failed_checks"):
        problems.append("not a clean pay")
    if not close(out.get("stated_subtotal"), gt.get("subtotal")):
        problems.append("subtotal differs from ground truth")
    if not close(out.get("stated_total"), gt.get("total")):
        problems.append("total differs from ground truth")
    if not close(out.get("line_items_sum"), out.get("stated_subtotal")):
        problems.append("line items do not add up")
    vat = out.get("vat") or []
    for v in vat:
        if not close(v["base"] * v["rate"] / 100, v["stated"]) or not close(
            v["expected"], v["stated"]
        ):
            problems.append(f"vat line {v} wrong")
    if not vat:
        problems.append("no vat line")
    if not close(
        out.get("stated_subtotal", 0) + sum(v["stated"] for v in vat), out.get("subtotal_plus_vat")
    ):
        problems.append("subtotal_plus_vat wrong")
    if not close(out.get("subtotal_plus_vat"), out.get("stated_total")):
        problems.append("total check wrong")
    return problems


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("decisions", help="jsonl written by src.decide")
    parser.add_argument("--n", type=int, default=10)
    parser.add_argument(
        "--ids", nargs="*", help="keep only these ids (in this order), if they verify"
    )
    args = parser.parse_args()
    with (REPO_ROOT / "data" / "train.csv").open(encoding="utf-8") as f:
        gt = {r["id"]: (json.loads(r["extraction"]), r["disposition"]) for r in csv.DictReader(f)}
    kept = []
    with open(args.decisions, encoding="utf-8") as f:
        records = [json.loads(line) for line in f if line.strip()]
    for rec in records:
        ext, disp = gt[rec["id"]]
        problems = ["label is not pay"] if disp != "pay" else verify(rec.get("output") or {}, ext)
        print(rec["id"], "OK" if not problems else "; ".join(problems))
        if not problems:
            out = rec["output"]
            out["reason"] = "Line items, VAT and total all agree."
            kept.append({"id": rec["id"], "output": out})
    if args.ids:
        by_id = {k["id"]: k for k in kept}
        kept = [by_id[i] for i in args.ids if i in by_id]
    kept = kept[: args.n]
    (REPO_ROOT / "prompts" / "pay_examples.json").write_text(
        json.dumps(kept, indent=1, ensure_ascii=False) + "\n"
    )
    print(f"kept {len(kept)} -> prompts/pay_examples.json")


if __name__ == "__main__":
    main()
