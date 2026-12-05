<p align="center">
  <img src="docs/readme/hero.svg" width="100%" alt="ARTIFICIALY: terminal boot sequence that loads Apertus-v1.5-8B, the v3 LoRA, PP-OCRv6, the Swiss QR decoder and ElsinoreDB, then prints the project title">
</p>

# OculAI: To Pay, or Not to Pay, decided on Apertus

**Team Invincibles** · Vaibhav Motwani, Rishyanth Reddy Mekala, Yassine Cherbib, Saifudeen Kolikara, Jumainah Khan
Hack Apertus Basel · Challenge partner: Artificialy · [Challenge description](challenge_description.md)

OculAI reads every invoice Elsinore Research AG receives (German, French, Italian or English;
a clean PDF, a scan or a phone photo), extracts the fields exactly as printed, checks them
against the company's own records, and answers `pay` or `not_pay` with the reason next to it.
**Apertus reads, plain code decides**, and the whole stack runs on hardware the company
controls, on-premise or air-gapped.

| | |
| --- | --- |
| Demo video (1:38) | [Release `demo-video`](https://github.com/beSaif/oculai/releases/tag/demo-video) |
| Technical report | [`TeamInvincibles_Report.pdf`](TeamInvincibles_Report.pdf) (6 pages) · [Markdown summary](technical_report.md) |
| LoRA adapter | [`RishyanthReddy/apertus-artificialy-invoice-classification`](https://huggingface.co/RishyanthReddy/apertus-artificialy-invoice-classification) |
| Evaluation data | [`RishyanthReddy/artificialy-invoice-classification-eval`](https://huggingface.co/datasets/RishyanthReddy/artificialy-invoice-classification-eval) |
| Deeper docs | [Architecture](docs/TECHNICAL_ARCHITECTURE.md) · [Benchmarks](docs/BENCHMARKS.md) |

<p align="center">
  <img src="docs/readme/pipeline.svg" width="100%" alt="Pipeline overview: invoices are ingested, read by Swiss QR, PP-OCRv6 and VLM crops, extracted by Apertus-8B with a LoRA and a base VAT pass, validated by guards, a 9-checkpoint consensus and 23 ElsinoreDB checks, then decided pay or not_pay">
</p>

## How it works

1. **Intake** (`src/prep.py`): rasterize each PDF and straighten phone photos.
2. **Sight, on CPU** (`src/ocr_local.py`, `src/qr_extract.py`, `src/layout_v3.py`): PP-OCRv6 ONNX
   text, the Swiss QR-bill decoded with zxing-cpp, and a tilt-aware line layout. Optional:
   Qwen2.5-VL-7B header and footer crops (`src/vlm_crop.py`).
3. **Read, with Apertus** (`src/pipeline.py`): `swiss-ai/Apertus-v1.5-8B` with our LoRA extracts
   the schema fields verbatim; a second pass with the adapter disabled reconstructs the VAT.
4. **Decide, in code** (`src/rules.py`): OCR grounding of the values, IBAN Mod-97, UID Mod-11,
   VAT arithmetic, and 23 deterministic checks against the company database
   (`data/elsinore.sqlite`: blacklist, known vendor, duplicate, bank details, dates).
   The model never makes the payment decision on its own.

The web app in `web/` is the accounts-payable screen on top of the results: the inbox, each
invoice with its fields highlighted where they are printed, the checks, a pay plan, the audit
log, and Oscar, an assistant that answers questions about the invoices.

## Results

| Run | Kaggle public score |
| --- | --- |
| Best entry: 9-checkpoint v3 consensus + VLM crops + database guards (`results/submission.csv`) | **1.00000** |
| `make run` with the single released adapter, `USE_VLM_CROP=1` | 0.99730 |
| `make run` with the single released adapter, no VLM | 0.98403 |

The best entry is not reproduced byte for byte by `make run`, which uses one adapter instead
of the nine-checkpoint consensus; `results/submission.meta.json` records how each run was made.
On a vendor-disjoint held-out evaluation, the model approved 84 of 85 valid payments and held
114 of 115 invoices that had to be refused. The report has the full evaluation.

## Setup

You need Python 3.12+, `make` and `curl` (macOS: `xcode-select --install`; Debian/Ubuntu:
`sudo apt install make curl`; Windows: use WSL). `make install` installs
[uv](https://docs.astral.sh/uv/) if it is missing. `make help` lists every command.

### 1. Install and check (CPU only, no model download)

```shell
git clone https://github.com/beSaif/oculai.git && cd oculai
make install          # uv + the environment in .venv
make test             # 53 tests
```

### 2. Get the competition data

Join [the competition on Kaggle](https://www.kaggle.com/competitions/hackapertus-artificialy),
accept its rules, put your Kaggle API token in `~/.kaggle/access_token` (from
<https://www.kaggle.com/settings/api>, then `chmod 600` it), and run:

```shell
make download-data    # the PDFs, train.csv and elsinore.sqlite into data/
```

Without a token, download the data from the competition's Data tab and unzip it into `data/`.

### 3. Prepare the invoices (CPU)

```shell
make prep-v3          # PDF prep, Swiss QR decoding and PP-OCRv6 layout, cached for the next step
```

### 4. Run the pipeline

Pick one way to run Apertus. Each writes `submission.csv` for the 200 test invoices.

**a) Against an OpenAI-compatible endpoint** (vLLM, or the CSCS gateway). Serve the base model
with the adapter, e.g. `vllm serve swiss-ai/Apertus-v1.5-8B --enable-lora --max-lora-rank 16
--lora-modules basel-invoice-v3=RishyanthReddy/apertus-artificialy-invoice-classification`, then:

```shell
export LLM_BASE_URL=http://localhost:8000/v1
export LLM_NAME=basel-invoice-v3             # the adapter: extraction pass
export LLM_BASE_MODEL=swiss-ai/Apertus-v1.5-8B   # the base model: VAT pass
export LLM_API_KEY=local-token
uv sync --extra api && make run
```

**b) On a local CUDA GPU** (24 GB+ VRAM) with Transformers and PEFT:

```shell
uv sync --extra gpu && make run
uv sync --extra gpu --extra vlm && USE_VLM_CROP=1 make run    # with the Qwen2.5-VL crops
```

**c) On Modal** (H100, caches the weights on a volume):

```shell
uvx modal secret create hf-read HF_TOKEN=<read-only token>
uvx modal run src/modal_infer.py                 # with VLM crops -> submission_modal.csv
uvx modal run src/modal_infer.py --no-use-vlm    # faster
```

For an air-gapped run, set `HF_HUB_OFFLINE=1` after the weights are in the local Hugging Face
cache; nothing else opens a network connection at runtime.

### 5. Score on train

```shell
uv run python -m src.pipeline --split train --out train_submission.csv
make score PREDICTIONS=train_submission.csv
```

`make score` uses the organizers' scoring code in `utils/` and prints the extraction score,
the decision score (balanced accuracy) and their product, as Kaggle computes it.

### 6. The web app

Needs Node 20+ and pnpm 10 (`corepack enable`).

```shell
make fetch-data       # optional: prebuilt results and page images from the HF dataset
cd web && pnpm install && pnpm dev
```

Open <http://localhost:3000>. The results the app shows are committed in
`web/src/data/generated/`; page images load from `cache/web-pages/` and otherwise from the
public Hugging Face dataset. To connect Oscar to Apertus, copy `web/.env.example` to
`web/.env.local` and set `LLM_BASE_URL`, `LLM_API_KEY` and `LLM_NAME`; without them Oscar gives
scripted replies. [`web/README.md`](web/README.md) has the details.

## Environment variables

| Variable | Used by | What it is |
| --- | --- | --- |
| `LLM_BASE_URL` | pipeline, web | OpenAI-compatible endpoint base URL |
| `LLM_NAME` | pipeline, web | Model name at that endpoint (the adapter, for the pipeline) |
| `LLM_BASE_MODEL` | pipeline | Base Apertus model for the VAT pass; must differ from `LLM_NAME` |
| `LLM_API_KEY` | pipeline, web | API key for the endpoint |
| `USE_VLM_CROP` | pipeline | `1` enables the Qwen2.5-VL header and footer crops |
| `HF_HUB_OFFLINE` | pipeline | `1` for an air-gapped run from the local cache |

Without `LLM_BASE_URL`, the pipeline loads the weights locally (option b).

## Repository layout

| Path | What it is |
| --- | --- |
| `src/` | The pipeline: prep, OCR, QR, layout, Apertus client, rules, training and evaluation scripts |
| `utils/` | From the organizers: the extraction model and the Kaggle scoring code |
| `tests/` | Tests of `utils/` and the pipeline (`make test`) |
| `scripts/` | Build the web app's data and page layouts; fetch them from Hugging Face |
| `results/` | Submissions and evaluation outputs, with `submission.meta.json` |
| `web/` | The accounts-payable web app (Next.js) |
| `demo/` | Source of the demo video (Playwright capture + Remotion) |
| `docs/` | Architecture, benchmarks, report source and figures, pitch deck |
| `models/` | Pinned PP-OCRv6 ONNX model cards |
| `data/` | Competition data, local only (ignored by Git) |

## Template and AI tools

- **Template:** this repository started from the organizers' template,
  [HackApertus/basel-artificialy](https://github.com/HackApertus/basel-artificialy), which
  provided the layout, the `Makefile` basics and `utils/` (extraction model and scoring code).
- **Coding assistants:** we wrote the code with the help of Claude Code (Claude Opus 5.5 and
  Claude Fable 5.2); commits it helped with carry a `Co-Authored-By` line.
- **Models at runtime:** Apertus-v1.5-8B with our LoRA, PP-OCRv6 and PP-LCNet (ONNX), zxing-cpp,
  and optionally Qwen2.5-VL-7B-Instruct. The models used during development and evaluation are
  listed with their versions in Table 2 of the [technical report](TeamInvincibles_Report.pdf).

## License

Code and adapter weights: Apache-2.0 ([LICENSE](LICENSE)). Technical report: CC-BY-4.0. All
Hack Apertus projects are open source under the
[Hack Apertus terms](https://hackapertus.ch/terms-and-conditions).
