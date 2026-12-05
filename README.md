<p align="center">
  <img src="docs/readme/hero.svg" width="100%" alt="ARTIFICIALY: terminal boot sequence loading Apertus-v1.5-8B, Artificialy LoRA adapter, PP-OCRv6, Swiss QR decoder and ElsinoreDB">
</p>

# Hack Apertus Basel — Challenge Partner: Artificialy

**OculAI** · **Team Invincibles**

<p align="center">
  <img src="docs/readme/pipeline.svg" width="100%" alt="Pipeline overview: invoices are ingested, read by Swiss QR, PP-OCRv6 and optional VLM crops, extracted by Apertus-8B with LoRA plus base VAT pass, validated by OCR guards, IBAN/UID checks and 23 ElsinoreDB rules, then decided pay or not_pay">
</p>

Template repository for [Hack Apertus](https://hackapertus.ch/) submissions.
Every project keeps the same layout, so organizers and judges find the same
things in the same place.

Submissions must use the v1.5 Apertus model family.
The submission must comply with the [HackApertus T&C](https://hackapertus.ch/terms-and-conditions) and the [model and challenge requirements](https://hackapertus.notion.site/basel-challenges-model-requirements)

## 🎯 The Challenge

**To Pay, or Not to Pay, that is the question.**

Elsinore Research AG, a fictional company in Basel, receives invoices from its vendors in
German, French, Italian and English, as PDFs, scans and phone photos. Some of them must not
be paid. Your system reads each invoice and answers two questions:

1. **What does it say?** Return the fields a payment needs, as structured data.
2. **Do we pay it?** Answer `pay` or `not_pay`.

You receive 400 invoices with their answers, 200 without, and the company's records. Your
answers for the 200 go to Kaggle as one CSV file, and the leaderboard ranks them by how well
you read times how well you decide.

| Where | What you find there |
| --- | --- |
| [The competition on Kaggle](https://www.kaggle.com/competitions/hackapertus-artificialy) | The story, the data, the format of a submission, how it is scored, the rules and the leaderboard |
| [challenge_description.md](challenge_description.md) | The deliverables, and what we judge beyond the leaderboard |
| [discord](https://discord.com/channels/1496448433265840189/1576926102708949062) | The Artificialy's challenge discord. |

## 🔧 Resources & Tools

Check our resources & tools page for detailed information:
[Resources & Tools](https://hackapertus.notion.site/basel-resources-tools)

| Models           | URL                                      |
|------------------|------------------------------------------|
| Apertus v1.5 8B  | [huggingface.co/swiss-ai/Apertus-v1.5-8B](https://huggingface.co/swiss-ai/Apertus-v1.5-8B)  |
| Apertus v1.5 70B | [huggingface.co/swiss-ai/Apertus-v1.5-70B](https://huggingface.co/swiss-ai/Apertus-v1.5-70B) |

## The structure

Keep the files and directories as shown below — don't rename or move them.

| Path | What it is |
| --- | --- |
| `README.md` | The submission requirements |
| `technical_report.md` | The deeper write-up: architecture, evaluation, limitations |
| `challenge_description.md` | Complete Challenge description incl. deliverables |
| `LICENSE` | Apache-2.0 |
| `src/` | Your code |
| `utils/` | What we give you to start from: the model of an extraction and the scoring code |
| `tests/` | The tests of `utils/`, which `make test` runs |
| `pyproject.toml`, `uv.lock` | The Python environment, managed with [uv](https://docs.astral.sh/uv/) |
| `Makefile` | The commands; `make help` lists them |
| `data/` | The data of the competition, on your machine only: Git ignores it |

## Environment

- Include instructions for running the project in your technical report.
- Use the following environment variables:
```
LLM_NAME — name and version of the model
LLM_BASE_URL — endpoint base URL
LLM_API_KEY — your API key
```

## 📦 Submission Requirements & Deliverables

The submission must:
1. follow the template repo and include all prerequisite files and definitions
2. run end-to-end when judges try to run it

### Git repo (URL)
- Create your repo from this template (**Use this template**).
- Keep the layout as it is: don't rename or move its files.
- Set the repo to PUBLIC (Settings --> Collaborators --> Manage Visibility)
- Submit the URL of YOUR Git repo.

### Technical Report (pdf)
- Update [technical_report.md](technical_report.md) in this repository with all the details for your submission.
- Upload a pdf of your technical report to the root of the repo, named as `TeamName_Report.pdf`.
- Format: pdf, max. 6 pages w/o references
- Submit the pdf of the technical report.

### Demo video (URL)
- Max. 2 min demo video of your prototype
- Add the link to the **Demo** field at the top of [technical_report.md](technical_report.md)
- Submit the URL of the video.

### Pitch deck (pdf)
- Max. 10 slides

## Getting started

You need `make` and `curl`, which most machines have. If yours does not:

| System | How to get them |
| --- | --- |
| Debian, Ubuntu | `sudo apt install make curl` |
| macOS | `xcode-select --install` |
| Windows | Work inside [WSL](https://learn.microsoft.com/en-us/windows/wsl/install), then as on Ubuntu |

1. Click **Use this template** to create your own repository, and clone it.
2. Run `make install`. It installs [uv](https://docs.astral.sh/uv/) if you do not have it,
   then the environment into `.venv`. Add what you need with `uv add <package>`.
3. Join [the competition on Kaggle](https://www.kaggle.com/competitions/hackapertus-artificialy) and accept its rules. Then run `make download-data`, which
   downloads the data into `data/`. It needs [your Kaggle API token](#your-kaggle-api-token);
   without one, download the data from the competition's Data tab and unzip it into `data/`.
4. Write your code in `src/`. A module or a package you put there, and `utils`, can be
   imported from anywhere in the environment.
5. Score your answers on train with `make score`, then submit the ones for test on Kaggle.

### Your Kaggle API token

`make download-data` downloads the data with Kaggle's command line tool, which acts as your
Kaggle account and so needs a token of yours.

1. Open <https://www.kaggle.com/settings/api> and click **Generate New Token**, under
   **API**. Copy the token Kaggle shows.
2. Save it in the file the tool reads:

   ```shell
   mkdir -p ~/.kaggle
   echo "<your token>" > ~/.kaggle/access_token
   chmod 600 ~/.kaggle/access_token
   ```

   To keep it out of a file, set it in the terminal you work in instead:
   `export KAGGLE_API_TOKEN="<your token>"`.
3. Run `make download-data`.

The token is a password to your account: keep it out of your repository. If the download
answers `403 Forbidden`, your account has not joined the competition and accepted its rules.

## 🧰 Utilities

`utils/` holds the code Kaggle scores a submission with, so that you start from the model
of an answer instead of writing it, and measure yourself before you submit.

| Module | What it holds |
| --- | --- |
| `constants.py` | The columns of a submission, the values of a currency, a country and a decision, the fields that are scored and their weights |
| `models.py` | `InvoiceExtraction`, the model of an extraction, a prediction, a ground truth and the scores |
| `metric.py` | How a submission is read and scored |
| `score.py` | The command behind `make score` |
| `logging_setup.py` | `setup_logger`, the logging of a run: to the console, and to a file when you give it a directory |


### The model of an extraction

`InvoiceExtraction` is the extraction as a Pydantic model, with the fields and the types the
scoring reads.

```python
import pandas as pd

from utils.models import InvoiceExtraction

# What to ask the model for, as a JSON Schema.
schema = InvoiceExtraction.model_json_schema()

# Read an answer of the model; a value of the wrong type raises a ValidationError.
extraction = InvoiceExtraction.model_validate_json('{"number": "00015", "total": 204.31}')

# Write the rows of a submission. pandas doubles the quotes of the JSON for you.
row = {"id": "doc-0123456789ab", "extraction": extraction.model_dump_json(), "disposition": "pay"}
pd.DataFrame([row]).to_csv("submission.csv", index=False)
```

### Your scores on train

Kaggle returns one number per submission. On train you have the answers, so you can see
the two scores that number is made of.

```shell
make score PREDICTIONS=train_submission.csv
```

`train_submission.csv` is a file of your own, with the columns of `submission.csv` and your
predictions for invoices of train. Every invoice of train is scored, and one the file does
not hold scores 0. To score only the invoices the file holds, and so keep a part of train
aside, add `ONLY_SUBMITTED=true`. The command logs the extraction score, the
classification score and their product, and warns of the rows it
could not read. To see each value it could not read, run it with `-v`:
`uv run python -m utils.score -v train_submission.csv data/train.csv`.

## Apertus v3 Backend (`feat/v3-backend`)

### Released Adapter & Provenance
- **Hugging Face LoRA Adapter (`refit_s101_ep2`):** [`RishyanthReddy/apertus-artificialy-invoice-classification`](https://huggingface.co/RishyanthReddy/apertus-artificialy-invoice-classification) (`152.1 MiB`, pinned commit `25162a5fb330d3acced6b72c3cf587ea03517d86`, `adapter_sha256=ac6981b45e5e586c62b5d3263dfdee1d70bfb3f4972f4dc070911d41247c29a6`)
- **Public Evaluation Suite & Telemetry:** [`RishyanthReddy/artificialy-invoice-classification-eval`](https://huggingface.co/datasets/RishyanthReddy/artificialy-invoice-classification-eval) (`oof_200`, MIT `InvoiceBenchmark`, `test_200_bundle`, hardware telemetry JSONLs, plus direct frontend fetch bundles `web_data/*.json` & `web_pages/`)
- **Sync Prebuilt Frontend Data & Rendered Page Images (`train` 400 + `test` 200 + 1,693 JPGs):** `uv run python scripts/fetch_backend_data.py` (downloads `web_data/` → `web/src/data/generated/` & `web_pages/` → `cache/web-pages/` from HF without running Kaggle download or 30-min OCR)
- **Engineering Docs:** [Architecture & HF Reference](docs/TECHNICAL_ARCHITECTURE.md) · [Benchmark & Scaling Report](docs/BENCHMARKS.md)
- **Base Model:** [`swiss-ai/Apertus-v1.5-8B`](https://huggingface.co/swiss-ai/Apertus-v1.5-8B) (pinned revision `1519de0ae7f3d114879291810a58259966f64c99`, `Apache-2.0`)
- **Pinned OCR Assets (`Apache-2.0`):** `PaddlePaddle/PP-OCRv6_medium_det_onnx`, `PP-OCRv6_medium_rec_onnx`, `PP-LCNet_x1_0_textline_ori_onnx` (auto-fetched & SHA-256 verified by `src/ocr_local.py`)
- **Data, Guard & Validation Provenance (`utils/metric.py`: `final = extraction_score * balanced_accuracy(disposition)`):**
  - **Train/Test Isolation:** `705` SFT rows built exclusively from the `400` training invoices (`0/200` test IDs); 5-fold CV groups strictly by vendor cluster (`_vendor_cluster_key`) with zero vendor overlap across folds. `src/rules.py` applies deterministic Mod-97 IBAN/RF, Mod-11 UID, non-VLM OCR grounding, and checks against the competition-supplied `data/elsinore.sqlite` ledger (zero hardcoded doc IDs or test-derived overrides).
  - **Vendor-Grouped 5-Fold OOF Model-Selection Estimates (`n=400`):** **`0.9870`** (`extraction = 0.9981`, `classification = 0.9889`); held-out validation noisy/redacted perturbations (`5` folds × `24` traps = `120` held-out traps): `mean_pres_field_acc = 0.9869`, `nulltrap recall = 119/120 (0.9917)`.
  - **Kaggle Public Leaderboard (`hackapertus-artificialy`):**
    - **Reproducible `HEAD` Single-LoRA CLI (`src/pipeline.py --use-vlm`, wide `0.56`/`0.86` VLM crops, `max_new_tokens=650`):** **`0.99730`** (`ref: 59365877`, HF H200 `6b1345e8dccc34da944faba7`, `2120s`).
    - **Reproducible Single-LoRA `no-VLM` CLI (`src/pipeline.py` default, CPU-prep friendly):** **`0.98403`** (`ref: 59365083`, HF H200 `6b133cd65f905d9800577047`).
    - **Earlier Narrower-Crop `+VLM` Ablation (`0.42` crops, `max_new_tokens=320`):** **`0.99846`** (`ref: 59365082`).
    - **Best Observed Entry (not reproduced by single-LoRA CLI):** **`1.00000`** (`ref: 59362036`, stored in `results/submission.csv` with `results/submission.meta.json`) from a `9`-checkpoint `v3` consensus ensemble + Modal OCR/VLM + `ElsinoreDB` guards.

### Modes & Running End-to-End (`src/pipeline.py`)

- **Offline CPU Smoke & Tests (no GPU, no model downloads):** `uv sync --frozen && uv run ruff check && uv run pytest tests` (or `python -m src.pipeline --prep-only` once local `data/` & cached ONNX OCR weights are present).
- **Networked Inference (downloads base model + LoRA / VLM weights on first run):** Use **3a** (API endpoint, set distinct `LLM_NAME` and `LLM_BASE_MODEL`) or **3b** (CUDA GPU ~20+ GB VRAM; add `--extra vlm` for `Qwen/Qwen2.5-VL-7B-Instruct` ~16+ GB VRAM).

```shell
# 1. CPU-only install + offline checks (zero GPU / no base model download)
make install && make lint && make test

# 2. CPU-only PDF prep + Swiss QR decode + PP-OCRv6 layout cache
make prep-v3

# 3a. Run full Two-Stage inference via OpenAI-compatible vLLM / CSCS Gateway
#     Serve base Apertus with `--enable-lora --max-lora-rank 16 --lora-modules basel-invoice-v3=RishyanthReddy/apertus-artificialy-invoice-classification`
export LLM_BASE_URL=http://localhost:8000/v1
export LLM_NAME=basel-invoice-v3
export LLM_BASE_MODEL=swiss-ai/Apertus-v1.5-8B
export LLM_API_KEY=local-token
uv sync --extra api && make run

# 3b. Or run directly on a local CUDA GPU (24 GB+ VRAM) with HF Transformers + PEFT
uv sync --extra gpu
make run
# Optional: enable upscaled Qwen2.5-VL-7B header/footer crop verification
uv sync --extra gpu --extra vlm && USE_VLM_CROP=1 make run

# 3c. Or run full pipeline on any Modal account (auto-caches HF/PP-OCR weights on Volume)
make download-data
uvx modal secret create hf-read HF_TOKEN=<your-read-only-hf-token>
uvx modal run src/modal_infer.py            # +VLM H100 E2E -> ./submission_modal.csv
uvx modal run src/modal_infer.py --no-use-vlm  # faster no-VLM mode
```

## License

All Hack Apertus projects are open-sourced. Please check our Terms & Conditions for specific licensing details (6. What you build is open source): https://hackapertus.ch/terms-and-conditions

## Support

### FAQ
💡 https://hackapertus.ch/faq

### Contact

💬 In case you have questions, join the conversation on Discord. Alternatively, send an email to “hello@hackapertus.ch”.
