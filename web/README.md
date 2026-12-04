# Oscar — web app

The invoice screen and assistant for the Artificialy challenge. It is a Next.js app that reads
pre-built JSON from `src/data/generated/` and page images from `../cache/web-pages/`.

## Run it locally

You need [Node](https://nodejs.org) 20 or newer and [pnpm](https://pnpm.io) 10
(`corepack enable` installs the version pinned in `package.json`). Commands run from the repo root
unless they say otherwise.

### 1. Start the app

```bash
cd web
pnpm install
cp .env.example .env.local   # optional, see step 2
pnpm dev
```

Open http://localhost:3000. The inbox, invoice details and company records work straight away,
because their data is committed in `src/data/generated/`.

### 2. Connect the assistant to Apertus (optional)

Fill in `web/.env.local`:

```bash
LLM_BASE_URL=https://your-endpoint/v1   # any OpenAI-compatible chat completions endpoint
LLM_API_KEY=...
LLM_NAME=swiss-ai/Apertus-v1.5-8B
```

If these are empty, the assistant gives scripted demo replies. `.env.example` explains the
optional `LLM_TOOL_MODE` and `LLM_EXTRA_BODY` settings. Never commit `.env.local`.

### 3. Get the invoice pages (needed for the invoice view)

The page images and original PDFs are not in git, because they come from the competition data.
Without them the app runs, but the invoice viewer shows no pages.

First, download the competition data. You need a Kaggle account that has joined
[the competition](https://www.kaggle.com/competitions/hackapertus-artificialy) and a Kaggle API
token in `~/.kaggle/kaggle.json`:

```bash
make install         # installs uv and the Python dependencies
make download-data   # PDFs, elsinore.sqlite and the CSVs into data/
```

Then build the page images. You can skip this step if a teammate sends you a zip of their
`cache/web-pages/` folder: unzip it into `cache/`. The OCR layout in `cache/layout/` is
committed, so the field boxes rebuild (`uv run python scripts/build_field_boxes.py`) without
running OCR.

```bash
make web-layout      # runs OCR: about 30 min the first time, downloads ~139 MB of ONNX models
```

### Rebuilding the data (only if you changed the pipeline)

```bash
make web-data        # CSVs + company database -> src/data/generated/{train,test,db}.json
make web-layout      # page images, then src/data/generated/boxes.json
```

## What reads what

| The app shows | It reads | Committed? |
| --- | --- | --- |
| Inbox, fields, decisions, company records | `src/data/generated/*.json` | Yes |
| Invoice page images | `../cache/web-pages/<id>/p<n>.jpg` | No, from `make web-layout` |
| Original PDF | `../data/{train,test}/<id>.pdf` | No, from `make download-data` |
| Assistant replies | `LLM_*` in `.env.local` | No, ask the team for the key |
