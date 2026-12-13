<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/hackapertus-on-dark.png" />
    <img src="docs/brand/hackapertus.png" height="40" alt="Hack Apertus" />
  </picture>
  &nbsp;&nbsp;&nbsp;&nbsp;
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/artificialy-on-dark.png" />
    <img src="docs/brand/artificialy.png" height="34" alt="Artificialy" />
  </picture>
  &nbsp;&nbsp;&nbsp;&nbsp;
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/apertus-on-dark.png" />
    <img src="docs/brand/apertus.png" height="18" alt="Apertus" />
  </picture>
  &nbsp;&nbsp;&nbsp;&nbsp;
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/huggingface-on-dark.png" />
    <img src="docs/brand/huggingface.png" height="40" alt="Hugging Face" />
  </picture>
</p>

<h1 align="center">OculAI</h1>

<p align="center">To pay, or not to pay: every invoice read by Apertus, every decision made by code, every reason shown.</p>

<p align="center">
  <a href="https://github.com/beSaif/oculai/releases/tag/demo-video"><b>▶ Demo video</b></a> (1:38) ·
  <a href="TeamInvincibles_Report.pdf"><b>Technical report</b></a> (PDF, 6 pages) ·
  <a href="https://huggingface.co/RishyanthReddy/apertus-artificialy-invoice-classification"><b>LoRA adapter</b></a> ·
  <a href="https://huggingface.co/datasets/RishyanthReddy/artificialy-invoice-classification-eval"><b>Eval data</b></a> ·
  <a href="LICENSE">Apache-2.0</a>
</p>

<p align="center">
  <a href="https://github.com/beSaif/oculai/releases/tag/demo-video"><img src="docs/media/demo-poster.jpg" width="900" alt="Watch the demo video: an invoice with its fields boxed where they are printed, linked to the checks Apertus and the rules ran, ending in Don't pay" /></a>
</p>

<p align="center">Team <b>Invincibles</b> on the Artificialy case <a href="challenge_description.md"><i>To Pay, or Not to Pay</i></a> at «Hack Apertus» Basel 2026. Built on Apertus v1.5.</p>

Elsinore Research AG receives invoices in German, French, Italian and English: clean PDFs, scans
and phone photos. Someone has to read each one, check it against the vendor records and decide
whether to pay. OculAI does the first pass. It extracts the fields exactly as printed, checks them
against the company's own database, and answers `pay` or `not_pay` with the reason next to it.
The rule we built it around: **Apertus reads, plain code decides.** The whole stack runs on
hardware the company controls, on-premise or air-gapped.

**Results:** a perfect **1.00000** on the Kaggle public leaderboard with our best entry. On a
vendor-disjoint held-out set, it approved 84 of 85 valid payments and held 114 of 115 invoices
that had to be refused.

<p align="center">
  <img src="docs/screenshots/invoice.png" width="900" alt="One invoice in OculAI: the standardized page with every extracted field highlighted where it was read, and the checks against the company database, ending in Don't pay because the vendor is unknown" />
</p>
<p align="center">
  <img src="docs/screenshots/inbox.png" width="445" alt="The inbox: 400 invoices, each with its decision, the reason and a risk score" />
  <img src="docs/screenshots/pay-plan.png" width="445" alt="Pay plan: what to pay this week, and what can wait" />
</p>

## What it does

- **Reads every kind of invoice.** PDFs are rasterized and phone photos straightened. PP-OCRv6
  reads the text on CPU, zxing-cpp decodes the Swiss QR-bill, and a tilt-aware layout keeps the
  lines in order. Optional Qwen2.5-VL crops reread the header and footer.
- **Extracts with Apertus.** `swiss-ai/Apertus-v1.5-8B` with our LoRA pulls the schema fields
  verbatim; a second pass with the adapter off reconstructs the VAT.
- **Decides in code.** Every value is grounded in the OCR text, then checked: IBAN Mod-97, UID
  Mod-11, VAT arithmetic and 23 deterministic checks against the company database (blacklist,
  known vendor, duplicates, bank details, dates). The model never makes the payment decision on
  its own.
- **Shows its work.** The web app is the accounts-payable screen: the inbox, each invoice with its
  fields highlighted where they are printed, the checks, a pay plan, the audit log, and Oscar, an
  assistant that answers questions about the invoices. In English, German and French.

<p align="center">
  <img src="docs/readme/pipeline.svg" width="100%" alt="Pipeline overview: invoices are ingested, read by Swiss QR, PP-OCRv6 and VLM crops, extracted by Apertus-8B with a LoRA and a base VAT pass, validated by guards, a 9-checkpoint consensus and 23 ElsinoreDB checks, then decided pay or not_pay">
</p>

| Run | Kaggle public score |
| --- | --- |
| Best entry: 9-checkpoint v3 consensus + VLM crops + database guards (`results/submission.csv`) | **1.00000** |
| `make run`, single released adapter, `USE_VLM_CROP=1` | 0.99730 |
| `make run`, single released adapter, no VLM | 0.98403 |

`make run` uses one adapter instead of the nine-checkpoint consensus, so it does not reproduce the
best entry byte for byte; `results/submission.meta.json` records how each run was made. More in
[Architecture](docs/TECHNICAL_ARCHITECTURE.md), [Benchmarks](docs/BENCHMARKS.md) and the
[technical report](TeamInvincibles_Report.pdf) ([Markdown summary](technical_report.md)).

## Run it

You need Python 3.12+, `make` and `curl` (Windows: use WSL). `make install` installs
[uv](https://docs.astral.sh/uv/) if it is missing; `make help` lists every command.

```bash
git clone https://github.com/beSaif/oculai.git && cd oculai
make install          # uv + the environment in .venv
make test             # 53 tests, CPU only, no model download
```

**Data.** Join [the competition on Kaggle](https://www.kaggle.com/competitions/hackapertus-artificialy),
put your API token in `~/.kaggle/access_token` (`chmod 600`), then:

```bash
make download-data    # PDFs, train.csv and elsinore.sqlite into data/
make prep-v3          # PDF prep, Swiss QR and PP-OCRv6 layout (CPU), cached
```

Without a token, unzip the competition's Data tab into `data/`.

**Apertus.** Pick one; each writes `submission.csv` for the 200 test invoices.

```bash
# a) any OpenAI-compatible endpoint (vLLM, CSCS gateway) serving the base model + adapter:
#    vllm serve swiss-ai/Apertus-v1.5-8B --enable-lora --max-lora-rank 16 \
#      --lora-modules basel-invoice-v3=RishyanthReddy/apertus-artificialy-invoice-classification
export LLM_BASE_URL=http://localhost:8000/v1 LLM_NAME=basel-invoice-v3 \
       LLM_BASE_MODEL=swiss-ai/Apertus-v1.5-8B LLM_API_KEY=local-token
uv sync --extra api && make run

# b) a local CUDA GPU (24 GB+)
uv sync --extra gpu && make run
uv sync --extra gpu --extra vlm && USE_VLM_CROP=1 make run    # with the Qwen2.5-VL crops

# c) Modal (H100)
uvx modal secret create hf-read HF_TOKEN=<read-only token>
uvx modal run src/modal_infer.py              # add --no-use-vlm for a faster run
```

For an air-gapped run, set `HF_HUB_OFFLINE=1` once the weights are in the local Hugging Face
cache; nothing else opens a network connection at runtime.

**Score on train** with the organizers' scoring code (extraction × balanced accuracy, as Kaggle computes it):

```bash
uv run python -m src.pipeline --split train --out train_submission.csv
make score PREDICTIONS=train_submission.csv
```

**The web app** (Node 20+, pnpm 10 via `corepack enable`):

```bash
make fetch-data       # optional: prebuilt results and page images from the HF dataset
cd web && pnpm install && pnpm dev
```

Open http://localhost:3000. The results it shows are committed in `web/src/data/generated/`.
To connect Oscar to Apertus, copy `web/.env.example` to `web/.env.local` and set the `LLM_*`
variables; without them Oscar gives scripted replies. Details in [`web/README.md`](web/README.md).

### Environment variables

| Variable | Used by | What it is |
| --- | --- | --- |
| `LLM_BASE_URL` | pipeline, web | OpenAI-compatible endpoint base URL; unset, the pipeline loads the weights locally |
| `LLM_NAME` | pipeline, web | Model name at that endpoint (the adapter, for the pipeline) |
| `LLM_BASE_MODEL` | pipeline | Base Apertus model for the VAT pass; must differ from `LLM_NAME` |
| `LLM_API_KEY` | pipeline, web | API key for the endpoint |
| `USE_VLM_CROP` | pipeline | `1` enables the Qwen2.5-VL header and footer crops |
| `HF_HUB_OFFLINE` | pipeline | `1` for an air-gapped run from the local cache |

## Layout

`src/` pipeline: prep, OCR, QR, layout, Apertus client, rules (`src/rules.py`), training and eval ·
`utils/` organizers' extraction model and scoring · `tests/` · `scripts/` web data builders ·
`results/` submissions and evaluations · `web/` accounts-payable app (Next.js) · `demo/` demo video
source (Playwright + Remotion) · `docs/` architecture, benchmarks, report, pitch deck ·
`data/` competition data, local only.

## Credits

Team Invincibles: Vaibhav Motwani, Rishyanth Reddy Mekala, Yassine Cherbib, Saifudeen Kolikara,
Jumainah Khan.

Started from the organizers' template
[HackApertus/basel-artificialy](https://github.com/HackApertus/basel-artificialy) (layout,
`Makefile` basics, `utils/`). Written with the help of Claude Code; commits it helped with carry a
`Co-Authored-By` line. Models at runtime: Apertus-v1.5-8B with our LoRA, PP-OCRv6 and PP-LCNet
(ONNX), zxing-cpp, optionally Qwen2.5-VL-7B-Instruct; versions in Table 2 of the
[technical report](TeamInvincibles_Report.pdf).

Code and adapter weights: Apache-2.0 ([LICENSE](LICENSE)). Technical report: CC-BY-4.0. All
Hack Apertus projects are open source under the
[Hack Apertus terms](https://hackapertus.ch/terms-and-conditions). Prototype, not an Artificialy
product; Elsinore Research AG is the case's fictional company.
