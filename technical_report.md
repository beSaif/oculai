# Technical report — OculAI, Team Invincibles

Full 6-page camera-ready PDF report: [`TeamInvincibles_Report.pdf`](TeamInvincibles_Report.pdf) ([LaTeX source](docs/report/technical_report.tex)).

- **Challenge partner:** Artificialy
- **Challenge:** To Pay, or Not to Pay, that is the question
- **Event:** On-site Basel
- **Team:** Team Invincibles — Vaibhav Motwani, Rishyanth Reddy Mekala, Yassine Cherbib, Saifudeen Kolikara, Jumainah Khan
- **Demo / Repository:** https://github.com/beSaif/artificialy (`web/` portal + `demo/`)
- **HF Adapter:** https://huggingface.co/RishyanthReddy/apertus-artificialy-invoice-classification
- **HF Eval & Web Suite:** https://huggingface.co/datasets/RishyanthReddy/artificialy-invoice-classification-eval

## 1. Summary

OculAI separates local CPU document sight (`PP-OCRv6` ONNX, `zxing-cpp` Swiss QR-Bill decoding, tilt-aware `layout_v3`), a contrastively LoRA-aligned `swiss-ai/Apertus-v1.5-8B` extraction pass, an isolated adapter-disabled base-model VAT pass (`disable_adapter()`, `+0 GB` VRAM switch), deterministic OCR-grounding guards (`_safe_postprocess`), and 23 SQLite compliance checks against `ElsinoreDB`.

In the vendor-disjoint Elsinore evaluation, Apertus-8B v3 approved 84 of 85 valid payments and held 114 of 115 invoices that required refusal. Within v3, grounding and ledger checks with Stage 2 VAT reduced false approvals from 11 to 1. On the 200-invoice InvoiceBenchmark, the model read 199 printed totals exactly and scored 62.5% on the arithmetic audit. The CPU-OCR configuration processed 3,471 invoices/hr at $0.84 per 1,000 invoices on one RTX PRO 6000.

## 2. Architecture

See the [runtime architecture](https://github.com/beSaif/artificialy/blob/80d00bc904307cfcdc28c117b5e02ca1540da633/docs/TECHNICAL_ARCHITECTURE.md) and Figure 1 in the [technical report](TeamInvincibles_Report.pdf). Runtime stages operate inside an on-premise or air-gapped boundary.

1. **Stage 1 (Intake, `src/prep.py`):** Local PDF rasterization and OpenCV 4-corner perspective rectification (`border_med < 170`, contour area `>= 0.45`, `1.015x` outward expansion, `1600px` cubic warp).
2. **Stage 2 (CPU Sight):** Pinned `PP-OCRv6` ONNX text detection/recognition + `PP-LCNet` textline orientation + multi-threshold `zxing-cpp 3.2.1` Swiss QR-Bill (`SPC 0200`) at 200/300 DPI + tilt-aware `layout_v3` line grouping (`|c_y - c_{y,nearest}| <= 0.55 min(h, h_nearest) + 0.022 dx`, X-overlap `<= 0.15`), plus optional local `Qwen2.5-VL-7B-Instruct` header/footer crops.
3. **Stage 3 (Single-GPU Two-Pass `Apertus-v1.5-8B`):** Context restriction retains `42%` head + `58%` tail tokens (`6,144` inference / `4,096` train). Pass 1 runs with LoRA enabled (`152.1 MiB`) for verbatim schema extraction; Pass 2 calls `disable_adapter()` (`+0 GB` VRAM) for VAT reconstruction (`Pass 1 != Pass 2` isolation).
4. **Stage 4 (Grounding & Rules):** `_safe_postprocess` strips buyer contamination (`Austrasse 39, 4052 Basel`, `CHE-030.006.295`), requires OCR grounding for totals/supplier UIDs, checks IBAN Mod-97 & UID Mod-11, normalizes `Fr. -> CHF`, stitches ISO 11649 RF refs (`<= 350` chars), snaps names/cities (`SequenceMatcher >= 0.82`), and enforces VAT conservation (`<= 0.05`). Downstream `ElsinoreDB` runs 23 deterministic SQLite checks (3 blacklist, 7 required-field, 3 vendor/duplicate, 4 payment Mod-97 IBAN/QRR/RF, 6 date/VAT arithmetic) against 140 vendors (20 blacklisted) and 632 paid invoices before emitting `pay` or `not_pay`.

### Target architecture (mandatory)

- **a) On-premise** — Runs on `1× 24–48 GB GPU` (`19.05 GB` `b=1`, `43.65 GB` `b=24`), CPU ONNX OCR, and local SQLite from an internal Hugging Face mirror; zero invoice bytes leave premises.
- **b) Air-gapped** — Enforces `HF_HUB_OFFLINE=1` with local SHA-256-verified ONNX weights (`6132380166`, `50c7eacafc`, `7fdcf3cf70`) and local SQLite; zero network sockets opened at runtime and remote VLM fallback disabled.
- **c) Sovereign Swiss cloud** — Runs against an OpenAI-compatible Swiss endpoint (`LLM_BASE_URL`, e.g., CSCS / Exoscale) enforcing `LLM_NAME != LLM_BASE_MODEL` stage isolation over TLS/VPN.

Build time (non-sensitive synthetic SFT on Modal H100 / local GPU) is strictly isolated from runtime (sensitive enterprise invoices). External runtime dependencies are Apache-2.0/MIT open-source (`transformers`, `peft`, `onnxruntime`, `zxing-cpp`, `opencv`, `pypdfium2`, `sqlite3`); see [`TeamInvincibles_Report.pdf`](TeamInvincibles_Report.pdf) Table 2 for the complete development/runtime model inventory.

## 3. Use of Apertus

- **Model:** `swiss-ai/Apertus-v1.5-8B` (rev `1519de0ae7f3d114879291810a58259966f64c99`); baseline comparison also evaluated `Apertus-v1.5-70B`.
- **How it is used:** fine-tuning (PEFT 0.22.0 LoRA `r=16, alpha=32, dropout=0.05` on `q,k,v,o,up,down_proj`, assistant-only CE loss over JSON tokens, AdamW cosine `1e-4 -> 1e-5`, `seed=101`), inference (Pass 1 LoRA-ON schema extraction + Pass 2 `disable_adapter()` base VAT prompt in full `18.46 GB` BF16 without quantization), and evaluation (`n=200` vendor-disjoint OOF and MIT-licensed `InvoiceBenchmark`).
- **Where it runs:** local on-prem/air-gapped weights via eager Hugging Face Transformers, or OpenAI-compatible Sovereign Swiss Cloud / vLLM LoRA endpoint via `LLM_NAME`, `LLM_BASE_URL`, `LLM_BASE_MODEL`, and `LLM_API_KEY`.

Published LoRA adapter (`refit_s101_ep2`, `152.1 MiB` / `159,440,856 B`): [`RishyanthReddy/apertus-artificialy-invoice-classification`](https://huggingface.co/RishyanthReddy/apertus-artificialy-invoice-classification) (`25162a5fb330d3acced6b72c3cf587ea03517d86`, SHA-256 `ac6981b45e5e586c62b5d3263dfdee1d70bfb3f4972f4dc070911d41247c29a6`). The [benchmark data](https://github.com/beSaif/artificialy/blob/80d00bc904307cfcdc28c117b5e02ca1540da633/docs/BENCHMARKS.md) supports the results in the [technical report](TeamInvincibles_Report.pdf).

## 4. Data

Challenge data from Elsinore Research AG consists of 600 synthetic multi-language PDFs (DE/FR/IT/EN; 60 digital PDFs, 540 scans/photos; 1,092 pages) and `elsinore.sqlite` (140 vendors, 20 blacklisted, 632 paid): 400 train PDFs (168 `pay`, 232 `not_pay`) and 200 test PDFs. All entities are fictional/synthetic with zero human subjects or personal PII; `.gitignore` keeps raw `data/` PDFs and model weights out of Git. Five-fold CV splits strictly by vendor cluster (`_vendor_cluster_key`, zero vendor overlap), and the 705-row contrastive SFT mix has `test_doc_overlap=0`. Cross-domain transfer evaluation uses MIT-licensed `jngb-labs/InvoiceBenchmark` (`n=200`, eval only).

## 5. Limitations

- Domain specificity of the synthetic Elsinore policy corpus relative to unseen tax regimes or adversarial forgeries.
- Zero-shot `Condition B` line-item arithmetic/overwrite trade-off (`0.625` with `0/200` flagged vs `0.860` Gemma-4-12B) caused by single-schema contrastive SFT.
- Serving runs on eager HF Transformers while native `vLLM apertus1p5` support remains pending; single-doc CPU OCR takes `6.64s` on scans unless horizontally batched.

## 6. Reproducibility

Run the commands below from the [backend snapshot used in the report](https://github.com/beSaif/artificialy/tree/80d00bc904307cfcdc28c117b5e02ca1540da633).

```shell
export LLM_BASE_URL=http://localhost:8000/v1
export LLM_NAME=basel-invoice-v3
export LLM_BASE_MODEL=swiss-ai/Apertus-v1.5-8B
export LLM_API_KEY=local-token

make install && make lint && make test     # 53 passed, ruff clean
make prep-v3                               # CPU PP-OCRv6 + Swiss QR + layout_v3
uv sync --extra gpu && make run            # local BF16 inference (or --extra api)
uvx modal run src/modal_infer.py           # Modal H100 batch runner
uv run python scripts/fetch_backend_data.py && cd web && npm run dev  # 600-doc portal
```

- **HF Job IDs:** `6b13948fdccc34da9450ea42`, `6b133cd65f905d9800577047`, `6b1345e8dccc34da944faba7`
- **GitHub Commits:** `80d00bc`, `334e948` (`https://github.com/beSaif/artificialy`)
- **Web Upload Note:** There is currently no unauthenticated public arbitrary-PDF web upload endpoint; arbitrary PDFs execute via `python -m src.pipeline` or `uvx modal run src/modal_infer.py`, while `web/` (`localhost:3000`) interactively inspects the 600 benchmark invoices.

## License

Creative Commons Attribution 4.0 (CC-BY-4.0) for this technical report; Apache-2.0 for source code and published LoRA adapter weights.

## References

1. Swiss AI. *Apertus-v1.5-8B*. https://huggingface.co/swiss-ai/Apertus-v1.5-8B
2. Artificialy; OculAI (Team Invincibles). *Elsinore: To Pay, or Not to Pay*. https://github.com/beSaif/artificialy
3. PaddlePaddle. *PaddleOCR & PP-OCRv6*. https://github.com/PaddlePaddle/PaddleOCR
4. zxing-cpp contributors. *zxing-cpp v3.2.1*. https://github.com/zxing-cpp/zxing-cpp
5. Qwen Team. *Qwen2.5-VL-7B-Instruct*. https://huggingface.co/Qwen/Qwen2.5-VL-7B-Instruct
6. E. J. Hu et al. *LoRA: Low-Rank Adaptation of Large Language Models*. ICLR 2022.
7. jngb-labs. *InvoiceBenchmark* (MIT). https://huggingface.co/datasets/jngb-labs/InvoiceBenchmark
