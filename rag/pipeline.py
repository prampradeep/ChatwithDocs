"""Ingestion and retrieval-augmented prompt construction."""
from __future__ import annotations

import hashlib
from collections.abc import Callable

import numpy as np

from . import store
from .chunking import chunk_segments
from .embeddings import get_embedder
from .llm import final_answer
from .loaders import load_file

BATCH = 64


def doc_id_for(filename: str, data: bytes) -> str:
    return hashlib.sha256(filename.encode() + b"\0" + data).hexdigest()[:16]


def ingest_file(
    kb: str,
    filename: str,
    data: bytes,
    strategy: str,
    size: int,
    overlap: int,
    progress: Callable[[float, str], None] | None = None,
) -> int:
    """Parse, chunk, embed and store one file. Re-uploading the same file replaces it."""
    segments = load_file(filename, data)
    if not segments:
        raise ValueError("No extractable text (scanned PDFs need OCR first).")
    chunks = chunk_segments(segments, strategy, size, overlap)
    embedder = get_embedder(store.kb_embedding_model(kb))

    vectors = []
    for start in range(0, len(chunks), BATCH):
        vectors.append(embedder.embed_documents([c.text for c in chunks[start : start + BATCH]]))
        if progress:
            done = min(start + BATCH, len(chunks))
            progress(done / len(chunks), f"{filename}: embedded {done}/{len(chunks)} chunks")

    doc = {
        "doc_id": doc_id_for(filename, data),
        "source": filename,
        "type": filename.rsplit(".", 1)[-1].lower() if "." in filename else "txt",
        "size": len(data),
        "chars": sum(len(s.text) for s in segments),
        "pages": max((s.meta.get("page", 0) for s in segments), default=0),
        "strategy": strategy,
        "chunk_size": size,
        "overlap": overlap,
    }
    rows = [{"text": c.text, "page": c.meta.get("page", 0), "chunk_index": i} for i, c in enumerate(chunks)]
    store.add_document(kb, doc, rows, np.vstack(vectors))
    return len(chunks)


def retrieve(kb: str, question: str, top_k: int, min_score: float, doc_ids: list[str] | None = None) -> list[dict]:
    embedder = get_embedder(store.kb_embedding_model(kb))
    hits = store.query(kb, embedder.embed_query(question), top_k, doc_ids)
    return [h for h in hits if h["score"] >= min_score]


def source_label(meta: dict) -> str:
    page = meta.get("page") or 0
    return f"{meta.get('source', '?')}" + (f", p. {page}" if page else "")


def build_messages(question: str, hits: list[dict], history: list[dict], history_turns: int) -> list[dict]:
    """History (plain Q/A turns) followed by the new question wrapped with retrieved context."""
    if hits:
        context = "\n\n".join(f"[{i}] (source: {source_label(h['meta'])})\n{h['text']}" for i, h in enumerate(hits, 1))
    else:
        context = "(no relevant passages were found in the documents)"
    user = f"<context>\n{context}\n</context>\n\nQuestion: {question}\n\nAnswer directly and briefly, using only the context above."
    past = history[-2 * history_turns :] if history_turns > 0 else []
    msgs = [{"role": m["role"], "content": final_answer(m["content"])} for m in past]
    msgs.append({"role": "user", "content": user})
    return msgs
