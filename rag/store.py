"""Embedded vector database: SQLite (stdlib) for chunks/metadata + numpy for search.

Vectors are L2-normalized float32 stored as BLOBs. Search is exact (brute-force)
cosine similarity over an in-memory matrix that is cached per knowledge base and
rebuilt after writes: milliseconds for tens of thousands of chunks on a CPU.
"""
from __future__ import annotations

import re
import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime, timezone

import numpy as np

from .config import DATA_DIR

DB_PATH = DATA_DIR / "index.sqlite"
_lock = threading.RLock()
_cache: dict[str, tuple[np.ndarray, np.ndarray, list[int]]] = {}  # kb -> (matrix, doc_ids, rowids)

SCHEMA = """
CREATE TABLE IF NOT EXISTS kbs (
  name TEXT PRIMARY KEY, embedding_model TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS documents (
  kb TEXT NOT NULL, doc_id TEXT NOT NULL, source TEXT, type TEXT, size INTEGER, chars INTEGER,
  pages INTEGER, chunks INTEGER, strategy TEXT, chunk_size INTEGER, overlap INTEGER, added TEXT,
  PRIMARY KEY (kb, doc_id));
CREATE TABLE IF NOT EXISTS chunks (
  id INTEGER PRIMARY KEY, kb TEXT NOT NULL, doc_id TEXT NOT NULL, chunk_index INTEGER NOT NULL,
  page INTEGER, text TEXT NOT NULL, vector BLOB NOT NULL);
CREATE INDEX IF NOT EXISTS chunks_kb_doc ON chunks (kb, doc_id, chunk_index);
"""


@contextmanager
def _db():
    with _lock:
        con = sqlite3.connect(DB_PATH)
        con.row_factory = sqlite3.Row
        try:
            yield con
            con.commit()
        finally:
            con.close()


with _db() as _c:
    _c.executescript(SCHEMA)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def slugify(name: str) -> str:
    s = re.sub(r"[^a-zA-Z0-9_-]+", "-", name.strip()).strip("-_").lower()[:60]
    return s if len(s) >= 3 else f"kb-{s or 'new'}"


# ---------------------------------------------------------- knowledge bases
def list_kbs() -> list[dict]:
    with _db() as con:
        rows = con.execute(
            """SELECT k.name, k.embedding_model,
                      (SELECT COUNT(*) FROM chunks c WHERE c.kb = k.name) AS count,
                      (SELECT COUNT(*) FROM documents d WHERE d.kb = k.name) AS documents
               FROM kbs k ORDER BY k.name"""
        ).fetchall()
    return [dict(r) for r in rows]


def create_kb(name: str, embedding_model: str) -> str:
    slug = slugify(name)
    with _db() as con:
        con.execute("INSERT OR IGNORE INTO kbs VALUES (?, ?, ?)", (slug, embedding_model, _now()))
    return slug


def delete_kb(name: str) -> None:
    with _db() as con:
        for t in ("chunks", "documents"):
            con.execute(f"DELETE FROM {t} WHERE kb = ?", (name,))
        con.execute("DELETE FROM kbs WHERE name = ?", (name,))
    _cache.pop(name, None)


def kb_embedding_model(name: str) -> str:
    with _db() as con:
        row = con.execute("SELECT embedding_model FROM kbs WHERE name = ?", (name,)).fetchone()
    return row["embedding_model"] if row else ""


# ---------------------------------------------------------------- documents
def add_document(kb: str, doc: dict, chunks: list[dict], vectors: np.ndarray) -> None:
    """Insert (or replace) one document and its chunks atomically.

    doc: doc_id, source, type, size, chars, pages, strategy, chunk_size, overlap
    chunks: [{"text", "page", "chunk_index"}], aligned with `vectors`.
    """
    vectors = np.asarray(vectors, dtype=np.float32)
    with _db() as con:
        con.execute("DELETE FROM chunks WHERE kb = ? AND doc_id = ?", (kb, doc["doc_id"]))
        con.execute(
            "INSERT OR REPLACE INTO documents VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
            (kb, doc["doc_id"], doc["source"], doc["type"], doc["size"], doc["chars"], doc["pages"],
             len(chunks), doc["strategy"], doc["chunk_size"], doc["overlap"], doc.get("added") or _now()),
        )
        con.executemany(
            "INSERT INTO chunks (kb, doc_id, chunk_index, page, text, vector) VALUES (?,?,?,?,?,?)",
            [(kb, doc["doc_id"], c["chunk_index"], c.get("page", 0), c["text"], v.tobytes())
             for c, v in zip(chunks, vectors)],
        )
    _cache.pop(kb, None)


def delete_document(kb: str, doc_id: str) -> None:
    with _db() as con:
        con.execute("DELETE FROM chunks WHERE kb = ? AND doc_id = ?", (kb, doc_id))
        con.execute("DELETE FROM documents WHERE kb = ? AND doc_id = ?", (kb, doc_id))
    _cache.pop(kb, None)


def list_documents(kb: str) -> list[dict]:
    with _db() as con:
        rows = con.execute("SELECT * FROM documents WHERE kb = ? ORDER BY lower(source)", (kb,)).fetchall()
    return [{k: r[k] for k in r.keys() if k != "kb"} for r in rows]


def sample_chunks(kb: str, doc_id: str, n: int = 3) -> list[str]:
    with _db() as con:
        rows = con.execute(
            "SELECT text FROM chunks WHERE kb = ? AND doc_id = ? ORDER BY chunk_index LIMIT ?", (kb, doc_id, n)
        ).fetchall()
    return [r["text"] for r in rows]


# ------------------------------------------------------------------- search
def _matrix(kb: str):
    if kb not in _cache:
        with _db() as con:
            rows = con.execute("SELECT id, doc_id, vector FROM chunks WHERE kb = ? ORDER BY id", (kb,)).fetchall()
        if rows:
            mat = np.vstack([np.frombuffer(r["vector"], dtype=np.float32) for r in rows])
        else:
            mat = np.zeros((0, 1), dtype=np.float32)
        _cache[kb] = (mat, np.array([r["doc_id"] for r in rows]), [r["id"] for r in rows])
    return _cache[kb]


def query(kb: str, embedding, top_k: int, doc_ids: list[str] | None = None) -> list[dict]:
    mat, docs, rowids = _matrix(kb)
    if not len(rowids):
        return []
    scores = mat @ np.asarray(embedding, dtype=np.float32)
    if doc_ids:
        scores = np.where(np.isin(docs, doc_ids), scores, -np.inf)
    k = min(top_k, int(np.isfinite(scores).sum()))
    if k <= 0:
        return []
    best = np.argpartition(-scores, k - 1)[:k]
    best = best[np.argsort(-scores[best])]
    ids = [rowids[i] for i in best]
    with _db() as con:
        rows = con.execute(
            f"""SELECT c.id, c.text, c.doc_id, c.chunk_index, c.page, d.source
                FROM chunks c JOIN documents d ON d.kb = c.kb AND d.doc_id = c.doc_id
                WHERE c.id IN ({",".join("?" * len(ids))})""",
            ids,
        ).fetchall()
    by_id = {r["id"]: r for r in rows}
    return [
        {
            "text": by_id[i]["text"],
            "score": float(scores[j]),
            "meta": {"doc_id": by_id[i]["doc_id"], "source": by_id[i]["source"],
                     "chunk_index": by_id[i]["chunk_index"], "page": by_id[i]["page"] or 0},
        }
        for i, j in zip(ids, best)
        if i in by_id
    ]

