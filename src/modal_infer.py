"""One-command Modal H100 runner for the standalone Apertus v3 invoice pipeline.

Usage on any Modal account (no pre-seeded private volumes required):
  1. Download competition data into ./data (`make download-data`).
  2. Create a Modal secret holding your Hugging Face read token:
       uvx modal secret create hf-read HF_TOKEN=hf_...
  3. Run the full Two-Stage + PP-OCRv6 + QR + Qwen2.5-VL pipeline on Modal GPU:
       uvx modal run src/modal_infer.py
     Or run without Qwen2.5-VL crops:
       uvx modal run src/modal_infer.py --no-use-vlm
"""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

import modal

CACHE_VOLUME_NAME = os.environ.get("MODAL_CACHE_VOLUME", "oscar-v3-cache")
HF_SECRET_NAME = os.environ.get("MODAL_HF_SECRET", "hf-read")

APP = modal.App("oscar-v3-infer")
VOL = modal.Volume.from_name(CACHE_VOLUME_NAME, create_if_missing=True)

GPU_IMAGE = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("git", "libglib2.0-0", "libgomp1")
    .pip_install("uv")
    .env({"HF_HOME": "/vol/hf", "UV_CACHE_DIR": "/vol/uv", "PYTHONUNBUFFERED": "1"})
    .add_local_dir(
        ".",
        "/app",
        ignore=[
            ".venv",
            ".git",
            "cache",
            "models",
            "web/node_modules",
            "demo/node_modules",
            ".ruff_cache",
            ".pytest_cache",
        ],
    )
)


def _validate_local_data_dir(data_dir: Path, split: str) -> None:
    """Fail fast locally before booting a Modal GPU if competition inputs are missing."""
    split_dir = data_dir / split
    db_path = data_dir / "elsinore.sqlite"
    if not split_dir.is_dir() or not any(split_dir.glob("*.pdf")):
        raise FileNotFoundError(
            f"Missing invoice PDFs under {split_dir}. Run `make download-data` first."
        )
    if not db_path.is_file():
        raise FileNotFoundError(
            f"Missing Elsinore database at {db_path}. Run `make download-data` first."
        )


def _build_remote_commands(
    *, split: str, use_vlm: bool, out_path: str, limit: int | None
) -> tuple[list[str], list[str]]:
    """Build exact uv sync and src.pipeline commands executed inside the Modal container."""
    sync_cmd = ["uv", "sync", "--frozen", "--extra", "gpu"]
    if use_vlm:
        sync_cmd.extend(["--extra", "vlm"])

    pipe_cmd = [
        "uv",
        "run",
        "--no-sync",
        "python",
        "-m",
        "src.pipeline",
        "--data-dir",
        "/app/data",
        "--cache-dir",
        "/vol/cache",
        "--models-dir",
        "/vol/models/ppocr",
        "--split",
        split,
        "--out",
        out_path,
    ]
    if use_vlm:
        pipe_cmd.append("--use-vlm")
    if limit is not None:
        pipe_cmd.extend(["--limit", str(limit)])
    return sync_cmd, pipe_cmd


@APP.function(
    image=GPU_IMAGE,
    gpu="H100",
    cpu=8,
    timeout=3600,
    secrets=[modal.Secret.from_name(HF_SECRET_NAME)],
    volumes={"/vol": VOL},
)
def run_modal_inference(
    *,
    split: str = "test",
    use_vlm: bool = True,
    limit: int | None = None,
) -> bytes:
    """Install pinned GPU dependencies, run src.pipeline end-to-end, and persist caches."""
    _validate_local_data_dir(Path("/app/data"), split)
    out_path = "/tmp/submission_modal.csv"
    sync_cmd, pipe_cmd = _build_remote_commands(
        split=split, use_vlm=use_vlm, out_path=out_path, limit=limit
    )
    try:
        subprocess.run(sync_cmd, cwd="/app", check=True)
        subprocess.run(pipe_cmd, cwd="/app", check=True)
    finally:
        VOL.commit()
    return Path(out_path).read_bytes()


@APP.local_entrypoint()
def main(
    split: str = "test",
    use_vlm: bool = True,
    out: str = "submission_modal.csv",
    limit: int | None = None,
) -> None:
    """Validate local data/, execute Modal H100 inference, and verify output CSV schema."""
    import pandas as pd

    from utils.metric import SubmissionReader

    _validate_local_data_dir(Path("data"), split)
    csv_bytes = run_modal_inference.remote(split=split, use_vlm=use_vlm, limit=limit)
    out_path = Path(out)
    out_path.write_bytes(csv_bytes)

    df = pd.read_csv(out_path, dtype=str, keep_default_na=False)
    preds = SubmissionReader.read_predictions(df)
    counts = df["disposition"].value_counts().to_dict()
    print(f"Saved {len(preds)} validated rows to {out_path} ({counts})")
