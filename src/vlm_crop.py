"""Optional local Hugging Face Qwen2.5-VL-7B-Instruct header/footer/totals crop OCR."""

from __future__ import annotations

from pathlib import Path
from typing import Any

DEFAULT_VLM_MODEL = "Qwen/Qwen2.5-VL-7B-Instruct"

CROP_OCR_PROMPT = (
    "Transcribe ALL visible text in this invoice crop verbatim into clean lines "
    "(separate distinct columns on one row with ' | '). "
    "Copy every single character, letter, digit, space, punctuation mark, UID (CHE-XXX.XXX.XXX), "
    "IBAN, RF reference, date, and number EXACTLY as printed — NEVER fix spelling errors, typos, "
    "doubled letters, or dropped letters."
)


def _crop_and_upscale(img: Any, y0_frac: float, y1_frac: float, upscale: float = 1.6) -> Any:
    from PIL import Image

    w, h = img.size
    crop = img.crop((0, int(h * y0_frac), w, int(h * y1_frac)))
    if upscale > 1.0:
        crop = crop.resize(
            (int(crop.width * upscale), int(crop.height * upscale)), Image.Resampling.BICUBIC
        )
    return crop


def _run_crop_batch(model: Any, processor: Any, crops: list[Any]) -> list[str]:
    import torch

    try:
        from qwen_vl_utils import process_vision_info
    except ImportError as exc:
        raise ImportError(
            "USE_VLM_CROP=1 / --use-vlm requires optional 'vlm' dependencies. Install with: uv sync --extra gpu --extra vlm"
        ) from exc

    messages_list = [
        [
            {
                "role": "user",
                "content": [
                    {"type": "image", "image": c},
                    {"type": "text", "text": CROP_OCR_PROMPT},
                ],
            }
        ]
        for c in crops
    ]
    texts = [
        processor.apply_chat_template(m, tokenize=False, add_generation_prompt=True)
        for m in messages_list
    ]
    image_inputs, video_inputs = process_vision_info(messages_list)
    processor.tokenizer.padding_side = "left"
    inputs = processor(
        text=texts, images=image_inputs, videos=video_inputs, padding=True, return_tensors="pt"
    ).to(model.device)
    with torch.inference_mode():
        gen_ids = model.generate(**inputs, max_new_tokens=320, do_sample=False)
    trimmed = [out_ids[len(in_ids) :] for in_ids, out_ids in zip(inputs.input_ids, gen_ids)]
    return [t.strip() for t in processor.batch_decode(trimmed, skip_special_tokens=True)]


def run_vlm_crop_for_manifest(
    manifest: list[dict[str, Any]],
    cache_dir: Path,
    *,
    model_id: str = DEFAULT_VLM_MODEL,
    batch_size: int = 16,
) -> dict[str, dict[str, Any]]:
    """Run upscaled header/footer/totals crops on image-based invoices using batched Qwen2.5-VL-7B-Instruct."""
    try:
        import torch
        from PIL import Image
        from transformers import AutoProcessor, Qwen2_5_VLForConditionalGeneration
    except ImportError as exc:
        raise ImportError(
            "USE_VLM_CROP=1 / --use-vlm requires optional 'gpu' + 'vlm' extras: uv sync --extra gpu --extra vlm"
        ) from exc

    if not torch.cuda.is_available():
        raise RuntimeError(
            "--use-vlm requires a CUDA GPU (~16 GB VRAM). Run without --use-vlm on CPU."
        )

    processor = AutoProcessor.from_pretrained(
        model_id, min_pixels=256 * 28 * 28, max_pixels=1280 * 28 * 28
    )
    model = Qwen2_5_VLForConditionalGeneration.from_pretrained(
        model_id, torch_dtype=torch.bfloat16, device_map="auto"
    ).eval()

    img_docs = [rec for rec in manifest if rec.get("kind") == "image" and rec.get("image_relpaths")]
    tasks: list[tuple[int, str, str, Any]] = []
    out: dict[str, dict[str, Any]] = {}
    for rec in img_docs:
        did = rec["id"]
        rels = rec["image_relpaths"]
        out[did] = {"id": did}
        p0 = Image.open(cache_dir / rels[0]).convert("RGB")
        p_last = p0 if len(rels) == 1 else Image.open(cache_dir / rels[-1]).convert("RGB")

        head_crop = _crop_and_upscale(p0, 0.0, 0.42)
        tasks.append((head_crop.width * head_crop.height, did, "vlm_head", head_crop))
        if len(rels) > 1:
            p0_foot = _crop_and_upscale(p0, 0.72, 1.0)
            tasks.append((p0_foot.width * p0_foot.height, did, "vlm_p0_foot", p0_foot))
        tail_crop = _crop_and_upscale(p_last, 0.45, 1.0)
        tasks.append((tail_crop.width * tail_crop.height, did, "vlm_tail", tail_crop))

    # Sort by crop area so batches share uniform padding length on GPU
    tasks.sort(key=lambda t: t[0])
    total = len(tasks)
    for start in range(0, total, batch_size):
        chunk = tasks[start : start + batch_size]
        texts = _run_crop_batch(model, processor, [c[3] for c in chunk])
        for (_area, did, key, _img), txt in zip(chunk, texts):
            out[did][key] = txt
        done = min(total, start + batch_size)
        if done == total or (start // batch_size) % 5 == 0:
            print(f"[vlm_crop] processed {done}/{total} crops", flush=True)
    return out
