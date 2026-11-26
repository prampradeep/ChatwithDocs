"""Built-in, offline, CPU-only embedding model.

Runs a BERT-style ONNX model from ./models/<name>/ with onnxruntime. The
WordPiece tokenizer is implemented here (pure Python) so no tokenizer library
or model hub download is needed. Each model folder holds:

    model.onnx   ONNX export of the encoder
    vocab.txt    WordPiece vocabulary (one token per line)
    model.json   {"name", "dim", "max_length", "pooling": "cls"|"mean", "lowercase"}
"""
from __future__ import annotations

import json
import os
import unicodedata
from functools import lru_cache
from pathlib import Path

import numpy as np

from .config import MODELS_DIR


# --------------------------------------------------------------- tokenizer
def _is_punct(ch: str) -> bool:
    cp = ord(ch)
    if 33 <= cp <= 47 or 58 <= cp <= 64 or 91 <= cp <= 96 or 123 <= cp <= 126:
        return True
    return unicodedata.category(ch).startswith("P")


def _is_cjk(cp: int) -> bool:
    return (
        0x4E00 <= cp <= 0x9FFF or 0x3400 <= cp <= 0x4DBF or 0x20000 <= cp <= 0x2A6DF or 0x2A700 <= cp <= 0x2B73F
        or 0x2B740 <= cp <= 0x2B81F or 0x2B820 <= cp <= 0x2CEAF or 0xF900 <= cp <= 0xFAFF or 0x2F800 <= cp <= 0x2FA1F
    )


class WordPieceTokenizer:
    """Equivalent to Hugging Face BertNormalizer + BertPreTokenizer + WordPiece."""

    def __init__(self, vocab_file: Path, lowercase: bool = True, max_chars_per_word: int = 100):
        tokens = vocab_file.read_text(encoding="utf-8").splitlines()
        self.vocab = {t: i for i, t in enumerate(tokens)}
        self.lowercase = lowercase
        self.max_chars = max_chars_per_word
        self.unk, self.cls, self.sep = self.vocab["[UNK]"], self.vocab["[CLS]"], self.vocab["[SEP]"]
        self._wordpiece = lru_cache(maxsize=200_000)(self._wordpiece_uncached)

    def _normalize(self, text: str) -> str:
        out = []
        for ch in text:
            cp = ord(ch)
            if cp == 0 or cp == 0xFFFD:
                continue
            cat = unicodedata.category(ch)
            if ch in "\t\n\r" or cat == "Zs":
                out.append(" ")
            elif cat in ("Cc", "Cf"):
                continue
            elif _is_cjk(cp):
                out.append(f" {ch} ")
            else:
                out.append(ch)
        text = "".join(out)
        if self.lowercase:
            text = unicodedata.normalize("NFD", text.lower())
            text = "".join(c for c in text if unicodedata.category(c) != "Mn")
        return text

    def _pre_tokenize(self, text: str) -> list[str]:
        words: list[str] = []
        for chunk in text.split():
            cur = ""
            for ch in chunk:
                if _is_punct(ch):
                    if cur:
                        words.append(cur)
                        cur = ""
                    words.append(ch)
                else:
                    cur += ch
            if cur:
                words.append(cur)
        return words

    def _wordpiece_uncached(self, word: str) -> tuple[int, ...]:
        if len(word) > self.max_chars:
            return (self.unk,)
        ids, start = [], 0
        while start < len(word):
            end, found = len(word), None
            while start < end:
                piece = word[start:end] if start == 0 else "##" + word[start:end]
                if piece in self.vocab:
                    found = self.vocab[piece]
                    break
                end -= 1
            if found is None:
                return (self.unk,)
            ids.append(found)
            start = end
        return tuple(ids)

    def encode(self, text: str, max_length: int) -> list[int]:
        ids: list[int] = []
        for w in self._pre_tokenize(self._normalize(text)):
            ids.extend(self._wordpiece(w))
            if len(ids) >= max_length - 2:
                break
        return [self.cls, *ids[: max_length - 2], self.sep]


# ------------------------------------------------------------------- model
def available_models() -> dict[str, dict]:
    """Model name -> config, for every folder under ./models with a model.json."""
    out = {}
    for cfg_file in sorted(MODELS_DIR.glob("*/model.json")):
        cfg = json.loads(cfg_file.read_text())
        cfg["path"] = str(cfg_file.parent)
        out[cfg["name"]] = cfg
    return out


class Embedder:
    def __init__(self, model_name: str):
        import onnxruntime as ort

        models = available_models()
        if model_name not in models:
            raise ValueError(f"Embedding model '{model_name}' is not installed in {MODELS_DIR}")
        cfg = models[model_name]
        path = Path(cfg["path"])
        self.model_name = model_name
        self.dim = int(cfg["dim"])
        self.max_length = int(cfg.get("max_length", 512))
        self.pooling = cfg.get("pooling", "cls")
        self.tokenizer = WordPieceTokenizer(path / "vocab.txt", lowercase=cfg.get("lowercase", True))

        opts = ort.SessionOptions()
        if os.environ.get("EMBED_THREADS"):
            opts.intra_op_num_threads = int(os.environ["EMBED_THREADS"])
        self.session = ort.InferenceSession(str(path / "model.onnx"), opts, providers=["CPUExecutionProvider"])
        self.input_names = {i.name for i in self.session.get_inputs()}

    def _embed(self, texts: list[str], batch_size: int = 32) -> np.ndarray:
        out = []
        for start in range(0, len(texts), batch_size):
            encoded = [self.tokenizer.encode(t, self.max_length) for t in texts[start : start + batch_size]]
            width = max(len(e) for e in encoded)
            ids = np.zeros((len(encoded), width), dtype=np.int64)
            mask = np.zeros_like(ids)
            for i, e in enumerate(encoded):
                ids[i, : len(e)] = e
                mask[i, : len(e)] = 1
            feeds = {"input_ids": ids, "attention_mask": mask}
            if "token_type_ids" in self.input_names:
                feeds["token_type_ids"] = np.zeros_like(ids)
            hidden = self.session.run(None, feeds)[0]
            if hidden.ndim == 3:
                if self.pooling == "mean":
                    m = mask[..., None].astype(hidden.dtype)
                    hidden = (hidden * m).sum(1) / np.clip(m.sum(1), 1e-9, None)
                else:
                    hidden = hidden[:, 0]
            norms = np.linalg.norm(hidden, axis=1, keepdims=True)
            out.append((hidden / np.clip(norms, 1e-12, None)).astype(np.float32))
        return np.vstack(out) if out else np.zeros((0, self.dim), dtype=np.float32)

    def embed_documents(self, texts: list[str], batch_size: int = 32) -> np.ndarray:
        return self._embed(texts, batch_size)

    def embed_query(self, text: str) -> np.ndarray:
        return self._embed([text])[0]


@lru_cache(maxsize=2)
def get_embedder(model_name: str) -> Embedder:
    return Embedder(model_name)
