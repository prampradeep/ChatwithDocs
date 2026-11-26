"""Chunking strategies. Sizes are in characters (~4 characters per token)."""
from __future__ import annotations

import re

from .loaders import Segment

STRATEGIES = {
    "Recursive": "Splits on paragraphs, then lines, sentences and words, packing pieces up to the chunk size. Best general default.",
    "Sentence": "Packs whole sentences up to the chunk size; overlap is made of whole sentences. Good for prose.",
    "Fixed size": "Cuts the text every N characters regardless of structure. Fast and predictable.",
    "Page / section": "One chunk per PDF page (or per Markdown heading section); oversized ones are split recursively.",
}

_SENTENCE_RE = re.compile(r"(?<=[.!?])\s+")
_HEADING_RE = re.compile(r"(?m)^(?=#{1,6}\s)")


def _hard_split(text: str, size: int) -> list[str]:
    return [text[i : i + size] for i in range(0, len(text), size)]


def _split_pieces(text: str, size: int, seps: tuple[str, ...]) -> list[str]:
    """Break text into pieces no longer than `size`, preferring earlier separators."""
    if len(text) <= size:
        return [text]
    sep = next((s for s in seps if s in text), None)
    if sep is None:
        return _hard_split(text, size)
    rest = seps[seps.index(sep) + 1 :]
    parts = text.split(sep)
    out: list[str] = []
    for i, p in enumerate(parts):
        piece = p + (sep if i < len(parts) - 1 else "")
        if not piece:
            continue
        out.extend(_split_pieces(piece, size, rest) if len(piece) > size else [piece])
    return out


def _merge(pieces: list[str], size: int, overlap: int) -> list[str]:
    """Greedily pack pieces into chunks <= size, carrying trailing pieces as overlap."""
    chunks: list[str] = []
    cur: list[str] = []
    cur_len = 0
    for p in pieces:
        if cur and cur_len + len(p) > size:
            chunks.append("".join(cur))
            while cur and (cur_len > overlap or cur_len + len(p) > size):
                cur_len -= len(cur.pop(0))
        cur.append(p)
        cur_len += len(p)
    if cur:
        chunks.append("".join(cur))
    return [c.strip() for c in chunks if c.strip()]


def recursive_split(text: str, size: int, overlap: int) -> list[str]:
    return _merge(_split_pieces(text, size, ("\n\n", "\n", ". ", " ")), size, overlap)


def sentence_split(text: str, size: int, overlap: int) -> list[str]:
    pieces: list[str] = []
    for s in _SENTENCE_RE.split(text):
        s = s + " "
        pieces.extend(_hard_split(s, size) if len(s) > size else [s])
    return _merge(pieces, size, overlap)


def fixed_split(text: str, size: int, overlap: int) -> list[str]:
    step = max(1, size - overlap)
    return [c.strip() for c in (text[i : i + size] for i in range(0, len(text), step)) if c.strip()]


def section_split(text: str, size: int, overlap: int) -> list[str]:
    sections = [s for s in _HEADING_RE.split(text) if s.strip()] or [text]
    out: list[str] = []
    for s in sections:
        out.extend(recursive_split(s, size, overlap) if len(s) > size else [s.strip()])
    return out


_FUNCS = {
    "Recursive": recursive_split,
    "Sentence": sentence_split,
    "Fixed size": fixed_split,
    "Page / section": section_split,
}


def chunk_segments(segments: list[Segment], strategy: str, size: int, overlap: int) -> list[Segment]:
    """Chunk each segment separately so page metadata stays accurate."""
    if size < 50:
        raise ValueError("Chunk size must be at least 50 characters.")
    if not 0 <= overlap < size:
        raise ValueError("Overlap must be >= 0 and smaller than the chunk size.")
    fn = _FUNCS[strategy]
    out: list[Segment] = []
    for seg in segments:
        for text in fn(seg.text, size, overlap):
            out.append(Segment(text, dict(seg.meta)))
    return out
