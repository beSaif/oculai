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


def _crop_and_upscale(img: Any, y0_frac: float, y1_frac: float, upscale: float = 1.5) -> Any:
    from PIL import Image

    w, h = img.size
    crop = img.crop((0, int(h * y0_frac), w, int(h * y1_frac)))
    if upscale > 1.0:
        crop = crop.resize(
            (int(crop.width * upscale), int(crop.height * upscale)), Image.Resampling.BICUBIC
        )
    return crop


def _run_crop_batch(
    model: Any, processor: Any, crops: list[Any], *, max_new_tokens: int = 650
) -> list[str]:
    import torch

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
    processor.tokenizer.padding_side = "left"
    inputs = processor(text=texts, images=crops, padding=True, return_tensors="pt").to(model.device)
    n_in = int(inputs["input_ids"].shape[1])
    with torch.inference_mode():
        gen_ids = model.generate(**inputs, max_new_tokens=max_new_tokens, do_sample=False)
    return [t.strip() for t in processor.batch_decode(gen_ids[:, n_in:], skip_special_tokens=True)]


def run_vlm_crop_for_manifest(
    manifest: list[dict[str, Any]],
    cache_dir: Path,
    *,
    model_id: str = DEFAULT_VLM_MODEL,
    batch_size: int = 16,
) -> dict[str, dict[str, Any]]:
    """Run upscaled header/footer/totals crops matching our exact training VLM pipeline."""
    try:
        import torch
        from PIL import Image
        from transformers import AutoProcessor, Qwen2_5_VLForConditionalGeneration
    except ImportError as exc:
        raise ImportError(
            "USE_VLM_CROP=1 / --use-vlm requires optional 'gpu' dependencies: uv sync --extra gpu"
        ) from exc

    if not torch.cuda.is_available():
        raise RuntimeError(
            "--use-vlm requires a CUDA GPU (~16 GB VRAM). Run without --use-vlm on CPU."
        )

    processor = AutoProcessor.from_pretrained(model_id)
    model = Qwen2_5_VLForConditionalGeneration.from_pretrained(
        model_id, torch_dtype=torch.bfloat16, device_map="auto"
    ).eval()

    img_docs = [rec for rec in manifest if rec.get("kind") == "image" and rec.get("image_relpaths")]
    tasks: list[tuple[int, str, str, Any]] = []
    out: dict[str, dict[str, Any]] = {}
    for rec in img_docs:
        did = rec["id"]
        rels = rec["image_relpaths"]
        multi = len(rels) > 1
        out[did] = {"id": did}
        p0 = Image.open(cache_dir / rels[0]).convert("RGB")
        p_last = Image.open(cache_dir / rels[-1]).convert("RGB") if multi else p0

        head_crop = _crop_and_upscale(p0, 0.0, 0.56 if multi else 0.58, upscale=1.5)
        tasks.append((head_crop.width * head_crop.height, did, "vlm_head", head_crop))
        if multi:
            p0_foot = _crop_and_upscale(p0, 0.86, 1.0, upscale=1.8)
            tasks.append((p0_foot.width * p0_foot.height, did, "vlm_p0_foot", p0_foot))
        tail_crop = _crop_and_upscale(p_last, 0.35 if multi else 0.42, 1.0, upscale=1.5)
        tasks.append((tail_crop.width * tail_crop.height, did, "vlm_tail", tail_crop))

    tasks.sort(key=lambda t: t[0])
    total = len(tasks)
    for start in range(0, total, batch_size):
        chunk = tasks[start : start + batch_size]
        texts = _run_crop_batch(model, processor, [c[3] for c in chunk], max_new_tokens=650)
        for (_area, did, key, _img), txt in zip(chunk, texts):
            out[did][key] = txt
        done = min(total, start + batch_size)
        if done == total or (start // batch_size) % 5 == 0:
            print(f"[vlm_crop] processed {done}/{total} crops", flush=True)
    return out
