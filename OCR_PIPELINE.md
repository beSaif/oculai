# Invoice OCR Pipeline (`pymupdf` + OpenCV Deskew + `PP-OCRv6` ONNX)

Self-contained OCR pipeline producing `cache/ocr_all.jsonl` for both `data/train/*.pdf` and `data/test/*.pdf`.

## How it works
1. **PDF & Photo Prep (`src/prep.py`)**:
   - Digital-text PDFs (`~10%`): extracted directly via `pymupdf`.
   - Image-only PDFs (`~90%`): extracts native embedded JPEGs, detects dark-desk borders, rectifies tilted paper sheets via 4-corner perspective warp (with outward safety margin), and resizes long edge to `1600px`.
2. **`PP-OCRv6` ONNX (`src/ppocr_onnx.py`)**:
   - Detector: `PaddlePaddle/PP-OCRv6_medium_det_onnx` (`det_limit_side=1280`)
   - Orientation: `PaddlePaddle/PP-LCNet_x1_0_textline_ori_onnx` (`0° / 180°` per line)
   - Recognizer: `PaddlePaddle/PP-OCRv6_medium_rec_onnx` (CTC character-by-character decoding — preserves printed typos verbatim and avoids hallucinating scribbled-out IBANs)
   - Spatial row grouping (`layout_lines_to_text`) preserves table columns and Swiss QR-bill blocks.

## Quickstart (Local CPU)
Place the Kaggle dataset in `data/` (`make download-data` or unzip manually), then:

```bash
uv sync
uv run python -m src.ocr_local --workers 4
```

This automatically downloads the three pinned Apache-2.0 ONNX models (`~139 MB` total) to `models/ppocr/`, runs prep + multi-process CPU OCR, and writes `cache/ocr_all.jsonl`.

To test quickly on 5 PDFs first:
```bash
uv run python -m src.ocr_local --limit 5 --workers 2
```

## Optional: Modal CPU Fan-out
Upload prepared images and ONNX models once to Modal volume `hack-apertus`, then run 30 CPU containers in parallel (~6 min for all `1,092` pages):
```bash
modal volume put -f hack-apertus cache/pages /kaggle_art/pages
modal volume put -f hack-apertus cache/manifest.jsonl /kaggle_art/manifest.jsonl
modal volume put -f hack-apertus models/ppocr /kaggle_art/ppocr_models
modal run src/modal_ocr_cpu.py --shard-size 10
```

## Output format (`cache/ocr_all.jsonl`)
Each line is one JSON object:
```json
{
  "id": "doc-00aa7906af32",
  "split": "train",
  "kind": "ocr_ppocr_v6",
  "num_pages": 2,
  "pages_text": ["...page 1 text...", "...page 2 text..."],
  "page_meta": [{"lines": 82, "rot180_lines": 0, "latency_s": 3.9}]
}
```
Feed `pages_text` directly into Apertus prompts (e.g. `[page id=<id> page=<i>]\n<text>`).
