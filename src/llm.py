"""The Apertus client: an OpenAI-compatible endpoint configured from the environment.

    LLM_NAME      model name, e.g. apertus-v1-5-70b
    LLM_BASE_URL  endpoint base URL, e.g. https://gateway.keera.ch/api/v1
    LLM_API_KEY   API key (falls back to KEERA_API_KEY)

Variables are read from the process environment, then from `.env` at the repo root.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from functools import cache
from pathlib import Path

from openai import OpenAI

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_MODEL = "apertus-v1-5-70b"
DEFAULT_BASE_URL = "https://gateway.keera.ch/api/v1"


def _load_dotenv(path: Path = REPO_ROOT / ".env") -> None:
    """Put the `KEY=value` lines of `.env` into the environment, without overriding it."""
    if not path.is_file():
        return
    for line in path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip("'\""))


@dataclass(frozen=True)
class LLMConfig:
    model: str
    base_url: str
    api_key: str

    @classmethod
    def from_env(cls) -> LLMConfig:
        _load_dotenv()
        api_key = os.environ.get("LLM_API_KEY") or os.environ.get("KEERA_API_KEY")
        if not api_key:
            raise RuntimeError("Set LLM_API_KEY (or KEERA_API_KEY) in the environment or .env.")
        return cls(
            model=os.environ.get("LLM_NAME", DEFAULT_MODEL),
            base_url=os.environ.get("LLM_BASE_URL", DEFAULT_BASE_URL),
            api_key=api_key,
        )


@cache
def get_client(base_url: str, api_key: str) -> OpenAI:
    return OpenAI(base_url=base_url, api_key=api_key, max_retries=5, timeout=300)
