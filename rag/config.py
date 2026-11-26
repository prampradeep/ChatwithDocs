"""Paths, defaults and settings persistence.

All runtime state lives under DATA_DIR (default ./data). In Cloudera AI the
project filesystem is persistent, so data survives application restarts.
Bundled embedding models live in ./models. API keys are never written to disk.
"""
from __future__ import annotations

import json
import os
from dataclasses import asdict, dataclass
from pathlib import Path

PROJECT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("CHATDOCS_DATA_DIR", PROJECT_DIR / "data"))
MODELS_DIR = Path(os.environ.get("CHATDOCS_MODELS_DIR", PROJECT_DIR / "models"))
SETTINGS_FILE = DATA_DIR / "settings.json"
DATA_DIR.mkdir(parents=True, exist_ok=True)

DEFAULT_EMBEDDING_MODEL = os.environ.get("EMBEDDING_MODEL", "BAAI/bge-small-en-v1.5")

DEFAULT_SYSTEM_PROMPT = """You answer questions for business users using only the document excerpts provided in <context>.

How to answer:
- Start with the answer itself. Do not restate the question, describe the excerpts, or explain how you found the answer. Avoid openers like "Based on the provided context".
- Use plain business language: short sentences and everyday words. Keep a technical term only if the documents use it, and explain it briefly.
- Be brief: one short paragraph, or up to five bullet points when listing several items. Use bold only for key figures or names.
- Stay true to the documents. Include only facts stated in the excerpts; do not add outside knowledge, assumptions or advice.
- If the excerpts do not answer the question, say so in one sentence (for example: "The documents don't cover this.") and, if helpful, mention what related information they do contain.
- Cite the excerpts you rely on with their numbers in square brackets at the end of the sentence, e.g. [1] or [2][3]."""

# Earlier defaults: settings that still hold one of these are upgraded to the current default.
_OLD_SYSTEM_PROMPTS = {
    "You are a helpful assistant that answers questions about the user's documents.\n"
    "Use only the information in the provided context. Cite the sources you use "
    "with their bracketed numbers, e.g. [1] or [2][3].\n"
    "If the context does not contain the answer, say that you could not find it "
    "in the documents instead of guessing."
}


@dataclass
class Settings:
    # Chat model (any OpenAI-compatible endpoint)
    base_url: str = os.environ.get("LLM_BASE_URL", "")
    model: str = os.environ.get("LLM_MODEL", "")
    temperature: float = 0.1
    max_tokens: int = 4096
    hide_reasoning: bool = True  # show only the final answer from reasoning models
    # Retrieval
    top_k: int = 5
    min_score: float = 0.0
    history_turns: int = 3
    system_prompt: str = DEFAULT_SYSTEM_PROMPT
    # Chunking defaults
    chunk_strategy: str = "Recursive"
    chunk_size: int = 1000
    chunk_overlap: int = 150


def load_settings() -> Settings:
    s = Settings()
    if SETTINGS_FILE.exists():
        try:
            for k, v in json.loads(SETTINGS_FILE.read_text()).items():
                if hasattr(s, k):
                    setattr(s, k, v)
        except (json.JSONDecodeError, OSError):
            pass
    if s.system_prompt.strip() in _OLD_SYSTEM_PROMPTS:
        s.system_prompt = DEFAULT_SYSTEM_PROMPT
    return s


def save_settings(s: Settings) -> None:
    SETTINGS_FILE.write_text(json.dumps(asdict(s), indent=2))


def default_api_key() -> str:
    """Key from the Cloudera project/application environment, if set."""
    return os.environ.get("LLM_API_KEY") or os.environ.get("OPENAI_API_KEY", "")
